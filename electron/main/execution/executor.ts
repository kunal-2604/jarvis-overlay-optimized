import type {
  AssistantEventBus,
  ExecutionPlan,
  PlannedStep
} from '../../../src/core/events'
import { resolveArgReferences } from '../intelligence/nluEngine'
import type { ToolRegistry, ToolRuntimeDeps } from '../tools/types'

export interface ExecutionHistoryEntry {
  planId: string
  actionId: string
  toolName: string
  status: 'completed' | 'failed' | 'cancelled'
  verified: boolean
  message: string
  timestamp: string
  undo?: () => Promise<void>
}

export interface PlanRunResult {
  planId: string
  status: 'completed' | 'partial' | 'failed' | 'awaiting_confirmation' | 'cancelled'
  summary: string
  steps: PlannedStep[]
}

interface PendingPlanRun {
  plan: ExecutionPlan
  nextStepIndex: number
}

/**
 * Validated Tool Execution Engine with 4-level Permission Gate,
 * Post-Execution Verification, Execution History, and Reversible Undo.
 */
export class PlanExecutor {
  private readonly history: ExecutionHistoryEntry[] = []
  private readonly pending = new Map<string, PendingPlanRun>()
  private readonly cancelledPlanIds = new Set<string>()

  constructor(
    private readonly registry: ToolRegistry,
    private readonly deps: ToolRuntimeDeps,
    private readonly eventBus: AssistantEventBus
  ) {}

  getHistory(limit = 30): ExecutionHistoryEntry[] {
    return this.history.slice(-limit)
  }

