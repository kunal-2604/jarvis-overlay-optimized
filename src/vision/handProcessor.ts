import type { Mode, UserAccessibilityProfile } from '../core/types'
import {
  AirTrackpadController,
  applyJitterDeadzone,
  mapHandBoxNormalized,
  OneEuroFilter2D,
  SpikeGuard2D
} from './pointerFilter'

export interface NormalizedLandmark {
  x: number
  y: number
  z?: number
}

export type HandGesture = 'NONE' | 'POINT' | 'PINCH' | 'OPEN_PALM' | 'FIST'

export interface HandFrameOutput {
  gesture: HandGesture
  cursor: { x: number; y: number } | null
  dwellProgress: number // 0..1
  holdGestureProgress: number // 0..1 for POINT entry hold / PINCH / OPEN_PALM / FIST
  isPinching: boolean
  isDragging: boolean
  /** True when actively tracking or holding an index point (30 FPS); false in low-CPU idle watch (6 FPS). */
  wantsHighFps: boolean
  events: HandProcessorEvent[]
}

export type HandProcessorEvent =
  | { type: 'POINT_ACTIVE'; x: number; y: number }
  | { type: 'POINTER_IDLE_EXIT' }
  | { type: 'CLICK'; button: 'left' }
  | { type: 'MOUSE_DOWN'; button: 'left' }
  | { type: 'MOUSE_UP'; button: 'left' }
  | { type: 'DWELL_CLICK'; x: number; y: number }
  | { type: 'OPEN_PALM_HOLD' }
  | { type: 'FIST_HOLD' }

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function isFingerExtended(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number
): boolean {
  const wrist = landmarks[0]
  const tipDist = dist2D(landmarks[tipIdx], wrist)
  const pipDist = dist2D(landmarks[pipIdx], wrist)
  const mcpDist = dist2D(landmarks[mcpIdx], wrist)
  return tipDist > pipDist * 1.06 && tipDist > mcpDist * 1.18
}

function isFingerCurled(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = landmarks[0]
  return dist2D(landmarks[tipIdx], wrist) < dist2D(landmarks[pipIdx], wrist) * 1.04
}

export function classifyRawGesture(
  landmarks: NormalizedLandmark[],
  pinchThreshold = 0.055
): HandGesture {
  if (landmarks.length < 21) return 'NONE'

  const palmSize = Math.max(0.05, dist2D(landmarks[0], landmarks[9]))
  const pinchDist = dist2D(landmarks[4], landmarks[8])
  const pinchRatio = pinchDist / palmSize

  const indexExt = isFingerExtended(landmarks, 8, 6, 5)
  const middleExt = isFingerExtended(landmarks, 12, 10, 9)
  const ringExt = isFingerExtended(landmarks, 16, 14, 13)
  const pinkyExt = isFingerExtended(landmarks, 20, 18, 17)

  const indexCurled = isFingerCurled(landmarks, 8, 6)
  const middleCurled = isFingerCurled(landmarks, 12, 10)
  const ringCurled = isFingerCurled(landmarks, 16, 14)
  const pinkyCurled = isFingerCurled(landmarks, 20, 18)

  if (pinchDist < pinchThreshold || pinchRatio < 0.34) {
    return 'PINCH'
  }

  if (indexExt && middleExt && ringExt && pinkyExt) {
    return 'OPEN_PALM'
  }

  if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
    return 'FIST'
  }

  if (indexExt && !middleExt && !ringExt && !pinkyExt) {
    return 'POINT'
  }

  if (indexExt && ringCurled && pinkyCurled) {
    return 'POINT'
  }

  return 'NONE'
}

/**
 * Computes a rock-steady 4-point palm centroid (wrist 0, index MCP 5, middle MCP 9, pinky MCP 17)
 * which stays unaffected by finger curl and halves landmark sensor jitter.
 */
function computePalmCentroid(landmarks: NormalizedLandmark[]): { x: number; y: number } {
  const x = (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[17].x) * 0.25
  const y = (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[17].y) * 0.25
  return { x, y }
}

export class HandGestureProcessor {
  private readonly trackpad: AirTrackpadController
  private readonly spikeGuard = new SpikeGuard2D(0.08)
  private readonly pointerFilter: OneEuroFilter2D

