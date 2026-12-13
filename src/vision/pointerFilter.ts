import type { CalibrationBox } from '../core/types'

function alphaFromCutoff(cutoff: number, dtSec: number): number {
  const tau = 1.0 / (2 * Math.PI * Math.max(0.0001, cutoff))
  return 1.0 / (1.0 + tau / Math.max(0.001, dtSec))
}

class LowPassFilter {
  private prev: number | null = null

  reset(): void {
    this.prev = null
  }

  filter(value: number, alpha: number): number {
    if (this.prev === null) {
      this.prev = value
      return value
    }
    const next = alpha * value + (1 - alpha) * this.prev
    this.prev = next
    return next
  }

  last(): number | null {
    return this.prev
  }
}

/**
 * One-Euro adaptive low-pass filter:
 * Heavily damps hand tremor when moving slowly while remaining snappy during fast sweeps.
 */
export class OneEuroFilter1D {
  private readonly xFilter = new LowPassFilter()
  private readonly dxFilter = new LowPassFilter()
  private prevTimeMs: number | null = null

  constructor(
    private minCutoff = 0.25,
    private beta = 0.008,
    private readonly dCutoff = 1.0
  ) {}

  setTuning(minCutoff: number, beta: number): void {
    this.minCutoff = minCutoff
    this.beta = beta
  }

  reset(): void {
    this.xFilter.reset()
    this.dxFilter.reset()
    this.prevTimeMs = null
  }

  filter(value: number, timestampMs: number): number {
    if (this.prevTimeMs === null) {
      this.prevTimeMs = timestampMs
      this.dxFilter.filter(0, 1)
      return this.xFilter.filter(value, 1)
    }

    const dtSec = Math.max(0.004, (timestampMs - this.prevTimeMs) / 1000)
    this.prevTimeMs = timestampMs

    const prevX = this.xFilter.last() ?? value
    const dx = (value - prevX) / dtSec
    const edx = this.dxFilter.filter(dx, alphaFromCutoff(this.dCutoff, dtSec))
    const cutoff = this.minCutoff + this.beta * Math.abs(edx)
    return this.xFilter.filter(value, alphaFromCutoff(cutoff, dtSec))
  }
}

export class OneEuroFilter2D {
  private readonly fx: OneEuroFilter1D
  private readonly fy: OneEuroFilter1D

  constructor(minCutoff = 0.25, beta = 0.008, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff)
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff)
  }

  setTuning(minCutoff: number, beta: number): void {
    this.fx.setTuning(minCutoff, beta)
    this.fy.setTuning(minCutoff, beta)
  }

  reset(): void {
    this.fx.reset()
    this.fy.reset()
  }

  filter(x: number, y: number, timestampMs: number): { x: number; y: number } {
    return {
      x: this.fx.filter(x, timestampMs),
      y: this.fy.filter(y, timestampMs)
    }
  }
}

/**
 * Rejects single-frame outlier landmark spikes before smoothing.
 */
export class SpikeGuard2D {
  private lastAccepted: { x: number; y: number } | null = null
  private pendingSpike: { x: number; y: number } | null = null

  constructor(private readonly maxStepNorm = 0.08) {}

  reset(): void {
    this.lastAccepted = null
    this.pendingSpike = null
  }

