import { describe, expect, it } from 'vitest'
import { DEFAULT_ACCESSIBILITY_PROFILE } from '../src/core/profileManager'
import {
  classifyRawGesture,
  HandGestureProcessor,
  type NormalizedLandmark
} from '../src/vision/handProcessor'
import {
  AirTrackpadController,
  applyJitterDeadzone,
  mapHandBoxToScreen,
  OneEuroFilter2D,
  SpikeGuard2D
} from '../src/vision/pointerFilter'

function makeBaseHand(centerX = 0.5, centerY = 0.56): NormalizedLandmark[] {
  const dx = centerX - 0.5
  const dy = centerY - 0.56
  const pts: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({ x: centerX, y: centerY }))
  pts[0] = { x: 0.5 + dx, y: 0.8 + dy } // wrist
  pts[5] = { x: 0.45 + dx, y: 0.58 + dy } // index MCP
  pts[9] = { x: 0.5 + dx, y: 0.56 + dy } // middle MCP
  pts[13] = { x: 0.55 + dx, y: 0.58 + dy } // ring MCP
  pts[17] = { x: 0.6 + dx, y: 0.61 + dy } // pinky MCP

  pts[6] = { x: 0.45 + dx, y: 0.48 + dy }
  pts[8] = { x: 0.45 + dx, y: 0.56 + dy }
  pts[10] = { x: 0.5 + dx, y: 0.48 + dy }
  pts[12] = { x: 0.5 + dx, y: 0.57 + dy }
  pts[14] = { x: 0.55 + dx, y: 0.50 + dy }
  pts[16] = { x: 0.55 + dx, y: 0.59 + dy }
  pts[18] = { x: 0.6 + dx, y: 0.52 + dy }
  pts[20] = { x: 0.6 + dx, y: 0.61 + dy }
  pts[4] = { x: 0.36 + dx, y: 0.55 + dy }
  return pts
}

function makePointHand(centerX = 0.5, centerY = 0.56): NormalizedLandmark[] {
  const pts = makeBaseHand(centerX, centerY)
  const dx = centerX - 0.5
  const dy = centerY - 0.56
  pts[6] = { x: 0.45 + dx, y: 0.46 + dy }
  pts[8] = { x: 0.45 + dx, y: 0.25 + dy } // index extended
  return pts
}

function makePinchHand(centerX = 0.5, centerY = 0.56): NormalizedLandmark[] {
  const pts = makePointHand(centerX, centerY)
  pts[4] = { x: pts[8].x + 0.01, y: pts[8].y + 0.01 }
  return pts
}

function makeOpenPalmHand(centerX = 0.5, centerY = 0.56): NormalizedLandmark[] {
  const pts = makeBaseHand(centerX, centerY)
  const dx = centerX - 0.5
  const dy = centerY - 0.56
  pts[8] = { x: 0.43 + dx, y: 0.24 + dy }
  pts[12] = { x: 0.5 + dx, y: 0.22 + dy }
  pts[16] = { x: 0.57 + dx, y: 0.25 + dy }
  pts[20] = { x: 0.63 + dx, y: 0.3 + dy }
  pts[4] = { x: 0.3 + dx, y: 0.5 + dy }
  return pts
}

