import { join } from 'node:path'
import { z } from 'zod'
import { IntentCategorySchema, type IntentPayload } from '../../../src/core/events'
import { AIActionSchema, type AIAction } from '../ai/actionSchema'
import type { LlmProvider } from '../ai/llmProvider'
import type { ContextStore } from '../storage/contextStore'
import type { ToolRegistry } from '../tools/types'

export const NluPlanStepSchema = z.object({
  toolName: z.string().min(1),
  args: z.record(z.string(), z.unknown()),
  expectedResult: z.string().optional()
})

export const NluPlanResponseSchema = z.object({
  intent: IntentCategorySchema,
  entities: z.record(z.string(), z.unknown()).default({}),
  context_required: z.boolean().default(false),
  confidence: z.number().min(0).max(1).default(0.85),
  requires_confirmation: z.boolean().default(false),
  language: z.enum(['en', 'hi', 'hinglish']).default('en'),
  clarificationQuestion: z.string().optional(),
  steps: z.array(NluPlanStepSchema).max(8).default([]),
  inlineActions: z.array(AIActionSchema).max(6).default([]),
  responseText: z.string().max(400).optional()
})

export type NluPlanResponse = z.infer<typeof NluPlanResponseSchema>

const INTENT_ENUM_LIST = IntentCategorySchema.options.join(', ')

const INLINE_ACTION_SPEC = [
  '- SET_MODE: { "type": "SET_MODE", "mode": "PAUSED" | "DICTATION" | "POINTER" } (Use "DICTATION" when user wants to type/write/dictate; "POINTER" when user wants to move/control cursor by hand; "PAUSED" to stop typing or stop cursor.)',
  '- INSERT_TEXT: { "type": "INSERT_TEXT", "text": "<text>" } (Inserts text into active window; pair AFTER SET_MODE:"DICTATION" if currently paused!)',
  '- TOGGLE_DOCK: { "type": "TOGGLE_DOCK", "visible": true | false } (Show or hide the quick tools dock)',
  '- TOGGLE_SETTINGS: { "type": "TOGGLE_SETTINGS", "visible": true | false } (Open or close the HUD settings drawer)',
  '- TOGGLE_PLAN_PANEL: { "type": "TOGGLE_PLAN_PANEL", "visible": true | false } (Show or hide the AI Plan/Transcript panel)',
  '- TOGGLE_CAMERA: { "type": "TOGGLE_CAMERA", "enabled": true | false } (Turn webcam hand-tracking on or off)',
  '- TOGGLE_DWELL: { "type": "TOGGLE_DWELL", "enabled": true | false } (Enable or disable Dwell-Click in settings)',
  '- SET_CURSOR_SENSITIVITY: { "type": "SET_CURSOR_SENSITIVITY", "level": "low" | "med" | "high" } (Omit level to cycle)',
  '- SET_CURSOR_STYLE: { "type": "SET_CURSOR_STYLE", "style": "trackpad" | "direct" } (Omit style to toggle)',
  '- SET_LANGUAGE: { "type": "SET_LANGUAGE", "language": "en" | "hinglish" | "hi" } (Switch speech recognition language; omit to cycle)',
  '- TOGGLE_EYE_SCROLL: { "type": "TOGGLE_EYE_SCROLL", "enabled": true | false } (Start/enable or stop/disable eye-gaze scrolling — e.g. "start eye tracking", "turn on eye scroll", "scroll with my eyes", "stop eye tracking")',
  '- CALIBRATE_EYE_SCROLL: { "type": "CALIBRATE_EYE_SCROLL" } (Start guided 3-dot eye setup — e.g. "set up eye scroll", "adjust eye tracking", "eye setup", "calibrate eyes")',
  '- SET_EYE_SCROLL_SPEED: { "type": "SET_EYE_SCROLL_SPEED", "speedLevel": "slow" | "normal" | "fast" | "turbo" | "up" | "down" } (Adjust eye scroll speed; omit speedLevel to cycle)',
  '- QUIT_APP: { "type": "QUIT_APP" } (Quit/close JARVIS overlay completely)',
  '- MOUSE_CLICK: { "type": "MOUSE_CLICK", "button": "left" | "right" | "double" }',
  '- MOUSE_DOWN: { "type": "MOUSE_DOWN", "button": "left" | "right" } (Hold/grab click)',
  '- MOUSE_UP: { "type": "MOUSE_UP", "button": "left" | "right" } (Release held click)',
  '- SHORTCUT: { "type": "SHORTCUT", "keys": ["Control", "S"], "repeat": 1 }',
  '- RUN_PROFILE_ACTION: { "type": "RUN_PROFILE_ACTION", "actionId": "BOLD"|"ITALIC"|"UNDERLINE"|"SAVE"|"COPY"|"PASTE"|"BULLET_LIST"|"ALIGN_CENTER"|"ALIGN_LEFT"|"FONT_INCREASE"|"FONT_DECREASE"|"NEW_SLIDE"|"NEXT_SLIDE"|"PREV_SLIDE"|"AUTOSUM"|"NEXT_TAB"|"PREV_TAB"|"BACK"|"FORWARD" }',
  '- SET_FONT_SIZE: { "type": "SET_FONT_SIZE", "size": 14 }',
  '- SET_FONT_NAME: { "type": "SET_FONT_NAME", "fontName": "Arial" }',
  '- SCROLL: { "type": "SCROLL", "direction": "up"|"down", "amount": "small"|"page" }',
  '- SWITCH_APP: { "type": "SWITCH_APP", "appName": "Word" }'
].join('\n')

