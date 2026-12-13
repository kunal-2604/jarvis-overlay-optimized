import type { GazeCalibrationData, Mode, UserAccessibilityProfile } from '../core/types'
import type { NormalizedLandmark } from './handProcessor'

export interface FaceBlendshapeCategory {
  categoryName: string
  score: number
}

export type GazeZone = 'TOP' | 'CENTER' | 'BOTTOM' | 'NONE'

export interface EyeFrameOutput {
  zone: GazeZone
  gazeY: number | null // 0 (top) .. 1 (bottom)
  isBlinking: boolean
  dwellProgress: number // 0..1 while holding in TOP/BOTTOM scroll zone
  scrollEvent: { direction: 'up' | 'down'; amount: number } | null
}

export interface GazeCalibrationSamples {
  topSamples: number[]
  centerSamples: number[]
  bottomSamples: number[]
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function median(values: number[]): number {
  if (values.length === 0) return 0.5
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid]
}

export interface RawEyeMetrics {
  irisRatioY: number
  headPitch: number
  blinkScore: number
  blendLookDelta: number // positive = looking down, negative = looking up
}

/**
 * Extracts vertical iris position, head pitch proxy, blink ratio, and optional
 * MediaPipe face blendshapes from a 478-point FaceLandmarker result.
 */
export function extractEyeMetrics(
  landmarks: NormalizedLandmark[],
  blendshapes?: FaceBlendshapeCategory[]
): RawEyeMetrics | null {
  if (landmarks.length < 468) return null

  const leftTop = landmarks[159]
  const leftBottom = landmarks[145]
  const rightTop = landmarks[386]
  const rightBottom = landmarks[374]

  const leftOuter = landmarks[33]
  const rightOuter = landmarks[263]
  const forehead = landmarks[10]
  const chin = landmarks[152]
  const noseTip = landmarks[1]

  const faceHeight = Math.max(0.05, Math.abs(chin.y - forehead.y))
  const leftOpen = Math.abs(leftBottom.y - leftTop.y)
  const rightOpen = Math.abs(rightBottom.y - rightTop.y)
  const avgOpenNorm = ((leftOpen + rightOpen) * 0.5) / faceHeight

  // Compute iris vertical ratio inside each eye aperture when 478 iris landmarks are present
  let irisRatioY = 0.5
  if (landmarks.length >= 474) {
    const leftIris = landmarks[468]
    const rightIris = landmarks[473]
    const safeLeftH = Math.max(0.004, leftOpen)
    const safeRightH = Math.max(0.004, rightOpen)
    const leftRatio = clamp((leftIris.y - leftTop.y) / safeLeftH, 0.05, 0.95)
    const rightRatio = clamp((rightIris.y - rightTop.y) / safeRightH, 0.05, 0.95)
    irisRatioY = (leftRatio + rightRatio) * 0.5
  }

  // Head pitch proxy: vertical offset of nose tip relative to eye line
  const eyeMidY = (leftOuter.y + rightOuter.y) * 0.5
  const headPitch = clamp((noseTip.y - eyeMidY) / faceHeight, 0.05, 0.65)

  // Prefer MediaPipe neural eyeBlink blendshapes when available; geometric fallback uses < 0.008
  let blinkScore = avgOpenNorm < 0.008 ? 1 : 0
  let blendLookDelta = 0
  if (blendshapes && blendshapes.length > 0) {
    let blinkL = 0
    let blinkR = 0
    let hasBlinkShape = false
    let lookDown = 0
    let lookUp = 0
    for (const c of blendshapes) {
      if (c.categoryName === 'eyeBlinkLeft') {
        blinkL = c.score
        hasBlinkShape = true
      } else if (c.categoryName === 'eyeBlinkRight') {
        blinkR = c.score
        hasBlinkShape = true
      } else if (c.categoryName === 'eyeLookDownLeft' || c.categoryName === 'eyeLookDownRight') {
        lookDown += c.score * 0.5
      } else if (c.categoryName === 'eyeLookUpLeft' || c.categoryName === 'eyeLookUpRight') {
        lookUp += c.score * 0.5
      }
    }
    if (hasBlinkShape) {
      blinkScore = (blinkL + blinkR) * 0.5
    }
    // Weight downward neural blendshape slightly higher because upper-lid droop compresses irisRatioY
    blendLookDelta = lookDown * 1.3 - lookUp
  }

  return {
    irisRatioY,
    headPitch,
    blinkScore,
    blendLookDelta
  }
}

