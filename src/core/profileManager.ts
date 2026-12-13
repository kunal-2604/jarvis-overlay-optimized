import type { UserAccessibilityProfile } from './types'

const STORAGE_KEY = 'jarvis.accessibility.profile.v5'

export const DEFAULT_ACCESSIBILITY_PROFILE: UserAccessibilityProfile = {
  theme: 'dark',
  dockEdge: 'top',
  handControlStyle: 'trackpad',
  handCursorOnly: true,
  handSensitivity: 1.65,
  dwellEnabled: false,
  dwellMs: 1100,
  dwellRadiusPx: 25,
  dwellCooldownMs: 900,
  pinchThreshold: 0.055,
  handBox: { minX: 0.12, maxX: 0.88, minY: 0.12, maxY: 0.88 },
  oneEuroMinCutoff: 0.25,
  oneEuroBeta: 0.008,
  eyeScrollTopZone: 0.22,
  eyeScrollBottomZone: 0.78,
  eyeScrollDwellMs: 320,
  eyeScrollSpeed: 8,
  gazeCalibration: null,
  voiceLanguage: 'en-US',
  wakeWord: 'jarvis'
}

export function loadUserProfile(): UserAccessibilityProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_ACCESSIBILITY_PROFILE
    const merged = { ...DEFAULT_ACCESSIBILITY_PROFILE, ...JSON.parse(raw) }
    // Upgrade legacy default speed (3) to smoother default (8) while preserving custom speeds
    if (merged.eyeScrollSpeed === 3) {
      merged.eyeScrollSpeed = DEFAULT_ACCESSIBILITY_PROFILE.eyeScrollSpeed
    }
    return merged
  } catch {
    return DEFAULT_ACCESSIBILITY_PROFILE
  }
}

export function saveUserProfile(profile: UserAccessibilityProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Ignore storage quota errors in restricted contexts
  }
}