  // Hysteresis state
  private stableGesture: HandGesture = 'NONE'
  private candidateGesture: HandGesture = 'NONE'
  private candidateStreak = 0
  private exitStreak = 0

  // Deliberate long-hold Pinch Click & Drag state
  private pinchStartMs: number | null = null
  private pinchLockedPos: { x: number; y: number } | null = null
  private pinchClickFired = false
  private isDragging = false

  // Hold gesture timers (OPEN_PALM / FIST)
  private holdStartMs: number | null = null
  private holdFired = false

  // Phase C: Deliberate index-point entry & clean idle-exit tracking
  private pointEntryStartMs: number | null = null
  private pointLastSeenMs: number | null = null
  private handAbsentSinceMs: number | null = null
  private sawHandInPointerSession = false

  // Dwell-click state
  private dwellAnchor: { x: number; y: number } | null = null
  private dwellStartMs: number | null = null
  private dwellCooldownUntilMs = 0

  private lastCursor: { x: number; y: number } | null = null

  private readonly enterFrames = 4
  private readonly exitFrames = 3
  private readonly holdTriggerMs = 700
  private readonly pointEntryMs = 450
  private readonly pointEntryGraceMs = 180
  private readonly handIdleExitMs = 2400
  private readonly pinchHoldClickMs = 550
  private readonly pinchDragMovePx = 24

  constructor(private profile: UserAccessibilityProfile) {
    this.trackpad = new AirTrackpadController(profile.handSensitivity)
    this.pointerFilter = new OneEuroFilter2D(profile.oneEuroMinCutoff, profile.oneEuroBeta)
  }

  updateProfile(profile: UserAccessibilityProfile): void {
    this.profile = profile
    this.trackpad.setSensitivity(profile.handSensitivity)
    this.pointerFilter.setTuning(profile.oneEuroMinCutoff, profile.oneEuroBeta)
  }

  seedCursor(x: number, y: number): void {
    this.trackpad.seedCursor(x, y)
    this.lastCursor = { x, y }
  }

  stepSmoothCursor(nowMs: number): { x: number; y: number } | null {
    if (this.profile.handControlStyle !== 'trackpad') {
      return this.lastCursor
    }
    const pos = this.trackpad.stepAnimation(nowMs)
    this.lastCursor = pos
    return pos
  }

  notifyModeChange(mode: Mode): void {
    this.pointEntryStartMs = null
    this.pointLastSeenMs = null
    this.handAbsentSinceMs = null
    this.sawHandInPointerSession = false
    if (mode !== 'POINTER') {
      this.dwellAnchor = null
      this.dwellStartMs = null
      this.trackpad.reanchorHand()
    }
  }

  reset(): HandProcessorEvent[] {
    const events: HandProcessorEvent[] = []
    if (this.isDragging) {
      events.push({ type: 'MOUSE_UP', button: 'left' })
    }
    this.trackpad.reset()
    this.spikeGuard.reset()
    this.pointerFilter.reset()
    this.stableGesture = 'NONE'
    this.candidateGesture = 'NONE'
    this.candidateStreak = 0
    this.exitStreak = 0
    this.pinchStartMs = null
    this.pinchLockedPos = null
    this.pinchClickFired = false
    this.isDragging = false
    this.holdStartMs = null
    this.holdFired = false
    this.pointEntryStartMs = null
    this.pointLastSeenMs = null
    this.handAbsentSinceMs = null
    this.sawHandInPointerSession = false
    this.dwellAnchor = null
    this.dwellStartMs = null
    this.lastCursor = null
    return events
  }

