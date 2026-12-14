import type { PlanRunResult } from '../electron/main/execution/executor'
import type { InstructionProcessResult } from '../electron/main/intelligence/assistantOrchestrator'
import type { ContextSnapshot, LongTermPreferences } from '../electron/main/storage/contextStore'
import type { AssistantEvent } from '../src/core/events'
import type { ActiveAppContext, AssistAction, Mode, ProfileId } from '../src/core/types'
import type { SpeechTranscriptPayload } from '../src/voice/sttProvider'
import type { GeminiBridgeResult } from '../src/voice/voiceOrchestrator'

export interface GeminiKeyStatus {
  configured: boolean
  maskedKey: string | null
  onboardingCompleted: boolean
}

export interface GeminiKeyUpdateResult extends GeminiKeyStatus {
  ok: boolean
  error?: string
}

export interface AssistAPI {
  setIgnoreMouseEvents: (ignore: boolean) => void
  openGeminiSetup: (mode: 'onboarding' | 'settings') => void
  closeGeminiSetup: () => void
  moveMouseFast: (x: number, y: number) => void
  triggerEmergencyStop: (reason?: string) => Promise<void>
  quitApp: () => Promise<void>
  getActiveApp: () => Promise<ActiveAppContext>
  getCursorPosition: () => Promise<{ x: number; y: number }>
  getContextSnapshot: () => Promise<ContextSnapshot>
  getGeminiKeyStatus: () => Promise<GeminiKeyStatus>
  setGeminiKey: (apiKey: string) => Promise<GeminiKeyUpdateResult>
  skipGeminiSetup: () => Promise<{ onboardingCompleted: boolean }>
  updatePreferences: (patch: Partial<LongTermPreferences>) => Promise<LongTermPreferences>
  resolveConfirmation: (planId: string, approved: boolean) => Promise<PlanRunResult | null>
  undoLastTool: () => Promise<{ ok: boolean; message: string }>
  processInstruction: (text: string) => Promise<InstructionProcessResult>
  executeAction: (action: AssistAction, profileId: ProfileId) => Promise<{ ok: boolean; error?: string }>
  queryGemini: (req: {
    transcript: string
    profileId: ProfileId
    mode: Mode
  }) => Promise<GeminiBridgeResult>
  startSpeech: () => Promise<{ ok: boolean; error?: string }>
  stopSpeech: () => Promise<{ ok: boolean }>
  setSpeechMode: (mode: Mode) => void
  onEmergencyStop: (callback: (reason: string) => void) => () => void
  onActiveAppChanged: (callback: (context: ActiveAppContext) => void) => () => void
  onModeSync: (callback: (mode: Mode) => void) => () => void
  onSpeechTranscript: (callback: (payload: SpeechTranscriptPayload) => void) => () => void
  onSpeechStatus: (callback: (status: string) => void) => () => void
  onSpeechError: (callback: (error: string) => void) => () => void
  onGeminiKeyUpdated: (callback: (status: GeminiKeyStatus) => void) => () => void
  onAssistantEvent: (callback: (event: AssistantEvent) => void) => () => void
}

declare global {
  interface Window {
    assistAPI: AssistAPI
  }
}
