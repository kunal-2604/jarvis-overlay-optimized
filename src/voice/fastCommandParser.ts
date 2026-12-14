import type { AssistAction } from '../core/types'

export interface FastCommandMatch {
  action: AssistAction
  actions: AssistAction[]
  matchedPhrase: string
  exact: boolean
}

interface CommandRule {
  phrases: string[]
  actions: AssistAction[]
  exactOnly?: boolean
}

const ALWAYS_ON_RULES: CommandRule[] = [
  // Emergency stop (always active in every mode)
  {
    phrases: ['jarvis stop', 'stop everything', 'emergency stop', 'panic stop'],
    actions: [{ type: 'EMERGENCY_STOP' }]
  },
  // Mode controls (always active so user can enter/exit dictation or cursor freely)
  {
    phrases: [
      'start typing',
      'jarvis start typing',
      'start dictation',
      'dictation mode',
      'start writing',
      'begin dictation',
      'type this',
      'write this',
      'dictate this',
      'i want to write',
      'let me type',
      'lets type',
      "let's type"
    ],
    actions: [{ type: 'SET_MODE', mode: 'DICTATION' }]
  },
  {
    phrases: ['stop typing', 'pause typing', 'pause jarvis', 'jarvis pause', 'pause'],
    actions: [{ type: 'SET_MODE', mode: 'PAUSED' }]
  },
  {
    phrases: [
      'pointer mode',
      'hand mode',
      'cursor mode',
      'control cursor',
      'control the cursor',
      'hand cursor',
      'use cursor',
      'use hand cursor',
      'mouse mode',
      'let me use my hand'
    ],
    actions: [{ type: 'SET_MODE', mode: 'POINTER' }]
  },
  {
    phrases: ['stop cursor', 'exit cursor', 'cursor off', 'stop hand cursor'],
    actions: [{ type: 'SET_MODE', mode: 'PAUSED' }]
  },
  {
    phrases: [
      'enable eye scroll',
      'eye scroll on',
      'start eye scroll',
      'turn on eye scroll',
      'start eye tracking',
      'turn on eye tracking',
      'eye tracking on'
    ],
    actions: [{ type: 'TOGGLE_EYE_SCROLL', enabled: true }]
  },
  {
    phrases: [
      'disable eye scroll',
      'eye scroll off',
      'stop eye scroll',
      'turn off eye scroll',
      'stop eye tracking',
      'turn off eye tracking',
      'eye tracking off'
    ],
    actions: [{ type: 'TOGGLE_EYE_SCROLL', enabled: false }]
  },
  {
    phrases: [
      'calibrate eye scroll',
      'calibrate eyes',
      'calibrate gaze',
      'eye calibration',
      'set up eye scroll',
      'setup eye scroll',
      'eye scroll setup',
      'set up eye tracking',
      'setup eye tracking',
      'eye setup',
      'setup eyes'
    ],
    actions: [{ type: 'CALIBRATE_EYE_SCROLL' }]
  },
  {
    phrases: ['show tools', 'show the tools', 'show dock', 'show the dock', 'open tools', 'open the tools', 'open dock'],
    actions: [{ type: 'TOGGLE_DOCK', visible: true }]
  },
  {
    phrases: ['hide tools', 'hide the tools', 'hide dock', 'hide the dock', 'close tools', 'close the tools', 'close dock'],
    actions: [{ type: 'TOGGLE_DOCK', visible: false }]
  },
  {
    phrases: ['open settings', 'open the settings', 'show settings', 'show the settings', 'settings open'],
    actions: [{ type: 'TOGGLE_SETTINGS', visible: true }]
  },
  {
    phrases: ['close settings', 'close the settings', 'hide settings', 'hide the settings', 'settings close'],
    actions: [{ type: 'TOGGLE_SETTINGS', visible: false }]
  },
  {
    phrases: ['show plan', 'show the plan', 'open plan', 'show assistant panel', 'open plan panel'],
    actions: [{ type: 'TOGGLE_PLAN_PANEL', visible: true }]
  },
  {
    phrases: ['hide plan', 'hide the plan', 'close plan', 'hide assistant panel', 'close plan panel'],
    actions: [{ type: 'TOGGLE_PLAN_PANEL', visible: false }]
  },
  {
    phrases: [
      'quit',
      'exit',
      'quit app',
      'exit app',
      'quit jarvis',
      'exit jarvis',
      'close jarvis',
      'shut down jarvis'
    ],
    actions: [{ type: 'QUIT_APP' }],
    exactOnly: true
  }
]

