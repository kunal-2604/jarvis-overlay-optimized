import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'

interface InitFaceWorkerMessage {
  type: 'init'
  wasmBaseUrl: string
  faceModelUrl: string
}

interface FaceFrameMessage {
  type: 'frame'
  bitmap: ImageBitmap
  timestampMs: number
}

interface DisposeMessage {
  type: 'dispose'
}

type FaceWorkerInbound = InitFaceWorkerMessage | FaceFrameMessage | DisposeMessage

let faceLandmarker: FaceLandmarker | null = null
let busy = false
let lastFaceTimestampMs = 0
let activeDelegate: 'GPU' | 'CPU' = 'GPU'
let savedWasmBaseUrl: string | null = null
let savedFaceModelUrl: string | null = null

function nextMonotonicTimestamp(candidateMs: number, prevMs: number): number {
  const floored = Number.isFinite(candidateMs) ? Math.floor(candidateMs) : prevMs + 1
  return floored > prevMs ? floored : prevMs + 1
}

function warmupLandmarker(landmarker: FaceLandmarker): void {
  if (typeof OffscreenCanvas === 'undefined') return
  const warmup = new OffscreenCanvas(64, 64)
  const ctx = warmup.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 64, 64)
  const bmp = warmup.transferToImageBitmap()
  try {
    lastFaceTimestampMs = nextMonotonicTimestamp(1, lastFaceTimestampMs)
    landmarker.detectForVideo(bmp, lastFaceTimestampMs)
  } finally {
    bmp.close()
  }
}

async function createWithDelegate(
  wasmBaseUrl: string,
  faceModelUrl: string,
  delegate: 'GPU' | 'CPU',
  cacheBust?: string
): Promise<FaceLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(wasmBaseUrl, true)
  const loaderPath = cacheBust
    ? `${vision.wasmLoaderPath}${vision.wasmLoaderPath.includes('?') ? '&' : '?'}${cacheBust}`
    : vision.wasmLoaderPath
  const landmarker = await FaceLandmarker.createFromOptions(
    { ...vision, wasmLoaderPath: loaderPath },
    {
      baseOptions: { modelAssetPath: faceModelUrl, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.35,
      minFacePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
      outputFaceBlendshapes: true
    }
  )
  warmupLandmarker(landmarker)
  return landmarker
}

async function initFace(wasmBaseUrl: string, faceModelUrl: string): Promise<void> {
  savedWasmBaseUrl = wasmBaseUrl
  savedFaceModelUrl = faceModelUrl
  if (faceLandmarker) {
    self.postMessage({ type: 'face-ready' })
    return
  }

  lastFaceTimestampMs = 0
  // Prefer GPU hardware offload to keep laptop CPU light; automatically fall back to CPU with cache-buster
  try {
    activeDelegate = 'GPU'
    faceLandmarker = await createWithDelegate(wasmBaseUrl, faceModelUrl, 'GPU')
  } catch {
    faceLandmarker?.close()
    faceLandmarker = null
    lastFaceTimestampMs = 0
    activeDelegate = 'CPU'
    faceLandmarker = await createWithDelegate(wasmBaseUrl, faceModelUrl, 'CPU', 'delegate=cpu')
  }

  self.postMessage({ type: 'face-ready' })
}

self.onmessage = async (event: MessageEvent<FaceWorkerInbound>) => {
  const msg = event.data

  if (msg.type === 'init') {
    try {
      await initFace(msg.wasmBaseUrl, msg.faceModelUrl)
    } catch (err) {
      self.postMessage({
        type: 'face-error',
        error: err instanceof Error ? err.message : String(err)
      })
    }
    return
  }

  if (msg.type === 'dispose') {
    faceLandmarker?.close()
    faceLandmarker = null
    lastFaceTimestampMs = 0
    return
  }

  if (msg.type === 'frame') {
    if (!faceLandmarker || busy) {
      msg.bitmap.close()
      return
    }
    busy = true
    try {
      lastFaceTimestampMs = nextMonotonicTimestamp(msg.timestampMs, lastFaceTimestampMs)
      const faceRes = faceLandmarker.detectForVideo(msg.bitmap, lastFaceTimestampMs)
      self.postMessage({
        type: 'face-landmarks',
        landmarks: faceRes.faceLandmarks?.[0] ?? null,
        blendshapes: faceRes.faceBlendshapes?.[0]?.categories ?? [],
        timestampMs: lastFaceTimestampMs
      })
    } catch (err) {
      if (activeDelegate === 'GPU' && savedWasmBaseUrl && savedFaceModelUrl) {
        try {
          faceLandmarker?.close()
          faceLandmarker = null
          lastFaceTimestampMs = 0
          activeDelegate = 'CPU'
          faceLandmarker = await createWithDelegate(
            savedWasmBaseUrl,
            savedFaceModelUrl,
            'CPU',
            'delegate=cpu-fallback'
          )
          return
        } catch {
          // Fall through to report error
        }
      }
      self.postMessage({
        type: 'face-error',
        error: err instanceof Error ? err.message : String(err)
      })
    } finally {
      msg.bitmap.close()
      busy = false
    }
  }
}