  processFrame(
    landmarks: NormalizedLandmark[] | null,
    timestampMs: number,
    screenWidth: number,
    screenHeight: number,
    currentMode: Mode = 'POINTER'
  ): HandFrameOutput {
    const events: HandProcessorEvent[] = []

    if (!landmarks || landmarks.length < 21) {
      if (this.isDragging) {
        this.isDragging = false
        events.push({ type: 'MOUSE_UP', button: 'left' })
      }
      this.pinchStartMs = null
      this.pinchLockedPos = null
      this.pinchClickFired = false
      this.holdStartMs = null
      this.holdFired = false
      this.pointEntryStartMs = null
      this.pointLastSeenMs = null
      this.dwellAnchor = null
      this.dwellStartMs = null
      this.exitStreak++
      if (this.exitStreak >= this.exitFrames) {
        this.stableGesture = 'NONE'
        this.trackpad.reanchorHand()
      }

      if (currentMode === 'POINTER' && this.sawHandInPointerSession) {
        if (this.handAbsentSinceMs === null) {
          this.handAbsentSinceMs = timestampMs
        } else if (timestampMs - this.handAbsentSinceMs >= this.handIdleExitMs) {
          this.handAbsentSinceMs = null
          this.sawHandInPointerSession = false
          events.push({ type: 'POINTER_IDLE_EXIT' })
        }
      }

      return {
        gesture: this.stableGesture,
        cursor: this.lastCursor,
        dwellProgress: 0,
        holdGestureProgress: 0,
        isPinching: false,
        isDragging: false,
        wantsHighFps: currentMode === 'POINTER',
        events
      }
    }

    this.handAbsentSinceMs = null
    const palm = computePalmCentroid(landmarks)

    // Phase C Cursor-Only Mode:
    // - Outside POINTER: stay in low-CPU idle watch and require a deliberate 450 ms Index-Point hold before entering POINTER.
    // - Inside POINTER: relaxed hand tracks smoothly (60 Hz Air-Trackpad) with voice clicks + optional Dwell-only.
    if (this.profile.handCursorOnly) {
      this.exitStreak = 0
      const rawPose = classifyRawGesture(landmarks, this.profile.pinchThreshold)

      if (currentMode !== 'POINTER') {
        if (rawPose === 'POINT') {
          if (this.pointEntryStartMs === null) {
            this.pointEntryStartMs = timestampMs
          }
          this.pointLastSeenMs = timestampMs
          const heldMs = timestampMs - this.pointEntryStartMs
          const holdGestureProgress = Math.min(1, heldMs / this.pointEntryMs)

          if (heldMs < this.pointEntryMs) {
            return {
              gesture: 'POINT',
              cursor: this.lastCursor,
              dwellProgress: 0,
              holdGestureProgress,
              isPinching: false,
              isDragging: false,
              wantsHighFps: true,
              events
            }
          }

          // Deliberate 450 ms Index-Point held: anchor smoothly to current cursor and activate POINTER!
          this.pointEntryStartMs = null
          this.pointLastSeenMs = null
          this.sawHandInPointerSession = true
          this.trackpad.reanchorHand()
        } else {
          if (
            this.pointLastSeenMs !== null &&
            timestampMs - this.pointLastSeenMs <= this.pointEntryGraceMs
          ) {
            const heldMs =
              this.pointEntryStartMs !== null ? timestampMs - this.pointEntryStartMs : 0
            return {
              gesture: 'POINT',
              cursor: this.lastCursor,
              dwellProgress: 0,
              holdGestureProgress: Math.min(1, heldMs / this.pointEntryMs),
              isPinching: false,
              isDragging: false,
              wantsHighFps: true,
              events
            }
          }
          this.pointEntryStartMs = null
          this.pointLastSeenMs = null
          this.dwellAnchor = null
          this.dwellStartMs = null
          return {
            gesture: rawPose,
            cursor: this.lastCursor,
            dwellProgress: 0,
            holdGestureProgress: 0,
            isPinching: false,
            isDragging: false,
            wantsHighFps: false,
            events
          }
        }
      }

      this.sawHandInPointerSession = true

      const computedCursor =
        this.profile.handControlStyle === 'trackpad'
          ? this.trackpad.updatePalmSample(
              1 - palm.x,
              palm.y,
              timestampMs,
              screenWidth,
              screenHeight
            )
          : this.computeDirectCursor(palm, timestampMs, screenWidth, screenHeight)

      this.lastCursor = computedCursor
      events.push({ type: 'POINT_ACTIVE', x: computedCursor.x, y: computedCursor.y })

      let dwellProgress = 0
      if (this.profile.dwellEnabled && timestampMs >= this.dwellCooldownUntilMs) {
        if (
          !this.dwellAnchor ||
          Math.hypot(computedCursor.x - this.dwellAnchor.x, computedCursor.y - this.dwellAnchor.y) >
            this.profile.dwellRadiusPx
        ) {
          this.dwellAnchor = computedCursor
          this.dwellStartMs = timestampMs
        } else if (this.dwellStartMs !== null) {
          const dwelledMs = timestampMs - this.dwellStartMs
          dwellProgress = Math.min(1, dwelledMs / this.profile.dwellMs)
          if (dwelledMs >= this.profile.dwellMs) {
            events.push({ type: 'DWELL_CLICK', x: computedCursor.x, y: computedCursor.y })
            this.dwellAnchor = null
            this.dwellStartMs = null
            this.dwellCooldownUntilMs = timestampMs + this.profile.dwellCooldownMs
            dwellProgress = 0
          }
        }
      } else {
        this.dwellAnchor = null
        this.dwellStartMs = null
      }

      return {
        gesture: 'POINT',
        cursor: computedCursor,
        dwellProgress,
        holdGestureProgress: 0,
        isPinching: false,
        isDragging: false,
        wantsHighFps: true,
        events
      }
    }

    // Legacy full-gesture mode (when handCursorOnly === false)
    const computedCursor =
      this.profile.handControlStyle === 'trackpad'
        ? this.trackpad.updatePalmSample(
            1 - palm.x,
            palm.y,
            timestampMs,
            screenWidth,
            screenHeight
          )
        : this.computeDirectCursor(palm, timestampMs, screenWidth, screenHeight)

    const rawGesture = classifyRawGesture(landmarks, this.profile.pinchThreshold)
    this.updateHysteresis(rawGesture)

    // 1. Handle PINCH -> Requires sustained hold to click (ignores brief accidental pinches)
    if (this.stableGesture === 'PINCH') {
      if (this.pinchStartMs === null) {
        this.pinchStartMs = timestampMs
        this.pinchLockedPos = this.lastCursor ?? computedCursor
        this.pinchClickFired = false
      }

      const heldMs = timestampMs - this.pinchStartMs
      const locked = this.pinchLockedPos ?? computedCursor
      const movedFromLock = Math.hypot(computedCursor.x - locked.x, computedCursor.y - locked.y)

      if (!this.isDragging && !this.pinchClickFired && heldMs >= 250 && movedFromLock > this.pinchDragMovePx) {
        this.isDragging = true
        events.push({ type: 'MOUSE_DOWN', button: 'left' })
      }

      if (!this.isDragging && !this.pinchClickFired && heldMs >= this.pinchHoldClickMs) {
        this.pinchClickFired = true
        events.push({ type: 'CLICK', button: 'left' })
        this.dwellCooldownUntilMs = timestampMs + this.profile.dwellCooldownMs
      }

      const activeCursor = this.isDragging ? computedCursor : locked
      this.lastCursor = activeCursor
      events.push({ type: 'POINT_ACTIVE', x: activeCursor.x, y: activeCursor.y })

      this.dwellAnchor = null
      this.dwellStartMs = null

      return {
        gesture: this.stableGesture,
        cursor: activeCursor,
        dwellProgress: 0,
        holdGestureProgress: this.isDragging
          ? 1
          : this.pinchClickFired
            ? 1
            : Math.min(1, heldMs / this.pinchHoldClickMs),
        isPinching: true,
        isDragging: this.isDragging,
        wantsHighFps: true,
        events
      }
    }

    if (this.pinchStartMs !== null) {
      if (this.isDragging) {
        this.isDragging = false
        events.push({ type: 'MOUSE_UP', button: 'left' })
        this.dwellCooldownUntilMs = timestampMs + this.profile.dwellCooldownMs
      }
      this.pinchStartMs = null
      this.pinchLockedPos = null
      this.pinchClickFired = false
    }

    // 2. Handle OPEN_PALM (Emergency Pause) & FIST (Toggle Dictation) holds
    let holdGestureProgress = 0
    if (this.stableGesture === 'OPEN_PALM' || this.stableGesture === 'FIST') {
      if (this.holdStartMs === null) {
        this.holdStartMs = timestampMs
        this.holdFired = false
      }
      const heldMs = timestampMs - this.holdStartMs
      holdGestureProgress = Math.min(1, heldMs / this.holdTriggerMs)
      if (!this.holdFired && heldMs >= this.holdTriggerMs) {
        this.holdFired = true
        events.push({
          type: this.stableGesture === 'OPEN_PALM' ? 'OPEN_PALM_HOLD' : 'FIST_HOLD'
        })
      }
      this.dwellAnchor = null
      this.dwellStartMs = null
      return {
        gesture: this.stableGesture,
        cursor: this.lastCursor,
        dwellProgress: 0,
        holdGestureProgress,
        isPinching: false,
        isDragging: false,
        wantsHighFps: true,
        events
      }
    } else {
      this.holdStartMs = null
      this.holdFired = false
    }

    // 3. Handle POINT -> Smooth cursor move + optional Dwell-Click
    let dwellProgress = 0
    if (this.stableGesture === 'POINT') {
      this.lastCursor = computedCursor
      events.push({ type: 'POINT_ACTIVE', x: computedCursor.x, y: computedCursor.y })

      if (this.profile.dwellEnabled && timestampMs >= this.dwellCooldownUntilMs) {
        if (
          !this.dwellAnchor ||
          Math.hypot(computedCursor.x - this.dwellAnchor.x, computedCursor.y - this.dwellAnchor.y) >
            this.profile.dwellRadiusPx
        ) {
          this.dwellAnchor = computedCursor
          this.dwellStartMs = timestampMs
        } else if (this.dwellStartMs !== null) {
          const dwelledMs = timestampMs - this.dwellStartMs
          dwellProgress = Math.min(1, dwelledMs / this.profile.dwellMs)
          if (dwelledMs >= this.profile.dwellMs) {
            events.push({ type: 'DWELL_CLICK', x: computedCursor.x, y: computedCursor.y })
            this.dwellAnchor = null
            this.dwellStartMs = null
            this.dwellCooldownUntilMs = timestampMs + this.profile.dwellCooldownMs
            dwellProgress = 0
          }
        }
      } else {
        this.dwellAnchor = null
        this.dwellStartMs = null
      }
    }

    return {
      gesture: this.stableGesture,
      cursor: this.lastCursor,
      dwellProgress,
      holdGestureProgress,
      isPinching: false,
      isDragging: false,
      wantsHighFps: this.stableGesture === 'POINT',
      events
    }
  }

