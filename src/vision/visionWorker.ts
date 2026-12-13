import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'

interface InitMessage {
  type: 'init'
  wasmBaseUrl: string
  handModelUrl: string
}

interface FrameMessage {
  type: 'frame'
  bitmap: ImageBitmap
  timestampMs: number
}

interface DisposeMessage {
  type: 'dispose'
}

type WorkerInbound = InitMessage | FrameMessage | DisposeMessage
type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

let handLandmarker: HandLandmarker | null = null
let busy = false
let lastHandTimestampMs = 0

function nextMonotonicTimestamp(candidateMs: number, prevMs: number): number {
  const floored = Number.isFinite(candidateMs) ? Math.floor(candidateMs) : prevMs + 1
  return floored > prevMs ? floored : prevMs + 1
}

async function createHandWithFallback(
  vision: VisionFileset,
  handModelUrl: string
): Promise<HandLandmarker> {
  const base = {
    runningMode: 'VIDEO' as const,
    numHands: 1,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.55,
    minTrackingConfidence: 0.55
  }
  try {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: handModelUrl, delegate: 'GPU' },
      ...base
    })
  } catch {
    // Bust ES module import cache on retry so MediaPipe re-registers self.ModuleFactory
    const sep = vision.wasmLoaderPath.includes('?') ? '&' : '?'
    return HandLandmarker.createFromOptions(
      { ...vision, wasmLoaderPath: `${vision.wasmLoaderPath}${sep}delegate=cpu` },
      {
        baseOptions: { modelAssetPath: handModelUrl, delegate: 'CPU' },
        ...base
      }
    )
  }
}

async function initVision(wasmBaseUrl: string, handModelUrl: string): Promise<void> {
  lastHandTimestampMs = 0
  const visionFileset = await FilesetResolver.forVisionTasks(wasmBaseUrl, true)
  handLandmarker = await createHandWithFallback(visionFileset, handModelUrl)
  self.postMessage({ type: 'ready' })
}

self.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data

  if (msg.type === 'init') {
    try {
      await initVision(msg.wasmBaseUrl, msg.handModelUrl)
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err)
      })
    }
    return
  }

  if (msg.type === 'dispose') {
    handLandmarker?.close()
    handLandmarker = null
    lastHandTimestampMs = 0
    return
  }

  if (msg.type === 'frame') {
    if (!handLandmarker || busy) {
      msg.bitmap.close()
      return
    }
    busy = true
    try {
      lastHandTimestampMs = nextMonotonicTimestamp(msg.timestampMs, lastHandTimestampMs)
      const handRes = handLandmarker.detectForVideo(msg.bitmap, lastHandTimestampMs)
      self.postMessage({
        type: 'landmarks',
        landmarks: handRes.landmarks?.[0] ?? null,
        timestampMs: lastHandTimestampMs
      })
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err)
      })
    } finally {
      msg.bitmap.close()
      busy = false
    }
  }
}
