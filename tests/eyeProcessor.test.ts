import { describe, expect, it } from 'vitest'
import { DEFAULT_ACCESSIBILITY_PROFILE } from '../src/core/profileManager'
import {
  extractEyeMetrics,
  EyeScrollProcessor,
  fitGazeCalibration,
  type FaceBlendshapeCategory
} from '../src/vision/eyeProcessor'
import type { NormalizedLandmark } from '../src/vision/handProcessor'

function makeFaceLandmarks(opts?: {
  irisRatioY?: number
  noseOffsetY?: number
  eyeOpen?: number
}): NormalizedLandmark[] {
  const pts: NormalizedLandmark[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }))
  const irisRatio = opts?.irisRatioY ?? 0.5
  const eyeOpen = opts?.eyeOpen ?? 0.03
  const eyeMidY = 0.42
  const topY = eyeMidY - eyeOpen * 0.5
  const bottomY = eyeMidY + eyeOpen * 0.5
  const irisY = topY + irisRatio * (bottomY - topY)

  pts[10] = { x: 0.5, y: 0.25 } // forehead
  pts[152] = { x: 0.5, y: 0.75 } // chin -> faceHeight = 0.5
  pts[33] = { x: 0.38, y: eyeMidY }
  pts[263] = { x: 0.62, y: eyeMidY }
  pts[1] = { x: 0.5, y: eyeMidY + (opts?.noseOffsetY ?? 0.14) } // headPitch ~0.28

  // Left eye lids + iris
  pts[159] = { x: 0.42, y: topY }
  pts[145] = { x: 0.42, y: bottomY }
  pts[468] = { x: 0.42, y: irisY }

  // Right eye lids + iris
  pts[386] = { x: 0.58, y: topY }
  pts[374] = { x: 0.58, y: bottomY }
  pts[473] = { x: 0.58, y: irisY }

  return pts
}

