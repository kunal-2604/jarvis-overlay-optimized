export type Mode = 'PAUSED' | 'DICTATION' | 'POINTER'

export type InputSource = 'voice' | 'fast_command' | 'gemini' | 'hand' | 'gaze' | 'hud' | 'hotkey'

export type ProfileId =
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'gdocs'
  | 'word_web'
  | 'browser'
  | 'generic'

export interface ActiveAppContext {
  profileId: ProfileId
  appName: string
  windowTitle: string
  processId: number
  isSelfOverlay: boolean
}

export type AssistAction =
  | { type: 'INSERT_TEXT'; text: string }
  | { type: 'RUN_PROFILE_ACTION'; actionId: string; repeat?: number }
  | { type: 'SHORTCUT'; keys: string[]; repeat?: number }
  | { type: 'SCROLL'; direction: 'up' | 'down'; amount: 'small' | 'page' | number }
  | { type: 'SET_MODE'; mode: Mode }
  | { type: 'TOGGLE_EYE_SCROLL'; enabled?: boolean }
  | { type: 'CALIBRATE_EYE_SCROLL' }
  | { type: 'TOGGLE_DOCK'; visible?: boolean }
  | { type: 'TOGGLE_SETTINGS'; visible?: boolean }
  | { type: 'TOGGLE_PLAN_PANEL'; visible?: boolean }
  | { type: 'TOGGLE_CAMERA'; enabled?: boolean }
  | { type: 'TOGGLE_DWELL'; enabled?: boolean }
  | { type: 'SET_CURSOR_SENSITIVITY'; level?: 'low' | 'med' | 'high' }
  | { type: 'SET_CURSOR_STYLE'; style?: 'trackpad' | 'direct' }
  | { type: 'SET_EYE_SCROLL_SPEED'; speedLevel?: 'slow' | 'normal' | 'fast' | 'turbo' | 'up' | 'down' }
  | { type: 'SET_LANGUAGE'; language?: 'en' | 'hinglish' | 'hi' }
  | { type: 'QUIT_APP' }
  | { type: 'SET_FONT_SIZE'; size: number }
  | { type: 'SET_FONT_NAME'; fontName: string }
  | { type: 'SWITCH_APP'; appName: string }
  | { type: 'MOUSE_MOVE'; x: number; y: number }
  | { type: 'MOUSE_CLICK'; button: 'left' | 'right' | 'double' }
  | { type: 'MOUSE_DOWN'; button: 'left' | 'right' }
  | { type: 'MOUSE_UP'; button: 'left' | 'right' }
  | { type: 'EMERGENCY_STOP' }

export interface CalibrationBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface GazeCalibrationData {
  scaleY: number
  offsetY: number
  centerFeature?: number
  scaleUp?: number
  scaleDown?: number
  pitchWeight: number
  calibratedAt: number
}

export type HighContrastTheme = 'dark' | 'light' | 'high-contrast'
export type DockEdge = 'top' | 'left' | 'right'
export type HandControlStyle = 'trackpad' | 'direct'

export interface UserAccessibilityProfile {
  theme: HighContrastTheme
  dockEdge: DockEdge
  handControlStyle: HandControlStyle
  handCursorOnly: boolean
  handSensitivity: number
  dwellEnabled: boolean
  dwellMs: number
  dwellRadiusPx: number
  dwellCooldownMs: number
  pinchThreshold: number
  handBox: CalibrationBox
  oneEuroMinCutoff: number
  oneEuroBeta: number
  eyeScrollTopZone: number
  eyeScrollBottomZone: number
  eyeScrollDwellMs: number
  eyeScrollSpeed: number
  gazeCalibration: GazeCalibrationData | null
  voiceLanguage: string
  wakeWord: string
}

export interface AssetHealthStatus {
  handModelReady: boolean
  faceModelReady: boolean
  wasmReady: boolean
  geminiConfigured: boolean
}

export interface TelemetryEntry {
  timestamp: string
  activeApp: ProfileId
  mode: Mode
  source: InputSource
  actionType: string
  success: boolean
  latencyMs: number
  detail?: string
}