  private computeDirectCursor(
    palm: { x: number; y: number },
    timestampMs: number,
    screenWidth: number,
    screenHeight: number
  ): { x: number; y: number } {
    const normMapped = mapHandBoxNormalized(palm.x, palm.y, this.profile.handBox, true)
    const spikeFiltered = this.spikeGuard.filter(normMapped.x, normMapped.y)
    const normFiltered = this.pointerFilter.filter(spikeFiltered.x, spikeFiltered.y, timestampMs)
    const rawScreenCursor = {
      x: Math.round(normFiltered.x * Math.max(1, screenWidth - 1)),
      y: Math.round(normFiltered.y * Math.max(1, screenHeight - 1))
    }
    return applyJitterDeadzone(this.lastCursor, rawScreenCursor, 4)
  }

  private updateHysteresis(raw: HandGesture): void {
    if (raw === this.stableGesture) {
      this.candidateGesture = raw
      this.candidateStreak = 0
      this.exitStreak = 0
      return
    }

    const requiredEnter = this.enterFrames
    const requiredExit = this.stableGesture === 'PINCH' ? 2 : this.exitFrames

    if (raw === this.candidateGesture) {
      this.candidateStreak++
    } else {
      this.candidateGesture = raw
      this.candidateStreak = 1
    }

    this.exitStreak++

    if (this.candidateStreak >= requiredEnter) {
      this.stableGesture = raw
      this.candidateStreak = 0
      this.exitStreak = 0
    } else if (
      this.exitStreak >= requiredExit &&
      (raw === 'NONE' || this.stableGesture === 'PINCH')
    ) {
      this.stableGesture = raw === 'POINT' ? 'POINT' : 'NONE'
      this.candidateStreak = 0
      this.exitStreak = 0
    }
  }
}