  filter(x: number, y: number): { x: number; y: number } {
    if (!this.lastAccepted) {
      this.lastAccepted = { x, y }
      return this.lastAccepted
    }

    const jump = Math.hypot(x - this.lastAccepted.x, y - this.lastAccepted.y)
    if (jump <= this.maxStepNorm) {
      this.pendingSpike = null
      this.lastAccepted = { x, y }
      return this.lastAccepted
    }

    if (
      this.pendingSpike &&
      Math.hypot(x - this.pendingSpike.x, y - this.pendingSpike.y) <= this.maxStepNorm
    ) {
      this.pendingSpike = null
      this.lastAccepted = { x, y }
      return this.lastAccepted
    }

    this.pendingSpike = { x, y }
    return this.lastAccepted
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function clamp01(v: number): number {
  return clamp(v, 0, 1)
}

/**
 * Relative "Air-Trackpad" cursor controller with 2-stage smoothing, soft-knee deadzone,
 * mouse acceleration, and continuous 60Hz exponential glide interpolation.
 */
export class AirTrackpadController {
  private readonly spikeGuard = new SpikeGuard2D(0.09)
  private smoothedPalm: { x: number; y: number } | null = null
  private prevSamplePalm: { x: number; y: number } | null = null
  private lastSampleMs = 0

  private targetPos: { x: number; y: number } = { x: 400, y: 300 }
  private displayPos: { x: number; y: number } = { x: 400, y: 300 }
  private lastAnimMs = 0
  private initialized = false

  constructor(
    private sensitivity = 1.65,
    private readonly noiseFloor = 0.0014,
    private readonly palmEmaAlpha = 0.45,
    private readonly glideTauSec = 0.032
  ) {}

  setSensitivity(sensitivity: number): void {
    this.sensitivity = clamp(sensitivity, 0.5, 4.0)
  }

  seedCursor(x: number, y: number): void {
    this.targetPos = { x, y }
    this.displayPos = { x, y }
    this.initialized = true
  }

  reanchorHand(): void {
    this.spikeGuard.reset()
    this.smoothedPalm = null
    this.prevSamplePalm = null
  }

  reset(): void {
    this.reanchorHand()
    this.lastSampleMs = 0
    this.lastAnimMs = 0
  }

  updatePalmSample(
    mirroredX: number,
    y: number,
    timestampMs: number,
    screenWidth: number,
    screenHeight: number
  ): { x: number; y: number } {
    if (!this.initialized) {
      this.seedCursor(Math.round(screenWidth * 0.5), Math.round(screenHeight * 0.5))
    }

    // Re-anchor smoothly if hand left camera for > 260 ms so re-entry never jumps
    if (this.lastSampleMs > 0 && timestampMs - this.lastSampleMs > 260) {
      this.reanchorHand()
    }
    this.lastSampleMs = timestampMs

    const guarded = this.spikeGuard.filter(mirroredX, y)
    if (!this.smoothedPalm) {
      this.smoothedPalm = { ...guarded }
    } else {
      this.smoothedPalm = {
        x: this.palmEmaAlpha * guarded.x + (1 - this.palmEmaAlpha) * this.smoothedPalm.x,
        y: this.palmEmaAlpha * guarded.y + (1 - this.palmEmaAlpha) * this.smoothedPalm.y
      }
    }

    if (!this.prevSamplePalm) {
      this.prevSamplePalm = { ...this.smoothedPalm }
      return this.getTargetCursor()
    }

    const dx = this.smoothedPalm.x - this.prevSamplePalm.x
    const dy = this.smoothedPalm.y - this.prevSamplePalm.y
    this.prevSamplePalm = { ...this.smoothedPalm }

    const mag = Math.hypot(dx, dy)
    if (mag <= this.noiseFloor) {
      return this.getTargetCursor()
    }

    const effectiveMag = mag - this.noiseFloor
    const ux = dx / mag
    const uy = dy / mag

    // Precision at low speed + fast sweep acceleration
    const baseScale = Math.max(screenWidth, screenHeight) * 1.45 * this.sensitivity
    const accel = 0.65 + Math.min(2.2, Math.pow(effectiveMag / 0.015, 0.65))
    const movePx = effectiveMag * baseScale * accel

    this.targetPos = {
      x: clamp(this.targetPos.x + ux * movePx, 0, Math.max(1, screenWidth - 1)),
      y: clamp(this.targetPos.y + uy * movePx, 0, Math.max(1, screenHeight - 1))
    }

    return this.getTargetCursor()
  }

  stepAnimation(nowMs: number): { x: number; y: number } {
    if (this.lastAnimMs === 0) {
      this.lastAnimMs = nowMs
      return {
        x: Math.round(this.displayPos.x),
        y: Math.round(this.displayPos.y)
      }
    }

    const dtSec = clamp((nowMs - this.lastAnimMs) / 1000, 0.001, 0.05)
    this.lastAnimMs = nowMs
    const alpha = 1 - Math.exp(-dtSec / this.glideTauSec)

    this.displayPos = {
      x: this.displayPos.x + (this.targetPos.x - this.displayPos.x) * alpha,
      y: this.displayPos.y + (this.targetPos.y - this.displayPos.y) * alpha
    }

    return {
      x: Math.round(this.displayPos.x),
      y: Math.round(this.displayPos.y)
    }
  }

  getTargetCursor(): { x: number; y: number } {
    return {
      x: Math.round(this.targetPos.x),
      y: Math.round(this.targetPos.y)
    }
  }
}

export function mapHandBoxNormalized(
  rawX: number,
  rawY: number,
  handBox: CalibrationBox,
  mirrorX = true
): { x: number; y: number } {
  const xInput = mirrorX ? 1 - rawX : rawX
  const spanX = Math.max(0.08, handBox.maxX - handBox.minX)
  const spanY = Math.max(0.08, handBox.maxY - handBox.minY)

  return {
    x: clamp01((xInput - handBox.minX) / spanX),
    y: clamp01((rawY - handBox.minY) / spanY)
  }
}

export function mapHandBoxToScreen(
  rawX: number,
  rawY: number,
  handBox: CalibrationBox,
  screenWidth: number,
  screenHeight: number,
  mirrorX = true
): { x: number; y: number } {
  const norm = mapHandBoxNormalized(rawX, rawY, handBox, mirrorX)
  return {
    x: Math.round(norm.x * Math.max(1, screenWidth - 1)),
    y: Math.round(norm.y * Math.max(1, screenHeight - 1))
  }
}

export function applyJitterDeadzone(
  prev: { x: number; y: number } | null,
  next: { x: number; y: number },
  deadzonePx = 5.5
): { x: number; y: number } {
  if (!prev) return next
  const dist = Math.hypot(next.x - prev.x, next.y - prev.y)
  return dist < deadzonePx ? prev : next
}