/**
 * Fits a personalized vertical gaze calibration mapping top/center/bottom samples
 * cleanly to normalized screen Y (0.10 -> 0.50 -> 0.90), using asymmetric upper/lower
 * scaling so downward gaze sensitivity matches upward gaze despite eyelid droop.
 */
export function fitGazeCalibration(
  samples: GazeCalibrationSamples,
  pitchWeight = 0.45
): GazeCalibrationData {
  const topVal = median(samples.topSamples)
  const centerVal = median(samples.centerSamples)
  const bottomVal = median(samples.bottomSamples)

  const span = Math.max(0.06, bottomVal - topVal)
  const scaleY = clamp(0.8 / span, 1.2, 8.5)
  const offsetY = 0.5 - centerVal * scaleY

  const upSpan = Math.max(0.03, centerVal - topVal)
  const downSpan = Math.max(0.025, bottomVal - centerVal)
  const scaleUp = clamp(0.4 / upSpan, 1.2, 12.0)
  const scaleDown = clamp(0.4 / downSpan, 1.2, 14.0)

  return {
    scaleY,
    offsetY,
    centerFeature: centerVal,
    scaleUp,
    scaleDown,
    pitchWeight,
    calibratedAt: Date.now()
  }
}

export class EyeScrollProcessor {
  private emaY: number | null = null
  private zoneAnchor: GazeZone = 'NONE'
  private zoneStartMs: number | null = null
  private lastScrollSentMs = 0
  private lastZoneHitMs = 0
  private lastFaceSeenMs = 0

  private readonly defaultCalibration: GazeCalibrationData = {
    scaleY: 2.8,
    offsetY: -0.76,
    pitchWeight: 0.45,
    calibratedAt: 0
  }

  private readonly scrollPulseMs = 135
  private readonly blinkThreshold = 0.62
  private readonly zoneHysteresis = 0.08
  private readonly zoneExitGraceMs = 150
  private readonly missingFaceGraceMs = 260

  constructor(private profile: UserAccessibilityProfile) {}

  updateProfile(profile: UserAccessibilityProfile): void {
    this.profile = profile
  }

  reset(): void {
    this.emaY = null
    this.zoneAnchor = 'NONE'
    this.zoneStartMs = null
    this.lastScrollSentMs = 0
    this.lastZoneHitMs = 0
    this.lastFaceSeenMs = 0
  }

  computeRawFeature(metrics: RawEyeMetrics, pitchWeight?: number): number {
    const pw = pitchWeight ?? this.profile.gazeCalibration?.pitchWeight ?? this.defaultCalibration.pitchWeight
    // Combine iris position, subtle head pitch, and directional blendshape delta
    return metrics.irisRatioY * 0.65 + metrics.headPitch * pw + metrics.blendLookDelta * 0.24
  }

  private mapFeatureToGazeY(rawFeature: number, cal: GazeCalibrationData): number {
    if (
      cal.centerFeature !== undefined &&
      cal.scaleUp !== undefined &&
      cal.scaleDown !== undefined
    ) {
      const delta = rawFeature - cal.centerFeature
      const scaled = delta <= 0 ? 0.5 + delta * cal.scaleUp : 0.5 + delta * cal.scaleDown
      return clamp(scaled, 0, 1)
    }
    return clamp(rawFeature * cal.scaleY + cal.offsetY, 0, 1)
  }

