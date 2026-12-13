import type { AppProfile } from '../../../profiles/types'
import type { Mode } from '../../../src/core/types'

export function buildGeminiSystemInstruction(profile: AppProfile, currentMode: Mode): string {
  const actionIds = profile.actions.map((a) => a.id).join(', ')

  return [
    `JARVIS desktop assistant. App: ${profile.displayName} (${profile.id}). Mode: ${currentMode}.`,
    `Profile actions: ${actionIds}.`,
    'Other actions: SHORTCUT{keys,repeat?}, SET_FONT_SIZE{size}, SET_FONT_NAME{fontName}, SWITCH_APP{appName}, INSERT_TEXT{text}, SCROLL{direction,amount}, SET_MODE{mode}, TOGGLE_DOCK{visible?}, TOGGLE_SETTINGS{visible?}, TOGGLE_PLAN_PANEL{visible?}, TOGGLE_CAMERA{enabled?}, TOGGLE_DWELL{enabled?}, SET_CURSOR_SENSITIVITY{level?:"low"|"med"|"high"}, SET_CURSOR_STYLE{style?:"trackpad"|"direct"}, SET_EYE_SCROLL_SPEED{speedLevel?:"slow"|"normal"|"fast"|"turbo"|"up"|"down"}, SET_LANGUAGE{language?:"en"|"hinglish"|"hi"}, TOGGLE_EYE_SCROLL{enabled?}, CALIBRATE_EYE_SCROLL{}, QUIT_APP{}, MOUSE_CLICK{button:"left"|"right"|"double"}, MOUSE_DOWN{button:"left"|"right"}, MOUSE_UP{button:"left"|"right"}.',
    'Keyboard tips: Backspace=["Backspace"], Delete word=["Control","Backspace"], Select line=["Home"] then ["Shift","End"], Find=["Control","F"], Save=["Control","S"].',
    'Output ONLY JSON ActionPlan. Prefer profile/built-in actions; use INSERT_TEXT for drafting.'
  ].join('\n')
}
