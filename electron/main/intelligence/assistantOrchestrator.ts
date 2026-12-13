import type {
  AssistantEventBus,
  ExecutionPlan,
  PlannedStep
} from '../../../src/core/events'
import type { AssistAction } from '../../../src/core/types'
import type { PlanExecutor, PlanRunResult } from '../execution/executor'
import type { ContextStore } from '../storage/contextStore'
import type { ToolRegistry } from '../tools/types'
import { buildIntentPayload, NluEngine } from './nluEngine'

export interface InstructionProcessResult {
  status:
    | 'completed'
    | 'partial'
    | 'failed'
    | 'awaiting_confirmation'
    | 'awaiting_clarification'
    | 'cancelled'
  message: string
  intent?: string
  planId?: string
  inlineActions?: AssistAction[]
  model?: string
}

export class AssistantOrchestrator {
  constructor(
    private readonly nlu: NluEngine,
    private readonly executor: PlanExecutor,
    private readonly registry: ToolRegistry,
    private readonly contextStore: ContextStore,
    private readonly eventBus: AssistantEventBus
  ) {}

  async handleInstruction(rawText: string): Promise<InstructionProcessResult> {
    const text = rawText.trim()
    if (!text) {
      return { status: 'failed', message: 'Empty instruction' }
    }

    const sessionId = this.eventBus.sessionId
    this.contextStore.setExecutionState('planning')
    this.contextStore.appendTurn({ sessionId, role: 'user', text })

    const nluRes = await this.nlu.interpret(text)
    if (!nluRes.ok || !nluRes.plan) {
      const msg = nluRes.error ?? 'Could not understand instruction.'
      this.contextStore.setExecutionState('idle')
      this.contextStore.appendTurn({ sessionId, role: 'assistant', text: msg })
      this.eventBus.emit('assistant.response', {
        status: 'failed',
        message: msg,
        language: this.contextStore.getSnapshot().preferences.preferredLanguage
      })
      return { status: 'failed', message: msg }
    }

    const plan = nluRes.plan
    const intentPayload = buildIntentPayload(plan)
    this.eventBus.emit('intent.detected', intentPayload)

    // Handle unsupported / out-of-scope / impossible requests cleanly with HUD caption feedback
    if (plan.intent === 'conversation.unsupported') {
      const feedback =
        plan.responseText ??
        "Sorry, I can't perform that task."
      this.contextStore.setExecutionState('idle')
      this.contextStore.appendTurn({
        sessionId,
        role: 'assistant',
        text: feedback,
        intent: plan.intent
      })
      this.eventBus.emit('assistant.response', {
        status: 'failed',
        message: feedback,
        language: plan.language
      })
      return {
        status: 'failed',
        message: feedback,
        intent: plan.intent,
        model: nluRes.model
      }
    }

    // Handle clarification request without guessing
    if (plan.intent === 'conversation.clarify' || plan.clarificationQuestion) {
      const question = plan.clarificationQuestion ?? 'Could you clarify which file or folder you mean?'
      this.contextStore.setExecutionState('idle', question)
      this.contextStore.appendTurn({
        sessionId,
        role: 'assistant',
        text: question,
        intent: plan.intent
      })
      this.eventBus.emit('assistant.response', {
        status: 'awaiting_clarification',
        message: question,
        language: plan.language
      })
      return {
        status: 'awaiting_clarification',
        message: question,
        intent: plan.intent,
        model: nluRes.model
      }
    }

    // Handle undo
    if (plan.intent === 'conversation.undo') {
      const undoRes = await this.executor.undoLast()
      this.contextStore.setExecutionState('idle')
      this.contextStore.appendTurn({
        sessionId,
        role: 'assistant',
        text: undoRes.message,
        intent: plan.intent
      })
      this.eventBus.emit('assistant.response', {
        status: undoRes.ok ? 'completed' : 'failed',
        message: undoRes.message,
        language: plan.language
      })
      return {
        status: undoRes.ok ? 'completed' : 'failed',
        message: undoRes.message,
        intent: plan.intent,
        model: nluRes.model
      }
    }

    // Handle cancel
    if (plan.intent === 'conversation.cancel') {
      const msg = plan.responseText ?? 'Cancelled.'
      this.contextStore.setExecutionState('idle')
      this.contextStore.appendTurn({ sessionId, role: 'assistant', text: msg, intent: plan.intent })
      this.eventBus.emit('assistant.response', {
        status: 'cancelled',
        message: msg,
        language: plan.language
      })
      return { status: 'cancelled', message: msg, intent: plan.intent, model: nluRes.model }
    }

    // Build steps (symbolic refs like "current_project/..." resolve dynamically per step in PlanExecutor)
    const resolvedSteps: PlannedStep[] = plan.steps.map((s, idx) => {
      const toolDef = this.registry.get(s.toolName)
      return {
        actionId: `step_${idx + 1}`,
        toolName: s.toolName,
        args: s.args,
        permissionLevel: toolDef?.permissionLevel ?? (plan.requires_confirmation ? 4 : 3),
        expectedResult: s.expectedResult ?? `Run ${s.toolName}`,
        status: 'pending'
      }
    })

    let planResult: PlanRunResult | null = null
    if (resolvedSteps.length > 0) {
      const executionPlan: ExecutionPlan = {
        planId: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        goal: text,
        steps: resolvedSteps,
        createdAt: new Date().toISOString()
      }
      planResult = await this.executor.executePlan(executionPlan)
    }

    const finalStatus =
      planResult?.status ??
      (plan.inlineActions.length > 0 ? 'completed' : 'failed')

    // Never run inline actions (e.g. INSERT_TEXT) if prerequisite OS/app steps failed
    const safeInlineActions =
      planResult && planResult.status === 'failed'
        ? []
        : (plan.inlineActions as AssistAction[])

    const finalMessage =
      planResult?.summary ??
      plan.responseText ??
      (safeInlineActions.length > 0 ? 'Done' : 'Did not catch an action to run')

    this.contextStore.appendTurn({
      sessionId,
      role: 'assistant',
      text: finalMessage,
      intent: plan.intent
    })

    if (!planResult) {
      this.contextStore.setExecutionState('idle')
      this.eventBus.emit('assistant.response', {
        status: finalStatus,
        message: finalMessage,
        language: plan.language
      })
    }

    return {
      status: finalStatus,
      message: finalMessage,
      intent: plan.intent,
      planId: planResult?.planId,
      inlineActions: safeInlineActions,
      model: nluRes.model
    }
  }
}