describe('pointerFilter & AirTrackpadController', () => {
  it('maps calibrated handBox to full screen with mirrored X', () => {
    const box = { minX: 0.2, maxX: 0.8, minY: 0.2, maxY: 0.8 }
    const center = mapHandBoxToScreen(0.5, 0.5, box, 1920, 1080, true)
    expect(center.x).toBeGreaterThan(940)
    expect(center.x).toBeLessThan(980)
    expect(center.y).toBeGreaterThan(520)
    expect(center.y).toBeLessThan(560)

    const rightEdge = mapHandBoxToScreen(0.2, 0.2, box, 1920, 1080, true)
    expect(rightEdge.x).toBe(1919)
    expect(rightEdge.y).toBe(0)
  })

  it('smooths normalized jitter heavily with OneEuroFilter2D, SpikeGuard2D, and deadzone', () => {
    const f = new OneEuroFilter2D(0.25, 0.008)
    const p1 = f.filter(0.5, 0.5, 0)
    const p2 = f.filter(0.51, 0.49, 33)
    expect(p1).toEqual({ x: 0.5, y: 0.5 })
    expect(p2.x).toBeGreaterThan(0.5)
    expect(p2.x).toBeLessThan(0.502)

    const sg = new SpikeGuard2D(0.08)
    expect(sg.filter(0.5, 0.5)).toEqual({ x: 0.5, y: 0.5 })
    expect(sg.filter(0.8, 0.8)).toEqual({ x: 0.5, y: 0.5 })

    expect(applyJitterDeadzone({ x: 500, y: 500 }, { x: 503, y: 499 }, 5.5)).toEqual({
      x: 500,
      y: 500
    })
  })

  it('glides smoothly in AirTrackpadController, suppresses micro-noise, and scales sweeps', () => {
    const tp = new AirTrackpadController(1.65)
    tp.seedCursor(500, 500)

    // Initial sample anchors without moving
    expect(tp.updatePalmSample(0.5, 0.5, 0, 1920, 1080)).toEqual({ x: 500, y: 500 })

    // Sub-threshold camera jitter (0.0008) produces zero drift
    expect(tp.updatePalmSample(0.5008, 0.5005, 33, 1920, 1080)).toEqual({ x: 500, y: 500 })

    // Intentional hand sweep right moves target smoothly right
    const target = tp.updatePalmSample(0.55, 0.5, 66, 1920, 1080)
    expect(target.x).toBeGreaterThan(560)

    // 60Hz glide steps smoothly toward target rather than jumping instantly
    const step1 = tp.stepAnimation(66)
    const step2 = tp.stepAnimation(82)
    expect(step2.x).toBeGreaterThanOrEqual(step1.x)
    expect(step2.x).toBeLessThanOrEqual(target.x)
  })
})