const HINGLISH_MARKERS =
  /\b(bhai|mujhe|mera|meri|mere|karo|karna|kholo|banao|banana|isme|andar|kahan|kya|hai|ho|naam|jiska|wala|hatao|bhejo|likho|samjhao|isko|usko)\b/i

export function detectSpokenLanguage(text: string): 'en' | 'hi' | 'hinglish' {
  if (/[\u0900-\u097F]/.test(text)) return 'hi'
  if (HINGLISH_MARKERS.test(text)) return 'hinglish'
  return 'en'
}

const SYMBOLIC_REFS = new Set([
  'current_project',
  'last_folder',
  'last_file',
  'inside_it',
  'inside it',
  'there',
  'that',
  'it',
  'previous_file',
  'previous_folder'
])

export function resolveArgReferences(
  args: Record<string, unknown>,
  contextStore: ContextStore
): { resolved: Record<string, unknown>; unresolvedRef?: string } {
  const snap = contextStore.getSnapshot()
  const baseDir = snap.working.lastCreatedFolder ?? snap.working.currentProjectDir ?? snap.preferences.allowedRoots[0]
  const out: Record<string, unknown> = {}

  for (const [key, val] of Object.entries(args)) {
    if (typeof val !== 'string') {
      out[key] = val
      continue
    }
    const trimmed = val.trim()
    const lower = trimmed.toLowerCase()

    if (SYMBOLIC_REFS.has(lower)) {
      const target = contextStore.resolveReference(lower)
      if (!target) {
        return { resolved: args, unresolvedRef: trimmed }
      }
      out[key] = target
      continue
    }

    // Resolve relative subfolder/file inside "current_project/..." or "inside it/<name>"
    if (lower.startsWith('current_project/') || lower.startsWith('current_project\\')) {
      const rest = trimmed.slice('current_project/'.length)
      if (!baseDir) return { resolved: args, unresolvedRef: 'current_project' }
      out[key] = join(baseDir, rest)
      continue
    }

    out[key] = trimmed
  }

  return { resolved: out }
}

const INLINE_ACTION_TYPES = new Set([
  'INSERT_TEXT',
  'RUN_PROFILE_ACTION',
  'SHORTCUT',
  'SCROLL',
  'SET_MODE',
  'TOGGLE_DOCK',
  'TOGGLE_SETTINGS',
  'TOGGLE_PLAN_PANEL',
  'TOGGLE_CAMERA',
  'TOGGLE_DWELL',
  'SET_CURSOR_SENSITIVITY',
  'SET_CURSOR_STYLE',
  'SET_EYE_SCROLL_SPEED',
  'SET_LANGUAGE',
  'QUIT_APP',
  'TOGGLE_EYE_SCROLL',
  'CALIBRATE_EYE_SCROLL',
  'MOUSE_CLICK',
  'MOUSE_DOWN',
  'MOUSE_UP',
  'SET_FONT_SIZE',
  'SET_FONT_NAME',
  'SWITCH_APP'
])

const NON_EXECUTABLE_INTENTS = new Set([
  'conversation.clarify',
  'conversation.cancel',
  'conversation.undo',
  'conversation.unsupported'
])

/**
 * Normalizes minor LLM formatting variations (null optionals, stringified numbers,
 * or inline actions mistakenly emitted inside `steps`) before strict Zod validation.
 */
