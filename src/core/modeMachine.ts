import type { AssistAction, InputSource, Mode } from './types'

export interface ModeState {
  mode: Mode
  /** User preference for whether eye-scroll is armed */
  eyeScrollDesired: boolean
  /** True only when eyeScrollDesired is true AND mode !== 'POINTER' */
  eyeScrollActive: boolean
  lastTransitionReason: string
}

export type ModeEvent =
  | { type: 'EMERGENCY_STOP'; source: InputSource; reason?: string }
  | { type: 'SET_MODE'; mode: Mode; source: InputSource; reason?: string }
  | { type: 'TOGGLE_DICTATION'; source: InputSource }
  | { type: 'POINT_GESTURE_DETECTED' }
  | { type: 'POINTER_IDLE_EXIT' }
  | { type: 'OPEN_PALM_HOLD' }
  | { type: 'FIST_HOLD' }
  | { type: 'TOGGLE_EYE_SCROLL'; enabled?: boolean; source: InputSource }

export function createInitialModeState(): ModeState {
  return {
    mode: 'PAUSED',
    eyeScrollDesired: false,
    eyeScrollActive: false,
    lastTransitionReason: 'init'
  }
}

function computeEyeScrollActive(mode: Mode, desired: boolean): boolean {
  return desired && mode !== 'POINTER'
}

export function transitionMode(state: ModeState, event: ModeEvent): ModeState {
  switch (event.type) {
    case 'EMERGENCY_STOP':
    case 'OPEN_PALM_HOLD':
      return {
        mode: 'PAUSED',
        eyeScrollDesired: false,
        eyeScrollActive: false,
        lastTransitionReason:
          event.type === 'OPEN_PALM_HOLD'
            ? 'open_palm_hold'
            : event.reason ?? `emergency_stop:${event.source}`
      }

    case 'SET_MODE':
      return {
        mode: event.mode,
        eyeScrollDesired: state.eyeScrollDesired,
        eyeScrollActive: computeEyeScrollActive(event.mode, state.eyeScrollDesired),
        lastTransitionReason: event.reason ?? `set_mode:${event.mode}:${event.source}`
      }

    case 'TOGGLE_DICTATION':
    case 'FIST_HOLD': {
      const nextMode: Mode = state.mode === 'DICTATION' ? 'PAUSED' : 'DICTATION'
      return {
        mode: nextMode,
        eyeScrollDesired: state.eyeScrollDesired,
        eyeScrollActive: computeEyeScrollActive(nextMode, state.eyeScrollDesired),
        lastTransitionReason:
          event.type === 'FIST_HOLD' ? `fist_hold->${nextMode}` : `toggle_dictation->${nextMode}`
      }
    }

    case 'POINT_GESTURE_DETECTED': {
      if (state.mode === 'POINTER') return state
      return {
        mode: 'POINTER',
        eyeScrollDesired: state.eyeScrollDesired,
        eyeScrollActive: false, // Auto-suspended during POINTER mode
        lastTransitionReason: 'point_gesture->POINTER'
      }
    }

    case 'POINTER_IDLE_EXIT': {
      if (state.mode !== 'POINTER') return state
      return {
        mode: 'PAUSED',
        eyeScrollDesired: state.eyeScrollDesired,
        eyeScrollActive: computeEyeScrollActive('PAUSED', state.eyeScrollDesired),
        lastTransitionReason: 'pointer_idle_exit->PAUSED'
      }
    }

    case 'TOGGLE_EYE_SCROLL': {
      const desired = event.enabled !== undefined ? event.enabled : !state.eyeScrollDesired
      return {
        mode: state.mode,
        eyeScrollDesired: desired,
        eyeScrollActive: computeEyeScrollActive(state.mode, desired),
        lastTransitionReason: `eye_scroll:${desired ? 'on' : 'off'}:${event.source}`
      }
    }
  }
}

/**
 * Dictation text insertion is strictly blocked in PAUSED and POINTER modes.
 * Explicit HUD/Gemini/fast-command actions may still run when permitted.
 */
export function isActionAllowedInState(
  state: ModeState,
  action: AssistAction,
  source: InputSource
): { allowed: boolean; reason?: string } {
  if (action.type === 'EMERGENCY_STOP') {
    return { allowed: true }
  }

  // Raw voice dictation text must NEVER type in PAUSED or POINTER modes
  if (action.type === 'INSERT_TEXT' && source === 'voice' && state.mode !== 'DICTATION') {
    return {
      allowed: false,
      reason: `Blocked voice dictation in ${state.mode} mode`
    }
  }

  // In PAUSED mode, allow mode transitions, overlay/settings controls, and explicit commands
  if (state.mode === 'PAUSED') {
    if (
      action.type === 'SET_MODE' ||
      action.type === 'TOGGLE_EYE_SCROLL' ||
      action.type === 'CALIBRATE_EYE_SCROLL' ||
      action.type === 'TOGGLE_DOCK' ||
      action.type === 'TOGGLE_SETTINGS' ||
      action.type === 'TOGGLE_PLAN_PANEL' ||
      action.type === 'TOGGLE_CAMERA' ||
      action.type === 'TOGGLE_DWELL' ||
      action.type === 'SET_CURSOR_SENSITIVITY' ||
      action.type === 'SET_CURSOR_STYLE' ||
      action.type === 'SET_EYE_SCROLL_SPEED' ||
      action.type === 'SET_LANGUAGE' ||
      action.type === 'QUIT_APP'
    ) {
      return { allowed: true }
    }
    if (action.type === 'SCROLL' && source === 'gaze' && state.eyeScrollActive) {
      return { allowed: true }
    }
    if (source === 'hud' || source === 'fast_command' || source === 'gemini') {
      return { allowed: true }
    }
    return { allowed: false, reason: `Blocked ${action.type} from ${source} while PAUSED` }
  }

  // In POINTER mode, block accidental voice typing completely (even from Gemini unless mode changes)
  if (state.mode === 'POINTER' && action.type === 'INSERT_TEXT') {
    return { allowed: false, reason: 'Blocked text insertion during POINTER mode' }
  }

  return { allowed: true }
}