const POINTER_VOICE_RULES: CommandRule[] = [
  {
    phrases: [
      'click',
      'clicks',
      'left click',
      'click here',
      'click that',
      'click this',
      'click it',
      'single click',
      'select this',
      'tap'
    ],
    actions: [{ type: 'MOUSE_CLICK', button: 'left' }]
  },
  {
    phrases: [
      'double click',
      'double click here',
      'double click that',
      'double click this',
      'double click it',
      'open this',
      'open that item'
    ],
    actions: [{ type: 'MOUSE_CLICK', button: 'double' }]
  },
  {
    phrases: [
      'right click',
      'right click here',
      'right click that',
      'right click this',
      'right click it',
      'context menu',
      'options menu'
    ],
    actions: [{ type: 'MOUSE_CLICK', button: 'right' }]
  },
  {
    phrases: ['hold click', 'hold mouse', 'click and hold', 'mouse down', 'grab', 'hold this', 'hold it'],
    actions: [{ type: 'MOUSE_DOWN', button: 'left' }]
  },
  {
    phrases: ['release', 'release click', 'release mouse', 'release it', 'mouse up', 'drop', 'let go'],
    actions: [{ type: 'MOUSE_UP', button: 'left' }]
  }
]

const COMMAND_RULES: CommandRule[] = [
  ...ALWAYS_ON_RULES,
  ...POINTER_VOICE_RULES,
  // Editing, clipboard & document shortcuts
  {
    phrases: ['undo', 'undo that', 'scratch that', 'undo last sentence'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Z'] }]
  },
  {
    phrases: ['redo', 'redo that'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Y'] }]
  },
  {
    phrases: ['save', 'save file', 'save document'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'SAVE' }]
  },
  {
    phrases: ['cut', 'cut that'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'X'] }]
  },
  {
    phrases: ['copy', 'copy that'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'COPY' }]
  },
  {
    phrases: ['paste', 'paste that'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'PASTE' }]
  },
  {
    phrases: ['select all'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'A'] }]
  },
  {
    phrases: ['deselect', 'unselect', 'clear selection'],
    actions: [{ type: 'SHORTCUT', keys: ['Right'] }]
  },
  {
    phrases: ['find', 'find text', 'search page'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'F'] }]
  },
  {
    phrases: ['replace', 'find and replace'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'H'] }]
  },
  {
    phrases: ['print', 'print document'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'P'] }]
  },
  // Formatting
  {
    phrases: ['bold', 'make that bold', 'make it bold', 'toggle bold'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'BOLD' }]
  },
  {
    phrases: ['italic', 'make that italic', 'make it italic', 'italics'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'ITALIC' }]
  },
  {
    phrases: ['underline', 'underline that'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'UNDERLINE' }]
  },
  {
    phrases: ['bullet list', 'bullets', 'toggle bullets'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'BULLET_LIST' }]
  },
  {
    phrases: ['center align', 'align center'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'ALIGN_CENTER' }]
  },
  {
    phrases: ['align left', 'left align'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'ALIGN_LEFT' }]
  },
  {
    phrases: ['make text bigger', 'increase font', 'increase font size', 'bigger text', 'font bigger'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'FONT_INCREASE' }]
  },
  {
    phrases: ['make text smaller', 'decrease font', 'decrease font size', 'smaller text', 'font smaller'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'FONT_DECREASE' }]
  },
  {
    phrases: ['zoom in'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Equal'] }]
  },
  {
    phrases: ['zoom out'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Minus'] }]
  },
  // Line, word & cursor navigation
  {
    phrases: [
      'new line',
      'next line',
      'go to next line',
      'start on next line',
      "let's start on next line",
      'lets start on next line',
      'press enter',
      'enter'
    ],
    actions: [{ type: 'SHORTCUT', keys: ['Enter'] }]
  },
  {
    phrases: ['tab', 'press tab', 'indent', 'next cell'],
    actions: [{ type: 'SHORTCUT', keys: ['Tab'] }]
  },
  {
    phrases: ['start of line', 'beginning of line', 'go home', 'home'],
    actions: [{ type: 'SHORTCUT', keys: ['Home'] }]
  },
  {
    phrases: ['end of line', 'go to end of line'],
    actions: [{ type: 'SHORTCUT', keys: ['End'] }]
  },
  {
    phrases: ['top of document', 'go to top', 'beginning of document'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Home'] }]
  },
  {
    phrases: ['bottom of document', 'go to bottom', 'end of document'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'End'] }]
  },
  {
    phrases: ['next word'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Right'] }]
  },
  {
    phrases: ['previous word', 'last word'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Left'] }]
  },
  {
    phrases: ['select word', 'select last word', 'select previous word'],
    actions: [{ type: 'SHORTCUT', keys: ['Control', 'Shift', 'Left'] }]
  },
  {
    phrases: ['select line', 'select this line', 'highlight line'],
    actions: [
      { type: 'SHORTCUT', keys: ['Home'] },
      { type: 'SHORTCUT', keys: ['Shift', 'End'] }
    ]
  },
  {
    phrases: ['delete line', 'delete this line', 'clear line', 'remove line'],
    actions: [
      { type: 'SHORTCUT', keys: ['Home'] },
      { type: 'SHORTCUT', keys: ['Shift', 'End'] },
      { type: 'SHORTCUT', keys: ['Backspace'] }
    ]
  },
  {
    phrases: ['scroll down', 'page down'],
    actions: [{ type: 'SCROLL', direction: 'down', amount: 'page' }]
  },
  {
    phrases: ['scroll up', 'page up'],
    actions: [{ type: 'SCROLL', direction: 'up', amount: 'page' }]
  },
  {
    phrases: ['next slide'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'NEXT_SLIDE' }]
  },
  {
    phrases: ['previous slide', 'prev slide', 'last slide'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'PREV_SLIDE' }]
  },
  {
    phrases: ['new slide', 'add slide'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'NEW_SLIDE' }]
  },
  {
    phrases: ['autosum', 'auto sum', 'sum column'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'AUTOSUM' }]
  },
  {
    phrases: ['next tab'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'NEXT_TAB' }]
  },
  {
    phrases: ['previous tab', 'prev tab'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'PREV_TAB' }]
  },
  {
    phrases: ['go back', 'browser back'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'BACK' }]
  },
  {
    phrases: ['go forward'],
    actions: [{ type: 'RUN_PROFILE_ACTION', actionId: 'FORWARD' }]
  },
  // HUD Settings drawer controls (available in PAUSED/POINTER or via "Command ..." without affecting Mic)
  {
    phrases: ['camera on', 'turn on camera', 'turn camera on', 'enable camera', 'start camera'],
    actions: [{ type: 'TOGGLE_CAMERA', enabled: true }]
  },
  {
    phrases: ['camera off', 'turn off camera', 'turn camera off', 'disable camera', 'stop camera'],
    actions: [{ type: 'TOGGLE_CAMERA', enabled: false }]
  },
  {
    phrases: ['dwell click on', 'enable dwell click', 'enable dwell', 'turn on dwell click', 'dwell on'],
    actions: [{ type: 'TOGGLE_DWELL', enabled: true }]
  },
  {
    phrases: ['dwell click off', 'disable dwell click', 'disable dwell', 'turn off dwell click', 'dwell off'],
    actions: [{ type: 'TOGGLE_DWELL', enabled: false }]
  },
  {
    phrases: ['cursor sensitivity low', 'low cursor sensitivity', 'sensitivity low'],
    actions: [{ type: 'SET_CURSOR_SENSITIVITY', level: 'low' }]
  },
  {
    phrases: ['cursor sensitivity medium', 'cursor sensitivity med', 'medium cursor sensitivity', 'sensitivity medium'],
    actions: [{ type: 'SET_CURSOR_SENSITIVITY', level: 'med' }]
  },
  {
    phrases: ['cursor sensitivity high', 'high cursor sensitivity', 'sensitivity high'],
    actions: [{ type: 'SET_CURSOR_SENSITIVITY', level: 'high' }]
  },
  {
    phrases: ['cycle cursor sensitivity', 'change cursor sensitivity'],
    actions: [{ type: 'SET_CURSOR_SENSITIVITY' }]
  },
  {
    phrases: ['scroll speed slow', 'slow scroll speed', 'eye scroll slow', 'slow eye scroll'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'slow' }]
  },
  {
    phrases: ['scroll speed normal', 'normal scroll speed', 'eye scroll normal', 'medium scroll speed'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'normal' }]
  },
  {
    phrases: ['scroll speed fast', 'fast scroll speed', 'eye scroll fast', 'fast eye scroll'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'fast' }]
  },
  {
    phrases: ['scroll speed turbo', 'turbo scroll', 'max scroll speed', 'very fast scroll'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'turbo' }]
  },
  {
    phrases: ['increase scroll speed', 'faster scroll', 'scroll faster', 'speed up scroll', 'eye scroll faster'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'up' }]
  },
  {
    phrases: ['decrease scroll speed', 'slower scroll', 'scroll slower', 'slow down scroll', 'eye scroll slower'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'down' }]
  },
  {
    phrases: ['cycle scroll speed', 'change scroll speed'],
    actions: [{ type: 'SET_EYE_SCROLL_SPEED' }]
  },
  {
    phrases: ['cursor style trackpad', 'trackpad style', 'trackpad mode', 'use trackpad'],
    actions: [{ type: 'SET_CURSOR_STYLE', style: 'trackpad' }]
  },
  {
    phrases: ['cursor style direct', 'direct style', 'direct mode', 'use direct mode'],
    actions: [{ type: 'SET_CURSOR_STYLE', style: 'direct' }]
  },
  {
    phrases: ['switch cursor style', 'toggle cursor style', 'change cursor style'],
    actions: [{ type: 'SET_CURSOR_STYLE' }]
  },
  {
    phrases: ['language english', 'switch to english', 'english language', 'set language english'],
    actions: [{ type: 'SET_LANGUAGE', language: 'en' }]
  },
  {
    phrases: ['language hinglish', 'switch to hinglish', 'hinglish language', 'set language hinglish'],
    actions: [{ type: 'SET_LANGUAGE', language: 'hinglish' }]
  },
  {
    phrases: ['language hindi', 'switch to hindi', 'hindi language', 'set language hindi'],
    actions: [{ type: 'SET_LANGUAGE', language: 'hi' }]
  },
  {
    phrases: ['cycle language', 'change language', 'switch language'],
    actions: [{ type: 'SET_LANGUAGE' }]
  }
]

