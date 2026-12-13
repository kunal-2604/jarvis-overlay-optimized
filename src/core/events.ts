import { z } from 'zod'

export const IntentCategorySchema = z.enum([
  'filesystem.search',
  'filesystem.open',
  'filesystem.create_folder',
  'filesystem.move',
  'filesystem.copy',
  'filesystem.rename',
  'filesystem.delete',
  'document.read',
  'document.summarize',
  'document.create',
  'document.edit',
  'document.format',
  'application.open',
  'application.close',
  'office.action',
  'browser.search',
  'browser.navigate',
  'desktop.interact',
  'conversation.clarify',
  'conversation.cancel',
  'conversation.undo',
  'conversation.unsupported'
])

export type IntentCategory = z.infer<typeof IntentCategorySchema>

export const IntentPayloadSchema = z.object({
  intent: IntentCategorySchema,
  entities: z.record(z.string(), z.unknown()).default({}),
  context_required: z.boolean().default(false),
  confidence: z.number().min(0).max(1),
  requires_confirmation: z.boolean().default(false),
  language: z.enum(['en', 'hi', 'hinglish']).default('en')
})

export type IntentPayload = z.infer<typeof IntentPayloadSchema>

export type PermissionLevel = 1 | 2 | 3 | 4

export type PlanStepStatus =
  | 'pending'
  | 'awaiting_confirmation'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface PlannedStep {
  actionId: string
  toolName: string
  args: Record<string, unknown>
  dependsOn?: string[]
  permissionLevel: PermissionLevel
  expectedResult: string
  status: PlanStepStatus
  detail?: string
}

export interface ExecutionPlan {
  planId: string
  goal: string
  steps: PlannedStep[]
  createdAt: string
}

export type AssistantEventType =
  | 'audio.started'
  | 'audio.speech_detected'
  | 'audio.speech_ended'
  | 'transcript.partial'
  | 'transcript.final'
  | 'intent.detected'
  | 'plan.created'
  | 'action.requires_confirmation'
  | 'action.started'
  | 'action.completed'
  | 'action.failed'
  | 'assistant.response'

export interface AssistantEventBase<TType extends AssistantEventType, TData> {
  event: TType
  session_id: string
  sequence: number
  timestamp: string
  data: TData
}

export interface TranscriptEventData {
  text: string
  language: 'en' | 'hi' | 'hinglish'
  is_final: boolean
  confidence?: number
}

export type AssistantEvent =
  | AssistantEventBase<'audio.started', { engine: string }>
  | AssistantEventBase<'audio.speech_detected', { engine: string }>
  | AssistantEventBase<'audio.speech_ended', { engine: string }>
  | AssistantEventBase<'transcript.partial', TranscriptEventData>
  | AssistantEventBase<'transcript.final', TranscriptEventData>
  | AssistantEventBase<'intent.detected', IntentPayload>
  | AssistantEventBase<'plan.created', ExecutionPlan>
  | AssistantEventBase<'action.requires_confirmation', { planId: string; step: PlannedStep; prompt: string }>
  | AssistantEventBase<'action.started', { planId: string; actionId: string; toolName: string }>
  | AssistantEventBase<'action.completed', { planId: string; actionId: string; toolName: string; verified: boolean; detail?: string }>
  | AssistantEventBase<'action.failed', { planId: string; actionId: string; toolName: string; error: string }>
  | AssistantEventBase<
      'assistant.response',
      {
        status: 'completed' | 'partial' | 'failed' | 'awaiting_confirmation' | 'awaiting_clarification' | 'cancelled'
        message: string
        language: 'en' | 'hi' | 'hinglish'
      }
    >

export type AssistantEventListener = (event: AssistantEvent) => void

export class AssistantEventBus {
  private sequence = 0
  private readonly listeners = new Set<AssistantEventListener>()
  private readonly history: AssistantEvent[] = []

  constructor(
    public readonly sessionId: string = `session_${Date.now()}`,
    private readonly maxHistory = 100
  ) {}

  subscribe(listener: AssistantEventListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  emit<TType extends AssistantEventType>(
    type: TType,
    data: Extract<AssistantEvent, { event: TType }>['data']
  ): AssistantEvent {
    const evt = {
      event: type,
      session_id: this.sessionId,
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
      data
    } as AssistantEvent

    this.history.push(evt)
    if (this.history.length > this.maxHistory) {
      this.history.shift()
    }

    for (const listener of this.listeners) {
      try {
        listener(evt)
      } catch {
        // Isolate listener errors from pipeline execution
      }
    }
    return evt
  }

  getRecentEvents(limit = 20): AssistantEvent[] {
    return this.history.slice(-limit)
  }
}