  async undoLast(): Promise<{ ok: boolean; message: string }> {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const entry = this.history[i]
      if (entry.status === 'completed' && entry.undo) {
        try {
          await entry.undo()
          entry.undo = undefined
          return { ok: true, message: 'Undid last action' }
        } catch (err) {
          return {
            ok: false,
            message: `Could not undo: ${err instanceof Error ? err.message : String(err)}`
          }
        }
      }
    }
    return { ok: false, message: 'Nothing to undo' }
  }

  cancelPlan(planId: string): boolean {
    this.cancelledPlanIds.add(planId)
    const pending = this.pending.get(planId)
    if (pending) {
      this.pending.delete(planId)
      const step = pending.plan.steps[pending.nextStepIndex]
      if (step) step.status = 'cancelled'
      this.deps.contextStore.setExecutionState('idle')
      const msg = 'Cancelled'
      this.eventBus.emit('assistant.response', {
        status: 'cancelled',
        message: msg,
        language: this.deps.contextStore.getSnapshot().preferences.preferredLanguage
      })
      return true
    }
    return false
  }

  async resolveConfirmation(planId: string, approved: boolean): Promise<PlanRunResult | null> {
    const pending = this.pending.get(planId)
    if (!pending) return null
    this.pending.delete(planId)

    if (!approved) {
      const step = pending.plan.steps[pending.nextStepIndex]
      if (step) step.status = 'cancelled'
      this.deps.contextStore.setExecutionState('idle')
      const msg = 'Cancelled'
      this.eventBus.emit('assistant.response', {
        status: 'cancelled',
        message: msg,
        language: this.deps.contextStore.getSnapshot().preferences.preferredLanguage
      })
      return {
        planId,
        status: 'cancelled',
        summary: msg,
        steps: pending.plan.steps
      }
    }

    return this.runFromIndex(pending.plan, pending.nextStepIndex, true)
  }

  async executeSingleTool(
    toolName: string,
    args: Record<string, unknown>,
    approvedHighImpact = false
  ): Promise<PlanRunResult> {
    const tool = this.registry.get(toolName)
    const plan: ExecutionPlan = {
      planId: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      goal: `${toolName}`,
      createdAt: new Date().toISOString(),
      steps: [
        {
          actionId: 'step_1',
          toolName,
          args,
          permissionLevel: tool?.permissionLevel ?? 4,
          expectedResult: `Execute ${toolName}`,
          status: 'pending'
        }
      ]
    }
    return this.executePlan(plan, approvedHighImpact)
  }

  executePlan(plan: ExecutionPlan, approvedCurrent = false): Promise<PlanRunResult> {
    this.eventBus.emit('plan.created', plan)
    return this.runFromIndex(plan, 0, approvedCurrent)
  }

  private async runFromIndex(
    plan: ExecutionPlan,
    startIndex: number,
    skipConfirmForFirst: boolean
  ): Promise<PlanRunResult> {
    const lang = this.deps.contextStore.getSnapshot().preferences.preferredLanguage
    let completedCount = startIndex

    for (let i = startIndex; i < plan.steps.length; i++) {
      if (this.cancelledPlanIds.has(plan.planId)) {
        return {
          planId: plan.planId,
          status: 'cancelled',
          summary: 'Plan cancelled.',
          steps: plan.steps
        }
      }

      const step = plan.steps[i]
      const tool = this.registry.get(step.toolName)
      if (!tool) {
        step.status = 'failed'
        step.detail = `Unknown tool "${step.toolName}"`
        this.eventBus.emit('action.failed', {
          planId: plan.planId,
          actionId: step.actionId,
          toolName: step.toolName,
          error: step.detail
        })
        return {
          planId: plan.planId,
          status: completedCount > 0 ? 'partial' : 'failed',
          summary: step.detail,
          steps: plan.steps
        }
      }

      // Enforce 4-level permission gate (Level 4 always requires explicit confirmation)
      const needsConfirm = tool.permissionLevel === 4 || step.permissionLevel === 4
      if (needsConfirm && !(skipConfirmForFirst && i === startIndex)) {
        step.status = 'awaiting_confirmation'
        this.deps.contextStore.setExecutionState('awaiting_confirmation')
        const targetLabel =
          typeof step.args.path === 'string'
            ? step.args.path.split(/[/\\]/).pop() ?? step.args.path
            : tool.name.replace(/_/g, ' ')
        const prompt =
          tool.name === 'delete_file'
            ? `Delete "${targetLabel}" to Recycle Bin?`
            : `Confirm ${tool.name.replace(/_/g, ' ')}?`
        this.eventBus.emit('action.requires_confirmation', {
          planId: plan.planId,
          step,
          prompt
        })
        this.eventBus.emit('assistant.response', {
          status: 'awaiting_confirmation',
          message: prompt,
          language: lang
        })

        this.pending.set(plan.planId, { plan, nextStepIndex: i })
        return {
          planId: plan.planId,
          status: 'awaiting_confirmation',
          summary: prompt,
          steps: plan.steps
        }
      }

      // Dynamically resolve symbolic context references ("current_project/...", "last_folder", "that")
      const refCheck = resolveArgReferences(step.args, this.deps.contextStore)
      if (refCheck.unresolvedRef) {
        step.status = 'failed'
        step.detail = 'Not sure what do you mean ?'
        this.eventBus.emit('action.failed', {
          planId: plan.planId,
          actionId: step.actionId,
          toolName: step.toolName,
          error: step.detail
        })
        this.deps.contextStore.setExecutionState('idle')
        return {
          planId: plan.planId,
          status: completedCount > 0 ? 'partial' : 'failed',
          summary: step.detail,
          steps: plan.steps
        }
      }
      step.args = refCheck.resolved

      // Validate typed arguments with Zod before execution
      const parsed = tool.inputSchema.safeParse(step.args)
      if (!parsed.success) {
        step.status = 'failed'
        step.detail = `Invalid arguments for ${tool.name}: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`
        this.eventBus.emit('action.failed', {
          planId: plan.planId,
          actionId: step.actionId,
          toolName: step.toolName,
          error: step.detail
        })
        this.deps.contextStore.setExecutionState('idle')
        return {
          planId: plan.planId,
          status: completedCount > 0 ? 'partial' : 'failed',
          summary: step.detail,
          steps: plan.steps
        }
      }

      step.status = 'running'
      this.deps.contextStore.setExecutionState('executing')
      this.eventBus.emit('action.started', {
        planId: plan.planId,
        actionId: step.actionId,
        toolName: tool.name
      })

      const execResult = await tool.execute(parsed.data, this.deps)
      const verifyResult = await tool.verify(parsed.data, execResult, this.deps)

      if (!execResult.ok || !verifyResult.verified) {
        step.status = 'failed'
        step.detail = execResult.ok ? verifyResult.detail : execResult.message
        this.history.push({
          planId: plan.planId,
          actionId: step.actionId,
          toolName: tool.name,
          status: 'failed',
          verified: false,
          message: step.detail,
          timestamp: new Date().toISOString()
        })
        this.eventBus.emit('action.failed', {
          planId: plan.planId,
          actionId: step.actionId,
          toolName: tool.name,
          error: step.detail
        })
        this.deps.contextStore.setExecutionState('idle')
        this.eventBus.emit('assistant.response', {
          status: completedCount > 0 ? 'partial' : 'failed',
          message: step.detail,
          language: lang
        })
        return {
          planId: plan.planId,
          status: completedCount > 0 ? 'partial' : 'failed',
          summary: step.detail,
          steps: plan.steps
        }
      }

      step.status = 'completed'
      step.detail = execResult.message
      completedCount++

      const prevIds = this.deps.contextStore.getSnapshot().working.previousActionIds
      this.deps.contextStore.updateWorkingContext({
        previousActionIds: [...prevIds, step.actionId]
      })

      this.history.push({
        planId: plan.planId,
        actionId: step.actionId,
        toolName: tool.name,
        status: 'completed',
        verified: true,
        message: execResult.message,
        timestamp: new Date().toISOString(),
        undo: execResult.undo
      })

      this.eventBus.emit('action.completed', {
        planId: plan.planId,
        actionId: step.actionId,
        toolName: tool.name,
        verified: true,
        detail: execResult.message
      })
    }

    this.deps.contextStore.setExecutionState('idle')
    const lastDetail = plan.steps[plan.steps.length - 1]?.detail ?? 'Completed.'
    this.eventBus.emit('assistant.response', {
      status: 'completed',
      message: lastDetail,
      language: lang
    })
    return {
      planId: plan.planId,
      status: 'completed',
      summary: lastDetail,
      steps: plan.steps
    }
  }
}