export const FAST_COMMAND_PHRASES: string[] = COMMAND_RULES.flatMap((r) => r.phrases)

const WORD_NUMBERS: Record<string, number> = {
  once: 1,
  one: 1,
  a: 1,
  twice: 2,
  two: 2,
  thrice: 3,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  twentyfour: 24
}

const MODIFIER_ALIASES: Record<string, string> = {
  ctrl: 'Control',
  control: 'Control',
  shift: 'Shift',
  alt: 'Alt',
  option: 'Alt',
  win: 'Win',
  windows: 'Win',
  cmd: 'Meta',
  command: 'Meta',
  meta: 'Meta'
}

const SINGLE_KEY_ALIASES: Record<string, string> = {
  enter: 'Enter',
  return: 'Enter',
  tab: 'Tab',
  esc: 'Escape',
  escape: 'Escape',
  space: 'Space',
  spacebar: 'Space',
  backspace: 'Backspace',
  back: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  plus: 'Plus',
  minus: 'Minus',
  equal: 'Equal',
  equals: 'Equal',
  comma: 'Comma',
  period: 'Period',
  slash: 'Slash',
  backslash: 'Backslash',
  capslock: 'CapsLock',
  printscreen: 'PrintScreen'
}

const NOISE_FILLERS = new Set([
  'uh',
  'um',
  'uhh',
  'umm',
  'ah',
  'ahh',
  'eh',
  'hmm',
  'hm',
  'mm',
  'oh',
  'huh',
  'a',
  'i'
])