describe('EyeScrollProcessor & 3-Point Calibration', () => {
  it('fits top/center/bottom calibration samples to screen vertical span', () => {
    const proc = new EyeScrollProcessor(DEFAULT_ACCESSIBILITY_PROFILE)
    const topRaw = proc.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.22, noseOffsetY: 0.09 }))!
    )
    const centerRaw = proc.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.5, noseOffsetY: 0.14 }))!
    )
    const bottomRaw = proc.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.78, noseOffsetY: 0.19 }))!
    )

    const cal = fitGazeCalibration({
      topSamples: [topRaw],
      centerSamples: [centerRaw],
      bottomSamples: [bottomRaw]
    })

    const mappedTop = topRaw * cal.scaleY + cal.offsetY
    const mappedCenter = centerRaw * cal.scaleY + cal.offsetY
    const mappedBottom = bottomRaw * cal.scaleY + cal.offsetY

    expect(mappedTop).toBeLessThan(0.18)
    expect(mappedCenter).toBeCloseTo(0.5, 2)
    expect(mappedBottom).toBeGreaterThan(0.82)
  })

  it('suppresses blinks, auto-suspends in POINTER mode, and emits paced TOP/BOTTOM dwell scrolls', () => {
    const base = new EyeScrollProcessor(DEFAULT_ACCESSIBILITY_PROFILE)
    const topRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.2, noseOffsetY: 0.08 }))!
    )
    const centerRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.5, noseOffsetY: 0.14 }))!
    )
    const bottomRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.8, noseOffsetY: 0.2 }))!
    )

    const profile = {
      ...DEFAULT_ACCESSIBILITY_PROFILE,
      gazeCalibration: fitGazeCalibration({
        topSamples: [topRaw],
        centerSamples: [centerRaw],
        bottomSamples: [bottomRaw]
      }),
      eyeScrollDwellMs: 350,
      eyeScrollSpeed: 3
    }
    const eye = new EyeScrollProcessor(profile)
    const lookUpFace = makeFaceLandmarks({ irisRatioY: 0.2, noseOffsetY: 0.08 })
    const lookDownFace = makeFaceLandmarks({ irisRatioY: 0.8, noseOffsetY: 0.2 })

    // 1. Disabled when POINTER mode is active
    const ptrOut = eye.processFrame(lookDownFace, undefined, 100, 'POINTER', true)
    expect(ptrOut.zone).toBe('NONE')
    expect(ptrOut.scrollEvent).toBeNull()

    // 2. Blink frame is ignored cleanly
    const blinkShapes: FaceBlendshapeCategory[] = [
      { categoryName: 'eyeBlinkLeft', score: 0.8 },
      { categoryName: 'eyeBlinkRight', score: 0.85 }
    ]
    const blinkOut = eye.processFrame(lookDownFace, blinkShapes, 200, 'PAUSED', true)
    expect(blinkOut.isBlinking).toBe(true)
    expect(blinkOut.scrollEvent).toBeNull()

    // 3. Dwell in BOTTOM zone for >= 350 ms triggers scroll down
    let sawDownScroll = false
    for (let t = 300; t <= 1200; t += 85) {
      const out = eye.processFrame(lookDownFace, undefined, t, 'DICTATION', true)
      if (out.scrollEvent?.direction === 'down') {
        sawDownScroll = true
        expect(out.scrollEvent.amount).toBe(3)
      }
    }
    expect(sawDownScroll).toBe(true)

    // 4. Dwell in TOP zone triggers scroll up
    let sawUpScroll = false
    for (let t = 1300; t <= 2400; t += 85) {
      const out = eye.processFrame(lookUpFace, undefined, t, 'DICTATION', true)
      if (out.scrollEvent?.direction === 'up') {
        sawUpScroll = true
      }
    }
    expect(sawUpScroll).toBe(true)
  })

  it('allows downward gaze with mild eyelid droop (blendshape < 0.62) to scroll without false blink freeze', () => {
    const base = new EyeScrollProcessor(DEFAULT_ACCESSIBILITY_PROFILE)
    const topRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.2, noseOffsetY: 0.08 }))!
    )
    const centerRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.5, noseOffsetY: 0.14 }))!
    )
    const bottomRaw = base.computeRawFeature(
      extractEyeMetrics(makeFaceLandmarks({ irisRatioY: 0.8, noseOffsetY: 0.2 }))!
    )

    const profile = {
      ...DEFAULT_ACCESSIBILITY_PROFILE,
      gazeCalibration: fitGazeCalibration({
        topSamples: [topRaw],
        centerSamples: [centerRaw],
        bottomSamples: [bottomRaw]
      }),
      eyeScrollDwellMs: 300,
      eyeScrollSpeed: 2
    }
    const eye = new EyeScrollProcessor(profile)
    const lookDownFace = makeFaceLandmarks({ irisRatioY: 0.8, noseOffsetY: 0.2 })
    const downLidDroop: FaceBlendshapeCategory[] = [
      { categoryName: 'eyeBlinkLeft', score: 0.55 },
      { categoryName: 'eyeBlinkRight', score: 0.55 },
      { categoryName: 'eyeLookDownLeft', score: 0.45 },
      { categoryName: 'eyeLookDownRight', score: 0.45 }
    ]

    let sawDownScroll = false
    for (let t = 100; t <= 900; t += 85) {
      const out = eye.processFrame(lookDownFace, downLidDroop, t, 'DICTATION', true)
      expect(out.isBlinking).toBe(false)
      if (out.scrollEvent?.direction === 'down') {
        sawDownScroll = true
      }
    }
    expect(sawDownScroll).toBe(true)
  })

  it('compensates compressed downward gaze spans and prevents edge-bar flicker across transient jitter/dropouts', () => {
    // Asymmetric samples: top is 0.16 below center, bottom is only 0.05 above center (eyelid droop)
    const cal = fitGazeCalibration({
      topSamples: [0.34],
      centerSamples: [0.5],
      bottomSamples: [0.55]
    })
    expect(cal.scaleDown).toBeGreaterThan(cal.scaleUp ?? 0)

    const proc = new EyeScrollProcessor({
      ...DEFAULT_ACCESSIBILITY_PROFILE,
      gazeCalibration: cal,
      eyeScrollDwellMs: 320,
      eyeScrollBottomZone: 0.78
    })

    // Repeated frames at bottom feature (~0.55) should enter BOTTOM zone cleanly
    const downFace = makeFaceLandmarks({ irisRatioY: 0.62, noseOffsetY: 0.165 })
    const downBlend: FaceBlendshapeCategory[] = [
      { categoryName: 'eyeLookDownLeft', score: 0.35 },
      { categoryName: 'eyeLookDownRight', score: 0.35 }
    ]

    let lastOut = proc.processFrame(downFace, downBlend, 100, 'PAUSED', true)
    for (let t = 185; t <= 450; t += 85) {
      lastOut = proc.processFrame(downFace, downBlend, t, 'PAUSED', true)
    }
    expect(lastOut.zone).toBe('BOTTOM')
    expect(lastOut.dwellProgress).toBeGreaterThan(0)

    // A single dropped landmark frame (< 260ms) must keep BOTTOM anchor & progress without flickering to NONE
    const dropoutOut = proc.processFrame(null, undefined, 535, 'PAUSED', true)
    expect(dropoutOut.zone).toBe('BOTTOM')
    expect(dropoutOut.dwellProgress).toBeGreaterThanOrEqual(lastOut.dwellProgress)
  })
})