  processFrame(
    landmarks: NormalizedLandmark[] | null,
    blendshapes: FaceBlendshapeCategory[] | undefined,
    timestampMs: number,
    currentMode: Mode,
    eyeScrollActive: boolean
  ): EyeFrameOutput {
    if (!eyeScrollActive || currentMode === 'POINTER') {
      this.zoneAnchor = 'NONE'
      this.zoneStartMs = null
      this.lastZoneHitMs = 0
      return {
        zone: 'NONE',
        gazeY: null,
        isBlinking: false,
        dwellProgress: 0,
        scrollEvent: null
      }
    }

    if (!landmarks) {
      // Hold active edge bar briefly across 1-2 dropped face frames to eliminate flicker
      if (
        (this.zoneAnchor === 'TOP' || this.zoneAnchor === 'BOTTOM') &&
        this.zoneStartMs !== null &&
        timestampMs - this.lastFaceSeenMs <= this.missingFaceGraceMs
      ) {
        return {
          zone: this.zoneAnchor,
          gazeY: this.emaY,
          isBlinking: false,
          dwellProgress: clamp((timestampMs - this.zoneStartMs) / this.profile.eyeScrollDwellMs, 0, 1),
          scrollEvent: null
        }
      }
      this.zoneAnchor = 'NONE'
      this.zoneStartMs = null
      return {
        zone: 'NONE',
        gazeY: null,
        isBlinking: false,
        dwellProgress: 0,
        scrollEvent: null
      }
    }

    this.lastFaceSeenMs = timestampMs

    const metrics = extractEyeMetrics(landmarks, blendshapes)
    if (!metrics) {
      return {
        zone: 'NONE',
        gazeY: this.emaY,
        isBlinking: false,
        dwellProgress: 0,
        scrollEvent: null
      }
    }

    // Freeze gaze zone during blinks so blinking never causes spurious scrolls or flicker
    if (metrics.blinkScore >= this.blinkThreshold) {
      return {
        zone: this.zoneAnchor,
        gazeY: this.emaY,
        isBlinking: true,
        dwellProgress:
          this.zoneStartMs !== null
            ? clamp((timestampMs - this.zoneStartMs) / this.profile.eyeScrollDwellMs, 0, 1)
            : 0,
        scrollEvent: null
      }
    }

    const cal = this.profile.gazeCalibration ?? this.defaultCalibration
    const rawFeature = this.computeRawFeature(metrics, cal.pitchWeight)
    const mappedY = this.mapFeatureToGazeY(rawFeature, cal)

    // Smooth micro-saccades with adaptive low-pass EMA
    this.emaY = this.emaY === null ? mappedY : this.emaY * 0.68 + mappedY * 0.32
    const gazeY = this.emaY

    const topEnter = this.profile.eyeScrollTopZone
    const topExit = topEnter + this.zoneHysteresis
    const bottomEnter = this.profile.eyeScrollBottomZone
    const bottomExit = bottomEnter - this.zoneHysteresis

    let zone: GazeZone
    if (this.zoneAnchor === 'TOP') {
      zone = gazeY <= topExit ? 'TOP' : gazeY >= bottomEnter ? 'BOTTOM' : 'CENTER'
    } else if (this.zoneAnchor === 'BOTTOM') {
      zone = gazeY >= bottomExit ? 'BOTTOM' : gazeY <= topEnter ? 'TOP' : 'CENTER'
    } else {
      zone = gazeY <= topEnter ? 'TOP' : gazeY >= bottomEnter ? 'BOTTOM' : 'CENTER'
    }

    if (zone !== 'TOP' && zone !== 'BOTTOM') {
      // Brief grace period absorbs 1-frame jitter without hiding/restarting the loader bar
      if (
        (this.zoneAnchor === 'TOP' || this.zoneAnchor === 'BOTTOM') &&
        this.zoneStartMs !== null &&
        timestampMs - this.lastZoneHitMs <= this.zoneExitGraceMs
      ) {
        return {
          zone: this.zoneAnchor,
          gazeY,
          isBlinking: false,
          dwellProgress: clamp(
            (timestampMs - this.zoneStartMs) / this.profile.eyeScrollDwellMs,
            0,
            1
          ),
          scrollEvent: null
        }
      }
      this.zoneAnchor = zone
      this.zoneStartMs = null
      return {
        zone,
        gazeY,
        isBlinking: false,
        dwellProgress: 0,
        scrollEvent: null
      }
    }

    this.lastZoneHitMs = timestampMs

    if (zone !== this.zoneAnchor) {
      this.zoneAnchor = zone
      this.zoneStartMs = timestampMs
      return {
        zone,
        gazeY,
        isBlinking: false,
        dwellProgress: 0,
        scrollEvent: null
      }
    }

    const startMs = this.zoneStartMs ?? timestampMs
    const heldMs = timestampMs - startMs
    const dwellProgress = clamp(heldMs / this.profile.eyeScrollDwellMs, 0, 1)

    let scrollEvent: { direction: 'up' | 'down'; amount: number } | null = null
    if (
      heldMs >= this.profile.eyeScrollDwellMs &&
      timestampMs - this.lastScrollSentMs >= this.scrollPulseMs
    ) {
      this.lastScrollSentMs = timestampMs
      scrollEvent = {
        direction: zone === 'TOP' ? 'up' : 'down',
        amount: clamp(Math.round(this.profile.eyeScrollSpeed), 1, 18)
      }
    }

    return {
      zone,
      gazeY,
      isBlinking: false,
      dwellProgress,
      scrollEvent
    }
  }
}