function normalizeLlmPlanJson(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const obj: Record<string, unknown> = { ...(raw as Record<string, unknown>) }

  if (obj.entities === null || typeof obj.entities !== 'object') obj.entities = {}
  if (obj.clarificationQuestion === null) delete obj.clarificationQuestion
  if (obj.responseText === null) delete obj.responseText

  const rawSteps = Array.isArray(obj.steps) ? obj.steps : []
  const rawInline = Array.isArray(obj.inlineActions)
    ? obj.inlineActions
    : Array.isArray(obj.actions)
      ? obj.actions
      : []

  const keptSteps: Array<Record<string, unknown>> = []
  const normalizedInline: Array<Record<string, unknown>> = []

  for (const item of rawSteps) {
    if (!item || typeof item !== 'object') continue
    const step = { ...(item as Record<string, unknown>) }
    if (step.expectedResult === null) delete step.expectedResult
    if (step.args === null || typeof step.args !== 'object') step.args = {}

    const tName = typeof step.toolName === 'string' ? step.toolName.trim() : ''
    if (tName && INLINE_ACTION_TYPES.has(tName.toUpperCase())) {
      normalizedInline.push({
        type: tName.toUpperCase(),
        ...(step.args as Record<string, unknown>)
      })
      continue
    }
    keptSteps.push(step)
  }

  for (const act of rawInline) {
    if (!act || typeof act !== 'object') continue
    const a = { ...(act as Record<string, unknown>) }
    if (typeof a.size === 'string' && /^\d+$/.test(a.size)) {
      a.size = Number(a.size)
    }
    if (typeof a.repeat === 'string' && /^\d+$/.test(a.repeat)) {
      a.repeat = Number(a.repeat)
    }
    normalizedInline.push(a)
  }

  obj.steps = keptSteps
  obj.inlineActions = normalizedInline
  return obj
}

export class NluEngine {
  constructor(
    private readonly contextStore: ContextStore,
    private readonly registry: ToolRegistry,
    private readonly getProvider: () => LlmProvider
  ) {}