export function isLikelyNoiseJunk(rawTranscript: string): boolean {
  const cleaned = normalize(rawTranscript)
  if (!cleaned) return true
  if (cleaned.length <= 1) return true
  if (NOISE_FILLERS.has(cleaned)) return true
  return false
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseCountToken(token: string | undefined): number | null {
  if (!token) return null
  const t = token.toLowerCase().replace(/\s+/g, '')
  if (/^\d+$/.test(t)) {
    const n = Number(t)
    return n >= 1 && n <= 144 ? n : null
  }
  return WORD_NUMBERS[t] ?? null
}

function toTitleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

function parseSpokenKeyCombo(normalized: string): FastCommandMatch | null {
  // Accept "press control s", "hit escape", "control shift z", "alt tab", "press page down"
  const stripped = normalized
    .replace(/^(?:please\s+)?(?:press|hit|tap|type\s+key)\s+/, '')
    .replace(/\bpage\s+(up|down)\b/g, 'page$1')
    .replace(/\b(up|down|left|right)\s+arrow\b/g, '$1')
    .replace(/\barrow\s+(up|down|left|right)\b/g, '$1')
    .replace(/\bcaps\s+lock\b/g, 'capslock')
    .replace(/\bprint\s+screen\b/g, 'printscreen')

  const hadExplicitPressVerb = /^(?:please\s+)?(?:press|hit|tap|type\s+key)\b/.test(normalized)
  const tokens = stripped.split(/\s+/).filter(Boolean)
  if (tokens.length === 0 || tokens.length > 4) return null

  const keys: string[] = []
  let sawModifier = false

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok === 'and' || tok === 'plus') continue

    if (tok in MODIFIER_ALIASES && i < tokens.length - 1) {
      keys.push(MODIFIER_ALIASES[tok])
      sawModifier = true
      continue
    }

    if (tok in SINGLE_KEY_ALIASES) {
      keys.push(SINGLE_KEY_ALIASES[tok])
      continue
    }

    if (/^[a-z]$/.test(tok)) {
      // Avoid hijacking single-letter words unless preceded by "press" or a modifier
      if (!sawModifier && !hadExplicitPressVerb) return null
      keys.push(tok.toUpperCase())
      continue
    }

    if (/^f([1-9]|1[0-2])$/.test(tok)) {
      keys.push(tok.toUpperCase())
      continue
    }

    if (/^[0-9]$/.test(tok) && (sawModifier || hadExplicitPressVerb)) {
      keys.push(tok)
      continue
    }

    return null
  }

  if (keys.length === 0) return null
  if (!sawModifier && !hadExplicitPressVerb && keys.length === 1 && keys[0].length === 1) {
    return null
  }

  const action: AssistAction = { type: 'SHORTCUT', keys }
  return {
    action,
    actions: [action],
    matchedPhrase: keys.join('+'),
    exact: true
  }
}

