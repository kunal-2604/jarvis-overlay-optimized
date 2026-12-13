import type { ActionDispatcher } from '../core/actionDispatcher'
import type { ModeState } from '../core/modeMachine'
import type { AssistAction, ProfileId } from '../core/types'
import {
  isLikelyNoiseJunk,
  parseAlwaysOnCommand,
  parseFastCommand,
  parsePointerVoiceCommand
} from './fastCommandParser'
import { DictationPreprocessor } from './textPreprocessor'

export interface GeminiBridgeResult {
  ok: boolean
  plan?: {
    actions: AssistAction[]
    spokenSummary?: string
  }
  model?: string
  cached?: boolean
  rateLimited?: boolean
  error?: string
}

export interface InstructionBridgeResult {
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

export interface VoiceOrchestratorPorts {
  getState: () => ModeState
  getActiveProfileId: () => ProfileId
  getWakeWord: () => string
  dispatcher: ActionDispatcher
  queryGemini: (req: {
    transcript: string
    profileId: ProfileId
    mode: ModeState['mode']
  }) => Promise<GeminiBridgeResult>
  processInstruction?: (text: string) => Promise<InstructionBridgeResult>
  getPendingConfirmation?: () => { planId: string } | null
  resolveConfirmation?: (planId: string, approved: boolean) => Promise<unknown>
  onCaption?: (caption: string) => void
  onCommandArmedChange?: (armed: boolean) => void
}

export interface VoiceOutcome {
  tier: 'command_armed' | 'confirmation' | 'fast_command' | 'gemini' | 'dictation' | 'ignored'
  detail: string
}

export interface TranscriptMetadata {
  confidence?: number
  audioLevel?: number
  grammar?: string
}

const COMMAND_ARM_TRIGGERS = new Set(['command', 'command mode', 'hey command'])
const COMMAND_CANCEL_TRIGGERS = new Set(['cancel', 'cancel command', 'never mind', 'nevermind'])
const CONFIRM_APPROVE_TRIGGERS = new Set([
  'yes',
  'confirm',
  'approve',
  'yes confirm',
  'ok',
  'haan',
  'han',
  'theek hai'
])
const CONFIRM_REJECT_TRIGGERS = new Set(['no', 'cancel', 'reject', 'abort', 'nahi', 'mat karo'])

// Ambient short acknowledgements safely ignored in standby so casual chatter doesn't hit LLM
const AMBIENT_IGNORED_PHRASES = new Set([
  'ok',
  'okay',
  'yes',
  'no',
  'yeah',
  'yep',
  'nope',
  'hmm',
  'thanks',
  'thank you',
  'hello',
  'hi',
  'hey',
  'sorry',
  'bye',
  'good',
  'alright',
  'all right',
  'sounds good',
  'okay sounds good'
])

const INLINE_DICTATION_START_PATTERN =
  /^(?:please\s+)?(?:type\s+this|write\s+this|dictate\s+this|start\s+(?:typing|writing)\s*(?:that|:)?)\s*[:,]?\s+(.+)$/i

function normalizeTrigger(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function describeModeAction(action: AssistAction, fallbackPhrase: string): string {
  switch (action.type) {
    case 'EMERGENCY_STOP':
      return 'Paused everything'
    case 'SET_MODE':
      if (action.mode === 'DICTATION') return 'Typing mode on'
      if (action.mode === 'POINTER') return 'Cursor mode on'
      return 'Listening'
    case 'TOGGLE_DOCK':
      return action.visible === false ? 'Quick tools hidden' : 'Quick tools shown'
    case 'TOGGLE_SETTINGS':
      return action.visible === false ? 'Settings closed' : 'Settings opened'
    case 'TOGGLE_PLAN_PANEL':
      return action.visible === false ? 'Agent plan hidden' : 'Agent plan shown'
    case 'TOGGLE_EYE_SCROLL':
      return action.enabled === false ? 'Eye scroll off' : 'Eye scroll on · Look top or bottom'
    case 'CALIBRATE_EYE_SCROLL':
      return 'Look at each glowing dot'
    case 'SET_EYE_SCROLL_SPEED':
      return 'Scroll speed updated'
    case 'QUIT_APP':
      return 'Closing JARVIS...'
    case 'MOUSE_CLICK':
      if (action.button === 'double') return 'Double clicked'
      if (action.button === 'right') return 'Right clicked'
      return 'Clicked'
    case 'MOUSE_DOWN':
      return 'Holding click'
    case 'MOUSE_UP':
      return 'Click released'
    default:
      return fallbackPhrase
  }
}

function simplifyCaptionError(raw: string): string {
  if (raw.includes('GEMINI_API_KEY')) return 'Add your Gemini API key in .env'
  if (raw.includes('cooling down') || raw.includes('quota')) {
    return 'Busy right now — try again in a moment'
  }
  if (raw.includes('schema validation') || raw.includes('Invalid AI')) {
    return 'Did not quite understand — please rephrase'
  }
  return raw
}

export class VoiceOrchestrator {
  private readonly preprocessor = new DictationPreprocessor()
  private commandArmed = false

  constructor(private readonly ports: VoiceOrchestratorPorts) {}

  isCommandArmed(): boolean {
    return this.commandArmed
  }

  private setCommandArmed(armed: boolean): void {
    if (this.commandArmed === armed) return
    this.commandArmed = armed
    this.ports.onCommandArmedChange?.(armed)
  }

  resetDictationContext(): void {
    this.preprocessor.reset()
  }

  async handleFinalTranscript(
    rawTranscript: string,
    meta?: TranscriptMetadata
  ): Promise<VoiceOutcome> {
    const transcript = rawTranscript.trim()
    if (!transcript) {
      return { tier: 'ignored', detail: 'Empty transcript' }
    }

    const state = this.ports.getState()
    const wakeWord = this.ports.getWakeWord().toLowerCase()
    const normalized = normalizeTrigger(transcript)
    const lower = transcript.toLowerCase()

    // 1. Always-on safety & mode commands (Emergency Stop, start/stop typing, cursor mode, dock, eye scroll)
    const alwaysOn = parseAlwaysOnCommand(transcript)
    if (alwaysOn) {
      this.setCommandArmed(false)
      for (const action of alwaysOn.actions) {
        await this.ports.dispatcher.dispatch(action, 'fast_command')
      }
      if (alwaysOn.action.type === 'SET_MODE' && alwaysOn.action.mode === 'PAUSED') {
        this.preprocessor.reset()
      }
      const msg = describeModeAction(alwaysOn.action, alwaysOn.matchedPhrase)
      this.ports.onCaption?.(msg)
      return { tier: 'fast_command', detail: msg }
    }

    // 1b. Pending Level-4 confirmation check (voice "Confirm"/"Yes" or "Cancel"/"No")
    const pendingConfirm = this.ports.getPendingConfirmation?.()
    if (pendingConfirm && this.ports.resolveConfirmation) {
      if (CONFIRM_APPROVE_TRIGGERS.has(normalized)) {
        await this.ports.resolveConfirmation(pendingConfirm.planId, true)
        const msg = 'Confirmed'
        this.ports.onCaption?.(msg)
        return { tier: 'confirmation', detail: msg }
      }
      if (CONFIRM_REJECT_TRIGGERS.has(normalized)) {
        await this.ports.resolveConfirmation(pendingConfirm.planId, false)
        const msg = 'Cancelled'
        this.ports.onCaption?.(msg)
        return { tier: 'confirmation', detail: msg }
      }
    }

    // 2. Two-step "Command" latch: arms one-shot command mode, then auto-returns to dictation
    if (COMMAND_ARM_TRIGGERS.has(normalized)) {
      this.setCommandArmed(true)
      const msg = 'Speak your command...'
      this.ports.onCaption?.(msg)
      return { tier: 'command_armed', detail: msg }
    }

    // 3. Single-breath "Command <...>" OR armed one-shot command follow-up
    const inlineCommandMatch = transcript.match(/^(?:hey\s+)?command[,:\s]+(.+)$/i)
    const isCommandExecution = this.commandArmed || Boolean(inlineCommandMatch)

    if (isCommandExecution) {
      const commandBody = (inlineCommandMatch ? inlineCommandMatch[1] : transcript).trim()
      this.setCommandArmed(false)

      if (!commandBody || COMMAND_CANCEL_TRIGGERS.has(normalizeTrigger(commandBody))) {
        const msg = 'Cancelled'
        this.ports.onCaption?.(msg)
        return { tier: 'ignored', detail: msg }
      }

      return this.executeCommandBody(commandBody, state)
    }

    // 4. Filter stray 1-2 letter filler noises before typing or calling AI
    if (isLikelyNoiseJunk(transcript)) {
      return { tier: 'ignored', detail: `Filtered noise filler: "${transcript}"` }
    }

    // 5. Explicit wake word ("Jarvis ...") routes to NLU/Gemini anytime
    const hasWakePrefix =
      lower.startsWith(`${wakeWord} `) ||
      lower.startsWith(`${wakeWord},`) ||
      lower.startsWith(`hey ${wakeWord}`)

    if (hasWakePrefix) {
      const stripped = transcript
        .replace(new RegExp(`^(hey\\s+)?${wakeWord}[,\\s]*`, 'i'), '')
        .trim()
      if (!stripped) {
        return { tier: 'ignored', detail: 'Listening...' }
      }
      return this.executeCommandBody(stripped, state)
    }

    // 6. Voice Clicks, Fast Navigation & LLM Natural-Language Agent in POINTER mode (never type prose in POINTER!)
    if (state.mode === 'POINTER') {
      const ptrVoice = parsePointerVoiceCommand(transcript)
      if (ptrVoice) {
        for (const action of ptrVoice.actions) {
          await this.ports.dispatcher.dispatch(action, 'fast_command')
        }
        const msg = describeModeAction(ptrVoice.action, ptrVoice.matchedPhrase)
        this.ports.onCaption?.(msg)
        return { tier: 'fast_command', detail: msg }
      }

      const fast = parseFastCommand(transcript)
      if (fast) {
        for (const action of fast.actions) {
          await this.ports.dispatcher.dispatch(action, 'fast_command')
        }
        const msg = `Done: ${fast.matchedPhrase}`
        this.ports.onCaption?.(msg)
        return { tier: 'fast_command', detail: msg }
      }

      if (AMBIENT_IGNORED_PHRASES.has(normalized)) {
        return { tier: 'ignored', detail: `Heard "${transcript}"` }
      }

      return this.executeViaGemini(transcript, state)
    }

    // 7. Natural-Language Intent Routing in Standby (PAUSED / LISTENING) - LLM / MCP Agent, no keyword lock-in!
    if (state.mode === 'PAUSED') {
      // Fast local path for "type this: Hello everyone" -> switch to DICTATION and type immediately
      const inlineDictMatch = transcript.match(INLINE_DICTATION_START_PATTERN)
      if (inlineDictMatch && inlineDictMatch[1]?.trim()) {
        await this.ports.dispatcher.dispatch({ type: 'SET_MODE', mode: 'DICTATION' }, 'fast_command')
        const actions = this.preprocessor.process(inlineDictMatch[1].trim())
        for (const action of actions) {
          await this.ports.dispatcher.dispatch(action, 'voice')
        }
        const msg = `Typed: "${inlineDictMatch[1].trim()}"`
        this.ports.onCaption?.(msg)
        return { tier: 'dictation', detail: msg }
      }

      // Check voice clicks or unambiguous fast local commands (<1 ms)
      const ptrVoice = parsePointerVoiceCommand(transcript)
      if (ptrVoice) {
        for (const action of ptrVoice.actions) {
          await this.ports.dispatcher.dispatch(action, 'fast_command')
        }
        const msg = describeModeAction(ptrVoice.action, ptrVoice.matchedPhrase)
        this.ports.onCaption?.(msg)
        return { tier: 'fast_command', detail: msg }
      }

      const fast = parseFastCommand(transcript)
      if (fast) {
        for (const action of fast.actions) {
          await this.ports.dispatcher.dispatch(action, 'fast_command')
        }
        const msg = `Done: ${fast.matchedPhrase}`
        this.ports.onCaption?.(msg)
        return { tier: 'fast_command', detail: msg }
      }

      if (AMBIENT_IGNORED_PHRASES.has(normalized)) {
        return {
          tier: 'ignored',
          detail: `Heard "${transcript}"`
        }
      }

      // Route ALL meaningful natural speech to LLM MCP Agent without hardcoded starter keywords
      return this.executeViaGemini(transcript, state)
    }

    // 8. Continuous smart dictation in DICTATION mode (never hijacked by accidental command words!)
    if (state.mode === 'DICTATION') {
      const literalMatch = transcript.match(/^literally[,:\s]+(.+)$/i)
      const actions = literalMatch
        ? [{ type: 'INSERT_TEXT' as const, text: literalMatch[1].trim() }]
        : this.preprocessor.process(transcript)

      for (const action of actions) {
        await this.ports.dispatcher.dispatch(action, 'voice')
      }
      const preview = actions
        .map((a) => (a.type === 'INSERT_TEXT' ? a.text : a.type === 'SHORTCUT' ? '↵' : a.type))
        .join('')
      const msg = `Typed: "${preview.trim()}"`
      this.ports.onCaption?.(msg)
      return { tier: 'dictation', detail: msg }
    }

    return { tier: 'ignored', detail: 'Paused' }
  }

  private async executeCommandBody(
    commandBody: string,
    state: ModeState
  ): Promise<VoiceOutcome> {
    // Tier 2: Universal <1 ms local keyboard / editing / font / app parser
    const fast = parseFastCommand(commandBody)
    if (fast) {
      for (const action of fast.actions) {
        await this.ports.dispatcher.dispatch(action, 'fast_command')
      }
      if (
        (fast.action.type === 'SHORTCUT' && fast.action.keys[0] === 'Enter') ||
        fast.action.type === 'SWITCH_APP'
      ) {
        this.preprocessor.reset()
      }
      const msg = `Done: ${fast.matchedPhrase}`
      this.ports.onCaption?.(msg)
      return { tier: 'fast_command', detail: msg }
    }

    // Tier 3: Natural-language command -> NLU Planner / Gemini Free Tier
    return this.executeViaGemini(commandBody, state)
  }

  private async executeViaGemini(
    prompt: string,
    state: ModeState
  ): Promise<VoiceOutcome> {
    if (this.ports.processInstruction) {
      this.ports.onCaption?.('Working on it...')
      const nluRes = await this.ports.processInstruction(prompt)
      const blockedReasons: string[] = []
      if (nluRes.inlineActions && nluRes.inlineActions.length > 0) {
        for (const action of nluRes.inlineActions) {
          const res = await this.ports.dispatcher.dispatch(action, 'gemini')
          if (!res.executed) {
            blockedReasons.push(res.reason ?? 'Could not run that action')
          }
        }
      }
      if (blockedReasons.length > 0) {
        const errMsg = blockedReasons[0]
        this.ports.onCaption?.(errMsg)
        return { tier: 'gemini', detail: errMsg }
      }
      const isQuotaOrMissingKey =
        nluRes.message.includes('GEMINI_API_KEY') ||
        nluRes.message.includes('cooling down') ||
        nluRes.message.includes('Busy for a moment') ||
        nluRes.message.includes('Busy right now')
      if (nluRes.status !== 'failed' || isQuotaOrMissingKey || nluRes.intent === 'conversation.unsupported') {
        const cleanMsg = simplifyCaptionError(nluRes.message)
        this.ports.onCaption?.(cleanMsg)
        return { tier: 'gemini', detail: cleanMsg }
      }
    }

    this.ports.onCaption?.('Thinking...')
    const aiRes = await this.ports.queryGemini({
      transcript: prompt,
      profileId: this.ports.getActiveProfileId(),
      mode: state.mode
    })

    if (!aiRes.ok || !aiRes.plan) {
      const errText = simplifyCaptionError(aiRes.error ?? 'Could not understand that command')
      this.ports.onCaption?.(errText)
      return { tier: 'gemini', detail: errText }
    }

    const fallbackBlocked: string[] = []
    for (const action of aiRes.plan.actions) {
      const res = await this.ports.dispatcher.dispatch(action, 'gemini')
      if (!res.executed) {
        fallbackBlocked.push(res.reason ?? 'Could not run that action')
      }
    }

    if (fallbackBlocked.length > 0) {
      const errMsg = fallbackBlocked[0]
      this.ports.onCaption?.(errMsg)
      return { tier: 'gemini', detail: errMsg }
    }

    const summary = aiRes.plan.spokenSummary || 'Done'
    this.ports.onCaption?.(summary)
    return { tier: 'gemini', detail: summary }
  }
}