  async interpret(rawInstruction: string): Promise<{
    ok: boolean
    plan?: NluPlanResponse
    model?: string
    error?: string
  }> {
    const text = rawInstruction.trim()
    if (!text) return { ok: false, error: 'Empty instruction' }

    const language = detectSpokenLanguage(text)

    // 1. Deterministic <1 ms NLU rules for common English & Hinglish file/context commands
    const localMatch = this.tryDeterministicInterpret(text, language)
    if (localMatch) {
      return { ok: true, plan: localMatch, model: 'local-nlu' }
    }

    // 2. LLM Structured NLU + Multi-step Planner (Gemini Free Tier or Ollama)
    const compact = this.contextStore.getCompactContextForLLM(4)
    const allowedRoots = this.contextStore.getSnapshot().preferences.allowedRoots
    const toolsDoc = this.registry.summarizeForPrompt()

    const systemInstruction = [
      'You are JARVIS Desktop & Office 365 Agent with complete MCP-style tool calling. Convert the user natural language transcript (English, Hindi, or Hinglish) into validated tool `steps` and/or `inlineActions`.',
      '',
      `ACTIVE FOREGROUND WINDOW RIGHT NOW: ${compact.working.activeApp ?? 'Desktop'}`,
      `Authorized root directories: ${JSON.stringify(allowedRoots)}`,
      `Working context (folders, files, recent actions): ${JSON.stringify(compact.working)}`,
      `Recent turns: ${JSON.stringify(compact.recentTurns)}`,
      '',
      'MCP Server Tools (`steps`: [{ toolName, args, expectedResult }]):',
      toolsDoc,
      '',
      'Desktop / Overlay Inline Actions (`inlineActions`: executed right after `steps`):',
      INLINE_ACTION_SPEC,
      '',
      `Allowed intent values: ${INTENT_ENUM_LIST}`,
      'Required JSON response shape:',
      '{',
      '  "intent": "<one of allowed intent values>",',
      '  "entities": {},',
      '  "context_required": false,',
      '  "confidence": 0.92,',
      '  "requires_confirmation": false,',
      '  "language": "en" | "hi" | "hinglish",',
      '  "steps": [{ "toolName": "...", "args": {...}, "expectedResult": "..." }],',
      '  "inlineActions": [...],',
      '  "responseText": "Concise caption feedback shown directly to the user"',
      '}',
      '',
      'CRITICAL RULES:',
      '1. Return ONLY a valid JSON object matching the shape above (no markdown).',
      '2. APPLICATION DISAMBIGUATION (VERY IMPORTANT):',
      '   - When the user asks to quit/close/exit an external app or document (e.g. "quit word document", "close excel", "exit powerpoint", "close chrome"), ALWAYS use `close_application({ appName })` (or `office_action({ action: "close_document" })` if they want only the inner document/tab closed). NEVER emit `QUIT_APP` when an external app is named.',
      '   - When the user says standalone "quit", "exit", "goodbye", "quit app", or explicitly names "jarvis"/"assistant"/"overlay" (e.g. "quit jarvis", "exit assistant"), emit `inlineActions: [{ "type": "QUIT_APP" }]` with `responseText: "Closing JARVIS..."`.',
      '3. SPEECH MISPRONUNCIATION TOLERANCE & NATURAL PHRASING: Transcripts come from live microphone STT and may contain phonetic errors, typos, homophones, split/merged words, or Indian-English / Hinglish accents (e.g. "egg cell"/"exel" -> Excel, "ward document"/"world" -> Word, "power point" -> PowerPoint, "out look" -> Outlook, "show tool"/"so tools" -> TOGGLE_DOCK, "klick"/"clique" -> click, "staet eye tracking"/"start eyes scroll"/"ankhon se scroll" -> TOGGLE_EYE_SCROLL, "setup eyes"/"adjust eye tracking"/"claibrate" -> CALIBRATE_EYE_SCROLL, "make eye scroll quicker" -> SET_EYE_SCROLL_SPEED). Understand the user intent naturally without requiring exact keywords, and keep `responseText` super short and simple (plain everyday words, no technical jargon).',
      '4. UNRELATED OR IMPOSSIBLE COMMANDS -> CLEAR CAPTION FEEDBACK: If a request is outside JARVIS capabilities or unrelated to desktop/Office 365/files/browser/overlay (e.g. "order pizza", "book a cab", "turn off mic by voice", "what is the weather on Mars"), set `intent: "conversation.unsupported"`, leave `steps: []` and `inlineActions: []`, and write a short, helpful `responseText` explaining clearly why JARVIS cannot do it.',
      '5. OFFICE 365 & MULTI-STEP AGENT: Use `open_application` to launch/focus Word, Excel, PowerPoint, Outlook, OneNote, or Teams; use `office_action` for Word/Excel/PPT operations (headings, lists, alignment, page break, tables, save as, print, new slide, autosum, filter, currency, percent, chart); use `excel_cell` to jump to any cell (`B5`) and enter values/formulas; combine `open_application` + `SET_MODE: "DICTATION"` + `INSERT_TEXT` for "open Word and write...".',
      '6. Use symbolic refs ("last_folder", "last_file", "current_project", "current_project/<name>") for follow-up file references. Ask `conversation.clarify` ONLY when an ambiguous file target cannot be resolved from context.'
    ].join('\n')

    const provider = this.getProvider()
    const llmRes = await provider.generateJson({
      systemInstruction,
      userPrompt: text,
      preferSmart: text.length > 90
    })

    if (!llmRes.ok) {
      return { ok: false, error: llmRes.error }
    }

    const normalized = normalizeLlmPlanJson(llmRes.json)
    const parsed = NluPlanResponseSchema.safeParse(normalized)
    if (!parsed.success) {
      return {
        ok: false,
        error: `NLU schema validation failed: ${parsed.error.issues[0]?.message ?? 'invalid output'}`
      }
    }

    const plan = parsed.data
    if (
      !NON_EXECUTABLE_INTENTS.has(plan.intent) &&
      plan.steps.length === 0 &&
      plan.inlineActions.length === 0
    ) {
      return {
        ok: false,
        error: 'NLU schema validation failed: actionable intent produced zero steps or inlineActions'
      }
    }

    return { ok: true, plan, model: llmRes.model }
  }