function parseParameterizedCommand(normalized: string): FastCommandMatch | null {
  // 1. Backspace / Delete characters: "backspace", "backspace 4 times", "backspace twice"
  const backspaceMatch = normalized.match(
    /^(?:please\s+)?(?:press\s+)?(?:backspace|erase|delete\s+char(?:acter)?s?)(?:\s+(\w+)(?:\s+times?)?)?$/
  )
  if (backspaceMatch) {
    const count = backspaceMatch[1] ? parseCountToken(backspaceMatch[1]) : 1
    if (count !== null && count <= 20) {
      const action: AssistAction = { type: 'SHORTCUT', keys: ['Backspace'], repeat: count }
      return {
        action,
        actions: [action],
        matchedPhrase: count > 1 ? `backspace x${count}` : 'backspace',
        exact: true
      }
    }
  }

  // 2. Delete previous/next words: "delete last 3 words", "delete word", "remove two words"
  const delWordMatch = normalized.match(
    /^(?:please\s+)?(?:delete|remove|erase)\s+(?:(last|previous|next)\s+)?(?:(\w+)\s+)?words?$/
  )
  if (delWordMatch) {
    const dir = delWordMatch[1]
    const count = delWordMatch[2] ? parseCountToken(delWordMatch[2]) : 1
    if (count !== null && count <= 20) {
      const keys = dir === 'next' ? ['Control', 'Delete'] : ['Control', 'Backspace']
      const action: AssistAction = { type: 'SHORTCUT', keys, repeat: count }
      return {
        action,
        actions: [action],
        matchedPhrase: `delete ${dir ?? 'last'} ${count} word(s)`,
        exact: true
      }
    }
  }

  // 3. Arrow / cursor moves with optional count: "move left 5 times", "go down twice", "up 3"
  const moveMatch = normalized.match(
    /^(?:please\s+)?(?:(?:move|go|arrow)\s+)?(left|right|up|down)(?:\s+(?:arrow\s+)?(\w+)(?:\s+times?)?)?$/
  )
  if (moveMatch) {
    const dir = moveMatch[1]
    const count = moveMatch[2] ? parseCountToken(moveMatch[2]) : 1
    if (count !== null && count <= 20) {
      const key = dir.charAt(0).toUpperCase() + dir.slice(1)
      const action: AssistAction = { type: 'SHORTCUT', keys: [key], repeat: count }
      return {
        action,
        actions: [action],
        matchedPhrase: count > 1 ? `${key} x${count}` : key,
        exact: true
      }
    }
  }

  // 4. Font size: "change font size to 18", "set font size eighteen"
  const sizeMatch = normalized.match(
    /^(?:please\s+)?(?:change|set|make)?\s*(?:the\s+)?font\s+size(?:\s+to)?\s+(\w+)$/
  )
  if (sizeMatch) {
    const size = parseCountToken(sizeMatch[1])
    if (size !== null && size >= 6 && size <= 144) {
      const action: AssistAction = { type: 'SET_FONT_SIZE', size }
      return {
        action,
        actions: [action],
        matchedPhrase: `font size ${size}`,
        exact: true
      }
    }
  }

  // 5. Font family: "change font to Arial", "set font type to Times New Roman"
  const fontMatch = normalized.match(
    /^(?:please\s+)?(?:change|set|use|switch)\s+(?:the\s+)?font(?:\s+type|\s+family|\s+name)?(?:\s+to)?\s+([a-z0-9 ]{2,32})$/
  )
  if (fontMatch) {
    const rawName = fontMatch[1].trim()
    if (!/\b(and|then|with|size|bold|italic|underline)\b/i.test(rawName)) {
      const fontName = toTitleCase(rawName)
      if (fontName) {
        const action: AssistAction = { type: 'SET_FONT_NAME', fontName }
        return {
          action,
          actions: [action],
          matchedPhrase: `font ${fontName}`,
          exact: true
        }
      }
    }
  }

  // 6. Switch/launch known or single-target app: "switch to Chrome", "open Word", "focus Excel"
  // Multi-step phrases ("open Word and type...") or file/doc/url targets flow to the LLM MCP Agent.
  const switchMatch = normalized.match(
    /^(?:please\s+)?(?:switch(?:\s+app|\s+tool|\s+window)?\s+to|go\s+to|focus|open)\s+([a-z0-9 ]{2,25})$/
  )
  if (switchMatch) {
    const target = switchMatch[1].trim()
    if (
      target &&
      !/\b(and|then|with|font|size|file|folder|document|doc|pdf|link|url|page|that|it|this|my|a|the|english|hinglish|hindi|settings|tools|dock|plan)\b/i.test(
        target
      )
    ) {
      const action: AssistAction = { type: 'SWITCH_APP', appName: target }
      return {
        action,
        actions: [action],
        matchedPhrase: `switch to ${target}`,
        exact: true
      }
    }
  }

  // 7. Arbitrary spoken key combos ("press control s", "alt tab", "press f5")
  const comboMatch = parseSpokenKeyCombo(normalized)
  if (comboMatch) return comboMatch

  return null
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  for (let i = 0; i <= a.length; i++) dp[i][0] = i
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }
  return dp[a.length][b.length]
}