describe('HandGestureProcessor', () => {
  it('classifies POINT, PINCH, OPEN_PALM, and FIST accurately', () => {
    expect(classifyRawGesture(makePointHand())).toBe('POINT')
    expect(classifyRawGesture(makePinchHand())).toBe('PINCH')
    expect(classifyRawGesture(makeOpenPalmHand())).toBe('OPEN_PALM')
    expect(classifyRawGesture(makeBaseHand())).toBe('FIST')
  })

  it('keeps control strictly to cursor in default Cursor-Only Trackpad mode and supports optional Dwell-only', () => {
    const proc = new HandGestureProcessor(DEFAULT_ACCESSIBILITY_PROFILE)
    proc.seedCursor(800, 500)

    // Even with an OPEN_PALM or PINCH pose, cursor moves smoothly and emits zero pinch clicks
    for (let i = 0; i < 25; i++) {
      const out = proc.processFrame(
        makeOpenPalmHand(0.5 - i * 0.004, 0.56),
        i * 40,
        1920,
        1080
      )
      expect(out.events.some((e) => e.type === 'POINT_ACTIVE')).toBe(true)
      expect(out.events.some((e) => e.type === 'OPEN_PALM_HOLD')).toBe(false)
      expect(out.events.some((e) => e.type === 'CLICK')).toBe(false)
      expect(out.events.some((e) => e.type === 'DWELL_CLICK')).toBe(false)
    }

    // Enabling optional Dwell-Click in Cursor-Only mode fires DWELL_CLICK when steady, still zero Pinch clicks
    proc.updateProfile({ ...DEFAULT_ACCESSIBILITY_PROFILE, dwellEnabled: true, dwellMs: 500 })
    let sawDwell = false
    for (let t = 1000; t <= 1800; t += 40) {
      const out = proc.processFrame(makePinchHand(0.5, 0.56), t, 1920, 1080)
      expect(out.events.some((e) => e.type === 'CLICK')).toBe(false)
      if (out.events.some((e) => e.type === 'DWELL_CLICK')) sawDwell = true
    }
    expect(sawDwell).toBe(true)
  })

  it('ignores brief accidental pinch and clicks only on sustained pinch hold or drags on move', () => {
    const proc = new HandGestureProcessor({
      ...DEFAULT_ACCESSIBILITY_PROFILE,
      handCursorOnly: false,
      handControlStyle: 'direct',
      dwellEnabled: false
    })

    for (let t = 0; t <= 120; t += 40) {
      proc.processFrame(makePointHand(0.5, 0.56), t, 1920, 1080)
    }

    for (let t = 160; t <= 320; t += 40) {
      const out = proc.processFrame(makePinchHand(0.5, 0.56), t, 1920, 1080)
      expect(out.events.some((e) => e.type === 'CLICK')).toBe(false)
    }
    const briefRelease1 = proc.processFrame(makePointHand(0.5, 0.56), 360, 1920, 1080)
    const briefRelease2 = proc.processFrame(makePointHand(0.5, 0.56), 400, 1920, 1080)
    expect(briefRelease1.events.some((e) => e.type === 'CLICK')).toBe(false)
    expect(briefRelease2.events.some((e) => e.type === 'CLICK')).toBe(false)

    let longHoldClicked = false
    for (let t = 500; t <= 1300; t += 40) {
      const out = proc.processFrame(makePinchHand(0.5, 0.56), t, 1920, 1080)
      if (out.events.some((e) => e.type === 'CLICK')) longHoldClicked = true
    }
    expect(longHoldClicked).toBe(true)

    proc.processFrame(makePointHand(0.5, 0.56), 1340, 1920, 1080)
    proc.processFrame(makePointHand(0.5, 0.56), 1380, 1920, 1080)

    for (let t = 1420; t <= 1580; t += 40) {
      proc.processFrame(makePinchHand(0.5, 0.56), t, 1920, 1080)
    }
    let sawMouseDown = false
    for (let t = 1620; t <= 2200; t += 40) {
      const out = proc.processFrame(makePinchHand(0.38, 0.56), t, 1920, 1080)
      if (out.events.some((e) => e.type === 'MOUSE_DOWN')) sawMouseDown = true
    }
    expect(sawMouseDown).toBe(true)

    proc.processFrame(makePointHand(0.38, 0.56), 2240, 1920, 1080)
    const dropOut = proc.processFrame(makePointHand(0.38, 0.56), 2280, 1920, 1080)
    expect(dropOut.events.some((e) => e.type === 'MOUSE_UP')).toBe(true)
  })

  it('triggers dwell-click when holding steady and OPEN_PALM_HOLD for emergency stop', () => {
    const proc = new HandGestureProcessor({
      ...DEFAULT_ACCESSIBILITY_PROFILE,
      handCursorOnly: false,
      handControlStyle: 'direct',
      dwellEnabled: true,
      dwellMs: 800
    })

    let dwellClicked = false
    for (let t = 0; t <= 1200; t += 40) {
      const out = proc.processFrame(makePointHand(0.5, 0.56), t, 1920, 1080)
      if (out.events.some((e) => e.type === 'DWELL_CLICK')) dwellClicked = true
    }
    expect(dwellClicked).toBe(true)

    let palmFired = false
    for (let t = 1300; t <= 2300; t += 50) {
      const out = proc.processFrame(makeOpenPalmHand(), t, 1920, 1080)
      if (out.events.some((e) => e.type === 'OPEN_PALM_HOLD')) palmFired = true
    }
    expect(palmFired).toBe(true)
  })

  it('stays in low-FPS idle watch on stray hand/palm and enters POINTER only on 450 ms index point, exiting after 2.4 s out of frame', () => {
    const proc = new HandGestureProcessor(DEFAULT_ACCESSIBILITY_PROFILE)
    proc.seedCursor(500, 500)

    // 1. Open palm waving in PAUSED mode does NOT enter POINTER and keeps wantsHighFps = false
    for (let t = 0; t <= 800; t += 160) {
      const out = proc.processFrame(makeOpenPalmHand(), t, 1920, 1080, 'PAUSED')
      expect(out.wantsHighFps).toBe(false)
      expect(out.events.some((e) => e.type === 'POINT_ACTIVE')).toBe(false)
    }

    // 2. Brief <400ms index point warns up FPS (wantsHighFps = true) without entering POINTER yet
    const p1 = proc.processFrame(makePointHand(), 1000, 1920, 1080, 'PAUSED')
    const p2 = proc.processFrame(makePointHand(), 1300, 1920, 1080, 'PAUSED')
    expect(p1.wantsHighFps).toBe(true)
    expect(p2.events.some((e) => e.type === 'POINT_ACTIVE')).toBe(false)
    expect(p2.holdGestureProgress).toBeGreaterThan(0.5)

    // 3. Holding index point >= 450 ms emits POINT_ACTIVE cleanly
    const p3 = proc.processFrame(makePointHand(), 1460, 1920, 1080, 'PAUSED')
    expect(p3.events.some((e) => e.type === 'POINT_ACTIVE')).toBe(true)

    // 4. Inside POINTER, dropping hand out of frame for >= 2400 ms emits POINTER_IDLE_EXIT
    const miss1 = proc.processFrame(null, 2000, 1920, 1080, 'POINTER')
    expect(miss1.events.some((e) => e.type === 'POINTER_IDLE_EXIT')).toBe(false)
    const miss2 = proc.processFrame(null, 4450, 1920, 1080, 'POINTER')
    expect(miss2.events.some((e) => e.type === 'POINTER_IDLE_EXIT')).toBe(true)
  })
})