  private tryDeterministicInterpret(
    text: string,
    language: 'en' | 'hi' | 'hinglish'
  ): NluPlanResponse | null {
    const lower = text.toLowerCase().trim()

    // Undo
    if (/^(?:undo(?:\s+last(?:\s+action|\s+operation)?)?|pichla\s+undo\s+karo)$/i.test(lower)) {
      return {
        intent: 'conversation.undo',
        entities: {},
        context_required: false,
        confidence: 0.98,
        requires_confirmation: false,
        language,
        steps: [],
        inlineActions: [],
        responseText: language === 'hinglish' ? 'Pichla action undo kar raha hoon.' : 'Undoing last action.'
      }
    }

    // Cancel
    if (/^(?:cancel(?:\s+that|\s+operation)?|ruko|band\s+karo)$/i.test(lower)) {
      return {
        intent: 'conversation.cancel',
        entities: {},
        context_required: false,
        confidence: 0.98,
        requires_confirmation: false,
        language,
        steps: [],
        inlineActions: []
      }
    }

    // Create folder (English + Hinglish: "create a folder named X", "ek folder banana hai jiska naam X ho")
    const folderEn = text.match(
      /^(?:create|make)\s+(?:a\s+)?(?:new\s+)?folder\s+(?:(inside\s+it|there)\s+)?(?:named|called)?\s*["']?([^"']+?)["']?(?:\s+(inside\s+it|there))?$/i
    )
    const folderHi = text.match(
      /(?:folder\s+banana\s+hai|naya\s+folder\s+banao).*?(?:naam|name)\s+["']?([^"']+?)["']?(?:\s+ho)?$/i
    )
    const folderName = (folderEn?.[2] ?? folderHi?.[1])?.trim()
    if (folderName) {
      const hasContextRef = Boolean(folderEn?.[1] || folderEn?.[3] || /\b(isme|andar)\b/i.test(text))
      const snap = this.contextStore.getSnapshot()
      const parent = hasContextRef
        ? this.contextStore.resolveReference('inside it')
        : snap.working.currentProjectDir ?? snap.preferences.allowedRoots[0]

      if (hasContextRef && !parent) {
        return {
          intent: 'conversation.clarify',
          entities: { folder_name: folderName },
          context_required: true,
          confidence: 0.9,
          requires_confirmation: false,
          language,
          clarificationQuestion:
            language === 'hinglish'
              ? `Folder "${folderName}" kis directory ke andar banana hai?`
              : `Which folder should I create "${folderName}" inside?`,
          steps: [],
          inlineActions: []
        }
      }

      const fullPath = parent ? join(parent, folderName) : folderName
      return {
        intent: 'filesystem.create_folder',
        entities: { folder_name: folderName, parent_directory: parent ?? 'default' },
        context_required: hasContextRef,
        confidence: 0.95,
        requires_confirmation: false,
        language,
        steps: [
          {
            toolName: 'create_folder',
            args: { path: fullPath },
            expectedResult: `Folder ${folderName} exists`
          }
        ],
        inlineActions: []
      }
    }

    // Reference open: "open that", "open that file", "isko kholo"
    if (/^(?:open\s+(?:that|it|the\s+previous\s+(?:one|file|document))|isko\s+kholo)$/i.test(lower)) {
      const resolved = this.contextStore.resolveReference(lower)
      if (!resolved) {
        return {
          intent: 'conversation.clarify',
          entities: {},
          context_required: true,
          confidence: 0.88,
          requires_confirmation: false,
          language,
          clarificationQuestion:
            language === 'hinglish'
              ? 'Kaunsi file ya folder kholna hai?'
              : 'Which file or folder would you like me to open?',
          steps: [],
          inlineActions: []
        }
      }
      return {
        intent: 'filesystem.open',
        entities: { path: resolved },
        context_required: true,
        confidence: 0.94,
        requires_confirmation: false,
        language,
        steps: [
          {
            toolName: 'open_file',
            args: { path: resolved },
            expectedResult: `Opened ${resolved}`
          }
        ],
        inlineActions: []
      }
    }

    // Delete file (triggers Level 4 gate cleanly): "delete file X" / "delete that file"
    const delMatch = text.match(/^(?:delete|remove)\s+(?:the\s+)?(?:file\s+)?["']?(.+?)["']?$/i)
    if (delMatch) {
      const rawTarget = delMatch[1].trim()
      const resolved =
        /^(that|it|that file|this file)$/i.test(rawTarget)
          ? this.contextStore.resolveReference('that file')
          : join(
              this.contextStore.getSnapshot().working.currentProjectDir ??
                this.contextStore.getSnapshot().preferences.allowedRoots[0] ??
                '',
              rawTarget
            )
      if (!resolved) {
        return {
          intent: 'conversation.clarify',
          entities: {},
          context_required: true,
          confidence: 0.85,
          requires_confirmation: false,
          language,
          clarificationQuestion: 'Which file would you like to move to the Recycle Bin?',
          steps: [],
          inlineActions: []
        }
      }
      return {
        intent: 'filesystem.delete',
        entities: { path: resolved },
        context_required: true,
        confidence: 0.94,
        requires_confirmation: true,
        language,
        steps: [
          {
            toolName: 'delete_file',
            args: { path: resolved },
            expectedResult: `Moved ${rawTarget} to Recycle Bin`
          }
        ],
        inlineActions: []
      }
    }

    return null
  }
}

export function buildIntentPayload(plan: NluPlanResponse): IntentPayload {
  return {
    intent: plan.intent,
    entities: plan.entities,
    context_required: plan.context_required,
    confidence: plan.confidence,
    requires_confirmation: plan.requires_confirmation,
    language: plan.language
  }
}