function matchExactFromRules(text: string, rules: CommandRule[]): FastCommandMatch | null {
  for (const rule of rules) {
    for (const phrase of rule.phrases) {
      if (text === phrase) {
        return {
          action: rule.actions[0],
          actions: rule.actions,
          matchedPhrase: phrase,
          exact: true
        }
      }
    }
  }
  return null
}

function matchFromRules(text: string, rules: CommandRule[]): FastCommandMatch | null {
  const exact = matchExactFromRules(text, rules)
  if (exact) return exact

  for (const rule of rules) {
    if (rule.exactOnly) continue
    for (const phrase of rule.phrases) {
      if (phrase.length < 6) continue
      const maxDistance = phrase.length >= 11 ? 2 : 1
      if (levenshtein(text, phrase) <= maxDistance) {
        return {
          action: rule.actions[0],
          actions: rule.actions,
          matchedPhrase: phrase,
          exact: false
        }
      }
    }
  }

  return null
}

/**
 * Commands that always work even during dictation without the "Command" prefix
 * (Emergency Stop & Mode transitions).
 */
export function parseAlwaysOnCommand(rawTranscript: string): FastCommandMatch | null {
  const text = normalize(rawTranscript)
  if (!text) return null
  return matchFromRules(text, ALWAYS_ON_RULES)
}

/**
 * Voice click commands ("click", "double click", "right click", "hold", "release")
 * active in POINTER and PAUSED modes without requiring the "Command" prefix.
 */
export function parsePointerVoiceCommand(rawTranscript: string): FastCommandMatch | null {
  const text = normalize(rawTranscript)
  if (!text) return null
  const matched = matchFromRules(text, POINTER_VOICE_RULES)
  if (matched) return matched

  // Allow 1-character STT typo tolerance for core 5-letter pointer verbs ("clik"/"clique")
  if (text.length >= 4 && text.length <= 7 && levenshtein(text, 'click') <= 1) {
    const action: AssistAction = { type: 'MOUSE_CLICK', button: 'left' }
    return { action, actions: [action], matchedPhrase: 'click', exact: false }
  }
  return null
}

/**
 * Full deterministic keyboard, editing, formatting & app command parser (<1 ms).
 */
export function parseFastCommand(rawTranscript: string): FastCommandMatch | null {
  const text = normalize(rawTranscript)
  if (!text) return null

  const exactMatch = matchExactFromRules(text, COMMAND_RULES)
  if (exactMatch) return exactMatch

  const paramMatch = parseParameterizedCommand(text)
  if (paramMatch) return paramMatch

  return matchFromRules(text, COMMAND_RULES)
}
