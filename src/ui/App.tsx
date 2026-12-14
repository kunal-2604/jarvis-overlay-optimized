import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProfileAction } from '@profiles/types'
import { ActionDispatcher, type RendererManagedAction } from '../core/actionDispatcher'
import type { AssistantEvent, ExecutionPlan, IntentPayload } from '../core/events'
import { createInitialModeState, transitionMode, type ModeEvent, type ModeState } from '../core/modeMachine'
import { loadUserProfile, saveUserProfile } from '../core/profileManager'
import type { ActiveAppContext, AssistAction, InputSource } from '../core/types'
import {
  extractEyeMetrics,
  EyeScrollProcessor,
  fitGazeCalibration,
  type FaceBlendshapeCategory,
  type GazeZone
} from '../vision/eyeProcessor'
import { HandGestureProcessor, type HandGesture, type NormalizedLandmark } from '../vision/handProcessor'
import { LocalWhisperSttProvider } from '../voice/sttProvider'
import { VoiceOrchestrator } from '../voice/voiceOrchestrator'
import {
  AssistantPanel,
  type PendingConfirmationState,
  type TranscriptFeedItem
} from './components/AssistantPanel'
import { ContextualDock } from './components/ContextualDock'
import { GeminiSetupModal } from './components/GeminiSetupModal'
import { OverlayHUD } from './components/OverlayHUD'
import { VirtualCursor } from './components/VirtualCursor'

interface CursorOverlayState {
  visible: boolean
  x: number
  y: number
  gesture: HandGesture
  isDragging: boolean
  dwellProgress: number
  holdProgress: number
}

const LANGUAGE_CYCLE: Array<'en' | 'hinglish' | 'hi'> = ['en', 'hinglish', 'hi']

const SENSITIVITY_LEVELS: Array<{ id: 'low' | 'med' | 'high'; label: string; value: number }> = [
  { id: 'low', label: 'Low', value: 1.0 },
  { id: 'med', label: 'Med', value: 1.65 },
  { id: 'high', label: 'High', value: 2.4 }
]

const EYE_SCROLL_SPEEDS: Array<{
  id: 'slow' | 'normal' | 'fast' | 'turbo'
  label: string
  value: number
}> = [
  { id: 'slow', label: 'Slow (4)', value: 4 },
  { id: 'normal', label: 'Normal (8)', value: 8 },
  { id: 'fast', label: 'Fast (12)', value: 12 },
  { id: 'turbo', label: 'Turbo (16)', value: 16 }
]

export const App: React.FC = () => {
  const [modeState, setModeState] = useState<ModeState>(createInitialModeState)
  const modeStateRef = useRef<ModeState>(modeState)
  modeStateRef.current = modeState

  const [activeApp, setActiveApp] = useState<ActiveAppContext | null>(null)
  const activeAppRef = useRef<ActiveAppContext | null>(activeApp)
  activeAppRef.current = activeApp

  const [profile, setProfile] = useState(() => loadUserProfile())
  const [micListening, setMicListening] = useState(false)
  const micListeningRef = useRef(false)
  micListeningRef.current = micListening
  const [handTrackingOn, setHandTrackingOn] = useState(false)
  const [commandArmed, setCommandArmed] = useState(false)
  const [language, setLanguage] = useState<'en' | 'hinglish' | 'hi'>('en')
  const languageRef = useRef<'en' | 'hinglish' | 'hi'>('en')
  languageRef.current = language
  const [dockVisible, setDockVisible] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [geminiConfigured, setGeminiConfigured] = useState(false)
  const [geminiMaskedKey, setGeminiMaskedKey] = useState<string | null>(null)
  const [geminiModalMode, setGeminiModalMode] = useState<'onboarding' | 'settings' | null>(null)
  const geminiModalOpenRef = useRef(false)
  geminiModalOpenRef.current = geminiModalMode !== null

  // Assistant Plan Preview, Confirmation & Feed state (Integration Step 4)
  const [planOpen, setPlanOpen] = useState(false)
  const [latestIntent, setLatestIntent] = useState<IntentPayload | null>(null)
  const [activePlan, setActivePlan] = useState<ExecutionPlan | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmationState | null>(null)
  const pendingConfirmRef = useRef<PendingConfirmationState | null>(null)
  pendingConfirmRef.current = pendingConfirm
  const [feed, setFeed] = useState<TranscriptFeedItem[]>([])

  const [caption, setCaptionState] = useState<string | null>('Starting up...')
  const [captionVisible, setCaptionVisible] = useState(true)
  const captionTimerRef = useRef<number | null>(null)
  const autoStartedRef = useRef(false)
  const pendingShutdownTimerRef = useRef<number | null>(null)
  const micStartingRef = useRef(false)

  const setCaption = useCallback((msg: string | null) => {
    setCaptionState(msg)
    if (captionTimerRef.current !== null) {
      window.clearTimeout(captionTimerRef.current)
      captionTimerRef.current = null
    }
    if (!msg) {
      setCaptionVisible(false)
      return
    }
    setCaptionVisible(true)
    captionTimerRef.current = window.setTimeout(() => {
      setCaptionVisible(false)
    }, 4500)
  }, [])
  const [cursorState, setCursorState] = useState<CursorOverlayState>({
    visible: false,
    x: 0,
    y: 0,
    gesture: 'NONE',
    isDragging: false,
    dwellProgress: 0,
    holdProgress: 0
  })

  const sttProvider = useMemo(() => new LocalWhisperSttProvider(), [])
  const handProcessor = useMemo(() => new HandGestureProcessor(profile), [])
  const eyeProcessor = useMemo(() => new EyeScrollProcessor(profile), [])

  const [gazeEdge, setGazeEdge] = useState<{ zone: GazeZone; progress: number }>({
    zone: 'NONE',
    progress: 0
  })
  const [calibrationPhase, setCalibrationPhase] = useState<'top' | 'center' | 'bottom' | null>(
    null
  )
  const [calLiveStatus, setCalLiveStatus] = useState<'waiting' | 'locked' | 'no-face'>('waiting')
  const calibrationPhaseRef = useRef<'top' | 'center' | 'bottom' | null>(null)
  calibrationPhaseRef.current = calibrationPhase
  const calibrationStepStartRef = useRef<number>(0)
  const calibrationTimerRef = useRef<number | null>(null)
  const calibrationSamplesRef = useRef<{
    top: { strict: number[]; fallback: number[] }
    center: { strict: number[]; fallback: number[] }
    bottom: { strict: number[]; fallback: number[] }
    totalFaceFrames: number
  }>({
    top: { strict: [], fallback: [] },
    center: { strict: [], fallback: [] },
    bottom: { strict: [], fallback: [] },
    totalFaceFrames: 0
  })
  const faceModelReadyRef = useRef(false)
  const faceErrorDetailRef = useRef<string | null>(null)
  const faceReadyWaitersRef = useRef<Array<(ok: boolean) => void>>([])

  const resolveFaceReadyWaiters = useCallback((ok: boolean) => {
    const waiters = faceReadyWaitersRef.current.splice(0)
    for (const resolve of waiters) resolve(ok)
  }, [])

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const faceWorkerRef = useRef<Worker | null>(null)
  const handInFlightAtRef = useRef<number>(0)
  const faceInFlightAtRef = useRef<number>(0)
  const handWantsHighFpsRef = useRef<boolean>(false)
  const idleHandTickRef = useRef<number>(0)
  const gazeZoneRef = useRef<GazeZone>('NONE')
  const ensureGlideLoopRef = useRef<(() => void) | null>(null)
  const handleFaceLandmarksRef = useRef<
    | ((
        landmarks: NormalizedLandmark[] | null,
        blendshapes: FaceBlendshapeCategory[] | undefined,
        timestampMs: number
      ) => void)
    | null
  >(null)
  const frameTimerRef = useRef<number | null>(null)
  const targetFrameIntervalMsRef = useRef<number>(160)
  const animFrameRef = useRef<number | null>(null)
  const lastMouseSentRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 })
  const suppressMouseMoveUntilRef = useRef<number>(0)
  const isMouseButtonDownRef = useRef(false)
  const feedIdRef = useRef(0)
  const profileRef = useRef(profile)
  profileRef.current = profile

  useEffect(() => {
    handProcessor.updateProfile(profile)
    eyeProcessor.updateProfile(profile)
    saveUserProfile(profile)
  }, [eyeProcessor, handProcessor, profile])

  const requestFaceInit = useCallback((): Promise<boolean> => {
    if (faceModelReadyRef.current && faceWorkerRef.current) return Promise.resolve(true)
    if (!workerRef.current) return Promise.resolve(false)

    if (!faceWorkerRef.current) {
      const faceWorker = new Worker(new URL('../vision/faceWorker.ts', import.meta.url), {
        type: 'module'
      })
      faceWorkerRef.current = faceWorker
      faceWorker.onmessage = (
        event: MessageEvent<{
          type: 'face-ready' | 'face-landmarks' | 'face-error'
          landmarks?: NormalizedLandmark[] | null
          blendshapes?: FaceBlendshapeCategory[]
          timestampMs?: number
          error?: string
        }>
      ) => {
        const msg = event.data
        if (msg.type === 'face-ready') {
          faceErrorDetailRef.current = null
          faceModelReadyRef.current = true
          resolveFaceReadyWaiters(true)
        } else if (msg.type === 'face-landmarks') {
          faceInFlightAtRef.current = 0
          handleFaceLandmarksRef.current?.(
            msg.landmarks ?? null,
            msg.blendshapes,
            msg.timestampMs ?? performance.now()
          )
        } else if (msg.type === 'face-error') {
          faceInFlightAtRef.current = 0
          console.warn('[Vision] FaceLandmarker error:', msg.error)
          faceErrorDetailRef.current = msg.error ?? 'Face tracking failed'
          if (!faceModelReadyRef.current && faceWorkerRef.current === faceWorker) {
            faceWorker.terminate()
            faceWorkerRef.current = null
          }
          faceModelReadyRef.current = false
          resolveFaceReadyWaiters(false)
          setCaption('Could not start eye scroll')
        }
      }
      faceWorker.onerror = (err) => {
        faceInFlightAtRef.current = 0
        console.warn('[Vision] Face worker crashed:', err.message)
        faceErrorDetailRef.current = err.message || 'Face worker error'
        if (faceWorkerRef.current === faceWorker) {
          faceWorker.terminate()
          faceWorkerRef.current = null
        }
        faceModelReadyRef.current = false
        resolveFaceReadyWaiters(false)
      }

      const wasmBaseUrl = new URL('./models/wasm', window.location.href).href
      const faceModelUrl = new URL('./models/face_landmarker.task', window.location.href).href
      faceWorker.postMessage({ type: 'init', wasmBaseUrl, faceModelUrl })
    }

    return new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => {
        resolve(faceModelReadyRef.current)
      }, 15000)
      faceReadyWaitersRef.current.push((ok) => {
        window.clearTimeout(timer)
        resolve(ok)
      })
    })
  }, [resolveFaceReadyWaiters, setCaption])

  const applyModeEvent = useCallback(
    (event: ModeEvent) => {
      const prev = modeStateRef.current
      const next = transitionMode(prev, event)
      modeStateRef.current = next
      setModeState(next)

      sttProvider.syncMode(next.mode)
      if (next.mode !== prev.mode) {
        handProcessor.notifyModeChange(next.mode)
        if (next.mode === 'POINTER') {
          ensureGlideLoopRef.current?.()
          void window.assistAPI.getCursorPosition().then((pos) => {
            handProcessor.seedCursor(pos.x, pos.y)
            lastMouseSentRef.current = { x: pos.x, y: pos.y }
          })
        } else if (animFrameRef.current !== null) {
          window.cancelAnimationFrame(animFrameRef.current)
          animFrameRef.current = null
        }
      }
      if (next.eyeScrollActive !== prev.eyeScrollActive) {
        eyeProcessor.reset()
        gazeZoneRef.current = 'NONE'
        if (!next.eyeScrollActive) {
          setGazeEdge({ zone: 'NONE', progress: 0 })
        } else {
          void requestFaceInit()
        }
      }
      targetFrameIntervalMsRef.current =
        next.mode === 'POINTER' ? 33 : next.eyeScrollActive ? 195 : 220
    },
    [eyeProcessor, handProcessor, requestFaceInit, sttProvider]
  )

  const rendererActionHandlerRef = useRef<
    ((action: RendererManagedAction, source: InputSource) => void) | null
  >(null)

  const dispatcher = useMemo(
    () =>
      new ActionDispatcher({
        getState: () => modeStateRef.current,
        getActiveProfileId: () => activeAppRef.current?.profileId ?? 'generic',
        onModeAction: (action, source) => {
          rendererActionHandlerRef.current?.(action, source)
        },
        executeInOS: (action, profileId) => {
          if (
            action.type === 'MOUSE_CLICK' ||
            action.type === 'MOUSE_DOWN' ||
            action.type === 'MOUSE_UP'
          ) {
            suppressMouseMoveUntilRef.current = performance.now() + 180
            if (action.type === 'MOUSE_DOWN') isMouseButtonDownRef.current = true
            if (action.type === 'MOUSE_UP') isMouseButtonDownRef.current = false
          }
          return window.assistAPI.executeAction(action, profileId)
        }
      }),
    [applyModeEvent]
  )

  const handleResolveConfirmation = useCallback(async (planId: string, approved: boolean) => {
    setPendingConfirm(null)
    const res = await window.assistAPI.resolveConfirmation(planId, approved)
    if (res) {
      setCaption(res.summary)
    }
  }, [])

  const voiceOrchestrator = useMemo(
    () =>
      new VoiceOrchestrator({
        getState: () => modeStateRef.current,
        getActiveProfileId: () => activeAppRef.current?.profileId ?? 'generic',
        getWakeWord: () => profile.wakeWord,
        dispatcher,
        queryGemini: (req) => window.assistAPI.queryGemini(req),
        processInstruction: (text) => window.assistAPI.processInstruction(text),
        getPendingConfirmation: () =>
          pendingConfirmRef.current ? { planId: pendingConfirmRef.current.planId } : null,
        resolveConfirmation: (planId, approved) => handleResolveConfirmation(planId, approved),
        onCaption: (msg) => setCaption(msg),
        onCommandArmedChange: (armed) => setCommandArmed(armed)
      }),
    [dispatcher, handleResolveConfirmation, profile.wakeWord]
  )

  const releaseMouseIfDown = useCallback(() => {
    if (isMouseButtonDownRef.current) {
      isMouseButtonDownRef.current = false
      const profileId = activeAppRef.current?.profileId ?? 'generic'
      void window.assistAPI.executeAction({ type: 'MOUSE_UP', button: 'left' }, profileId)
    }
  }, [])

  const stopHandTracking = useCallback(() => {
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = null
    }
    if (frameTimerRef.current !== null) {
      window.clearTimeout(frameTimerRef.current)
      frameTimerRef.current = null
    }
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'dispose' })
      workerRef.current.terminate()
      workerRef.current = null
    }
    if (faceWorkerRef.current) {
      faceWorkerRef.current.postMessage({ type: 'dispose' })
      faceWorkerRef.current.terminate()
      faceWorkerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
      videoRef.current = null
    }
    const resetEvents = handProcessor.reset()
    for (const ev of resetEvents) {
      if (ev.type === 'MOUSE_UP') releaseMouseIfDown()
    }
    releaseMouseIfDown()
    eyeProcessor.reset()
    handInFlightAtRef.current = 0
    faceInFlightAtRef.current = 0
    handWantsHighFpsRef.current = false
    gazeZoneRef.current = 'NONE'
    faceModelReadyRef.current = false
    faceErrorDetailRef.current = null
    resolveFaceReadyWaiters(false)
    setGazeEdge({ zone: 'NONE', progress: 0 })
    setHandTrackingOn(false)
    setCursorState((prev) => ({ ...prev, visible: false, isDragging: false }))
  }, [eyeProcessor, handProcessor, releaseMouseIfDown])

  useEffect(() => {
    void window.assistAPI.getActiveApp().then(setActiveApp)
    void window.assistAPI.getContextSnapshot().then((snap) => {
      setLanguage(snap.preferences.preferredLanguage)
    })
    void window.assistAPI.getGeminiKeyStatus().then((status) => {
      setGeminiConfigured(status.configured)
      setGeminiMaskedKey(status.maskedKey)
      if (!status.configured && !status.onboardingCompleted) {
        setGeminiModalMode('onboarding')
      }
    })

    const unsubStop = window.assistAPI.onEmergencyStop((reason) => {
      releaseMouseIfDown()
      applyModeEvent({ type: 'EMERGENCY_STOP', source: 'hotkey', reason })
      voiceOrchestrator.resetDictationContext()
      setCursorState((prev) => ({ ...prev, visible: false, isDragging: false }))
      setCaption('Paused everything')
    })

    const unsubApp = window.assistAPI.onActiveAppChanged((ctx) => {
      setActiveApp(ctx)
      voiceOrchestrator.resetDictationContext()
    })

    const unsubMode = window.assistAPI.onModeSync((nextMode) => {
      applyModeEvent({ type: 'SET_MODE', mode: nextMode, source: 'hotkey' })
    })

    const unsubEvents = window.assistAPI.onAssistantEvent((evt: AssistantEvent) => {
      if (evt.event === 'transcript.partial' || evt.event === 'transcript.final') {
        setFeed((prev) => {
          const id = ++feedIdRef.current
          const nextItem: TranscriptFeedItem = {
            id,
            text: evt.data.text,
            isFinal: evt.data.is_final,
            language: evt.data.language,
            kind: 'user'
          }
          // Replace trailing partial user entry if updating live
          if (!evt.data.is_final && prev.length > 0 && !prev[prev.length - 1].isFinal) {
            return [...prev.slice(0, -1), nextItem]
          }
          return [...prev.slice(-14), nextItem]
        })
      } else if (evt.event === 'intent.detected') {
        setLatestIntent(evt.data)
      } else if (evt.event === 'plan.created') {
        setActivePlan(evt.data)
        setPlanOpen(true)
      } else if (evt.event === 'action.requires_confirmation') {
        setPendingConfirm(evt.data)
        setPlanOpen(true)
      } else if (
        evt.event === 'action.started' ||
        evt.event === 'action.completed' ||
        evt.event === 'action.failed'
      ) {
        setActivePlan((prev) => {
          if (!prev || prev.planId !== evt.data.planId) return prev
          const updatedSteps = prev.steps.map((s) => {
            if (s.actionId !== evt.data.actionId) return s
            if (evt.event === 'action.started') return { ...s, status: 'running' as const }
            if (evt.event === 'action.completed') {
              return { ...s, status: 'completed' as const, detail: evt.data.detail }
            }
            return { ...s, status: 'failed' as const, detail: evt.data.error }
          })
          return { ...prev, steps: updatedSteps }
        })
      } else if (evt.event === 'assistant.response') {
        if (evt.data.status === 'cancelled' || evt.data.status === 'completed') {
          setPendingConfirm(null)
        }
        setFeed((prev) => [
          ...prev.slice(-14),
          {
            id: ++feedIdRef.current,
            text: evt.data.message,
            isFinal: true,
            language: evt.data.language,
            kind: 'assistant'
          }
        ])
      }
    })

    return () => {
      unsubStop()
      unsubApp()
      unsubMode()
      unsubEvents()
      if (captionTimerRef.current !== null) {
        window.clearTimeout(captionTimerRef.current)
      }
      if (calibrationTimerRef.current !== null) {
        window.clearTimeout(calibrationTimerRef.current)
      }
      if (pendingShutdownTimerRef.current !== null) {
        window.clearTimeout(pendingShutdownTimerRef.current)
      }
      pendingShutdownTimerRef.current = window.setTimeout(() => {
        pendingShutdownTimerRef.current = null
        autoStartedRef.current = false
        micStartingRef.current = false
        micListeningRef.current = false
        void sttProvider.stop()
        stopHandTracking()
      }, 80)
    }
  }, [applyModeEvent, releaseMouseIfDown, setCaption, stopHandTracking, sttProvider, voiceOrchestrator])

  const handleFaceLandmarks = useCallback(
    (
      landmarks: NormalizedLandmark[] | null,
      blendshapes: FaceBlendshapeCategory[] | undefined,
      timestampMs: number
    ) => {
      const calPhase = calibrationPhaseRef.current
      if (calPhase) {
        if (!landmarks) {
          setCalLiveStatus('no-face')
          return
        }
        calibrationSamplesRef.current.totalFaceFrames += 1
        const elapsed = performance.now() - calibrationStepStartRef.current
        const metrics = extractEyeMetrics(landmarks, blendshapes)
        if (metrics) {
          setCalLiveStatus('locked')
          if (elapsed >= 200) {
            const val = eyeProcessor.computeRawFeature(metrics)
            const bucket = calibrationSamplesRef.current[calPhase]
            if (metrics.blinkScore < 0.72) {
              bucket.strict.push(val)
            } else if (metrics.blinkScore < 0.92) {
              bucket.fallback.push(val)
            }
          }
        } else {
          setCalLiveStatus('no-face')
        }
        return
      }

      const out = eyeProcessor.processFrame(
        landmarks,
        blendshapes,
        timestampMs,
        modeStateRef.current.mode,
        modeStateRef.current.eyeScrollActive
      )

      gazeZoneRef.current = out.zone
      if (calibrationPhaseRef.current === null && modeStateRef.current.mode !== 'POINTER') {
        targetFrameIntervalMsRef.current = modeStateRef.current.eyeScrollActive
          ? out.zone === 'TOP' || out.zone === 'BOTTOM'
            ? 110
            : 195
          : 220
      }

      setGazeEdge((prev) =>
        prev.zone === out.zone && Math.abs(prev.progress - out.dwellProgress) < 0.02
          ? prev
          : { zone: out.zone, progress: out.dwellProgress }
      )

      if (out.scrollEvent) {
        void dispatcher.dispatch(
          {
            type: 'SCROLL',
            direction: out.scrollEvent.direction,
            amount: out.scrollEvent.amount
          },
          'gaze'
        )
      }
    },
    [dispatcher, eyeProcessor]
  )
  handleFaceLandmarksRef.current = handleFaceLandmarks

  const handleHandLandmarks = useCallback(
    (landmarks: NormalizedLandmark[] | null, timestampMs: number) => {
      const activeMode = modeStateRef.current.mode
      const out = handProcessor.processFrame(
        landmarks,
        timestampMs,
        window.screen.width || window.innerWidth,
        window.screen.height || window.innerHeight,
        activeMode
      )

      handWantsHighFpsRef.current = out.wantsHighFps
      targetFrameIntervalMsRef.current =
        out.wantsHighFps || activeMode === 'POINTER'
          ? 33
          : calibrationPhaseRef.current !== null
            ? 95
            : modeStateRef.current.eyeScrollActive
              ? gazeZoneRef.current === 'TOP' || gazeZoneRef.current === 'BOTTOM'
                ? 110
                : 195
              : 220

      const profileId = activeAppRef.current?.profileId ?? 'generic'

      for (const ev of out.events) {
        if (ev.type === 'POINTER_IDLE_EXIT') {
          releaseMouseIfDown()
          applyModeEvent({ type: 'POINTER_IDLE_EXIT' })
          setCaption('Cursor off')
          return
        }
        if (ev.type === 'OPEN_PALM_HOLD') {
          releaseMouseIfDown()
          applyModeEvent({ type: 'OPEN_PALM_HOLD' })
          setCaption('Paused everything')
          return
        }
        if (ev.type === 'FIST_HOLD') {
          releaseMouseIfDown()
          applyModeEvent({ type: 'FIST_HOLD' })
          setCaption(modeStateRef.current.mode === 'DICTATION' ? 'Typing mode on' : 'Listening')
          return
        }
        if (ev.type === 'POINT_ACTIVE') {
          if (modeStateRef.current.mode !== 'POINTER') {
            applyModeEvent({ type: 'POINT_GESTURE_DETECTED' })
            setCaption('Cursor mode on')
          }
          // In Trackpad mode, 60Hz animation loop moves the OS cursor smoothly; Direct mode moves here
          if (
            profileRef.current.handControlStyle !== 'trackpad' &&
            performance.now() >= suppressMouseMoveUntilRef.current
          ) {
            const moved = Math.hypot(
              ev.x - lastMouseSentRef.current.x,
              ev.y - lastMouseSentRef.current.y
            )
            if (moved >= 1) {
              lastMouseSentRef.current = { x: ev.x, y: ev.y }
              window.assistAPI.moveMouseFast(ev.x, ev.y)
            }
          }
        }
        if (ev.type === 'MOUSE_DOWN') {
          isMouseButtonDownRef.current = true
          void dispatcher.dispatch({ type: 'MOUSE_DOWN', button: ev.button }, 'hand')
          setCaption('Holding click')
        }
        if (ev.type === 'MOUSE_UP') {
          isMouseButtonDownRef.current = false
          void dispatcher.dispatch({ type: 'MOUSE_UP', button: ev.button }, 'hand')
          setCaption('Click released')
        }
        if (ev.type === 'CLICK') {
          void dispatcher.dispatch({ type: 'MOUSE_CLICK', button: ev.button }, 'hand')
          setCaption('Clicked')
        }
        if (ev.type === 'DWELL_CLICK') {
          void dispatcher.dispatch({ type: 'MOUSE_CLICK', button: 'left' }, 'hand')
          setCaption('Clicked')
        }
      }

      setCursorState({
        visible: Boolean(
          profileRef.current.dwellEnabled &&
            out.cursor &&
            (modeStateRef.current.mode === 'POINTER' || out.gesture !== 'NONE')
        ),
        x: out.cursor?.x ?? 0,
        y: out.cursor?.y ?? 0,
        gesture: out.gesture,
        isDragging: out.isDragging,
        dwellProgress: out.dwellProgress,
        holdProgress: out.holdGestureProgress
      })
    },
    [applyModeEvent, dispatcher, handProcessor, releaseMouseIfDown]
  )

  const startHandInternal = useCallback(async () => {
    if (workerRef.current) return
    setCaption('Starting camera...')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, frameRate: { ideal: 30 } },
        audio: false
      })
      streamRef.current = stream

      const video = document.createElement('video')
      video.srcObject = stream
      video.muted = true
      video.playsInline = true
      await video.play()
      videoRef.current = video

      const worker = new Worker(new URL('../vision/visionWorker.ts', import.meta.url), {
        type: 'module'
      })
      workerRef.current = worker

      worker.onmessage = (
        event: MessageEvent<{
          type: 'ready' | 'landmarks' | 'error'
          landmarks?: NormalizedLandmark[] | null
          timestampMs?: number
          error?: string
        }>
      ) => {
        const msg = event.data
        if (msg.type === 'ready') {
          void window.assistAPI.getCursorPosition().then((pos) => {
            handProcessor.seedCursor(pos.x, pos.y)
            lastMouseSentRef.current = { x: pos.x, y: pos.y }
          })
          setHandTrackingOn(true)
          targetFrameIntervalMsRef.current =
            modeStateRef.current.mode === 'POINTER'
              ? 33
              : calibrationPhaseRef.current !== null
                ? 95
                : modeStateRef.current.eyeScrollActive
                  ? 195
                  : 220
          setCaption('Ready · Point finger to move cursor')

          if (modeStateRef.current.eyeScrollActive || calibrationPhaseRef.current !== null) {
            requestFaceInit()
          }

          // 60Hz glide loop runs ONLY while POINTER mode is active to avoid idle CPU/GPU wakeups
          const tickGlide = (nowMs: number) => {
            if (!workerRef.current || modeStateRef.current.mode !== 'POINTER') {
              animFrameRef.current = null
              return
            }
            if (
              profileRef.current.handControlStyle === 'trackpad' &&
              nowMs >= suppressMouseMoveUntilRef.current
            ) {
              const nextPos = handProcessor.stepSmoothCursor(nowMs)
              if (nextPos) {
                const moved = Math.hypot(
                  nextPos.x - lastMouseSentRef.current.x,
                  nextPos.y - lastMouseSentRef.current.y
                )
                if (moved >= 1) {
                  lastMouseSentRef.current = nextPos
                  window.assistAPI.moveMouseFast(nextPos.x, nextPos.y)
                }
              }
            }
            animFrameRef.current = window.requestAnimationFrame(tickGlide)
          }
          ensureGlideLoopRef.current = () => {
            if (animFrameRef.current === null && workerRef.current && modeStateRef.current.mode === 'POINTER') {
              animFrameRef.current = window.requestAnimationFrame(tickGlide)
            }
          }
          if (modeStateRef.current.mode === 'POINTER') {
            ensureGlideLoopRef.current()
          }

          // Lightweight adaptive capture: pauses inactive trackers & downscales frames
          const pumpFrame = () => {
            if (!workerRef.current) return
            const v = videoRef.current
            if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
              const now = performance.now()
              const calActive = calibrationPhaseRef.current !== null
              const pointerActive = modeStateRef.current.mode === 'POINTER'
              const eyeScrollRunning = modeStateRef.current.eyeScrollActive && !pointerActive
              const scrollingZone =
                eyeScrollRunning &&
                (gazeZoneRef.current === 'TOP' || gazeZoneRef.current === 'BOTTOM')

              const wantFace =
                (eyeScrollRunning || calActive) &&
                Boolean(faceWorkerRef.current) &&
                faceModelReadyRef.current

              // Pause hand detection during calibration and active eye scrolling; throttle background wake checks when reading
              let trackHand = !calActive && !scrollingZone
              if (trackHand && eyeScrollRunning && !handWantsHighFpsRef.current) {
                idleHandTickRef.current += 1
                trackHand = idleHandTickRef.current % 2 === 0
              }

              const handBusy =
                handInFlightAtRef.current > 0 && now - handInFlightAtRef.current < 1500
              const faceBusy =
                faceInFlightAtRef.current > 0 && now - faceInFlightAtRef.current < 1500

              if (trackHand && !handBusy) {
                const handResizeOpts =
                  pointerActive || handWantsHighFpsRef.current
                    ? undefined
                    : { resizeWidth: 480, resizeHeight: 360, resizeQuality: 'low' as const }
                handInFlightAtRef.current = now
                const bmpPromise = handResizeOpts
                  ? createImageBitmap(v, handResizeOpts)
                  : createImageBitmap(v)
                void bmpPromise
                  .then((bitmap) => {
                    if (!workerRef.current) {
                      handInFlightAtRef.current = 0
                      bitmap.close()
                      return
                    }
                    workerRef.current.postMessage(
                      {
                        type: 'frame',
                        bitmap,
                        timestampMs: performance.now()
                      },
                      [bitmap]
                    )
                  })
                  .catch(() => {
                    handInFlightAtRef.current = 0
                  })
              }

              if (wantFace && faceWorkerRef.current && !faceBusy) {
                faceInFlightAtRef.current = now
                void createImageBitmap(v, {
                  resizeWidth: 320,
                  resizeHeight: 240,
                  resizeQuality: 'low'
                })
                  .then((bitmap) => {
                    if (!faceWorkerRef.current) {
                      faceInFlightAtRef.current = 0
                      bitmap.close()
                      return
                    }
                    faceWorkerRef.current.postMessage(
                      {
                        type: 'frame',
                        bitmap,
                        timestampMs: performance.now()
                      },
                      [bitmap]
                    )
                  })
                  .catch(() => {
                    faceInFlightAtRef.current = 0
                  })
              }
            }
            frameTimerRef.current = window.setTimeout(pumpFrame, targetFrameIntervalMsRef.current)
          }
          frameTimerRef.current = window.setTimeout(pumpFrame, targetFrameIntervalMsRef.current)
        } else if (msg.type === 'landmarks') {
          handInFlightAtRef.current = 0
          handleHandLandmarks(msg.landmarks ?? null, msg.timestampMs ?? performance.now())
        } else if (msg.type === 'error') {
          handInFlightAtRef.current = 0
          setCaption('Camera tracking error')
        }
      }

      const wasmBaseUrl = new URL('./models/wasm', window.location.href).href
      const handModelUrl = new URL('./models/hand_landmarker.task', window.location.href).href
      worker.postMessage({ type: 'init', wasmBaseUrl, handModelUrl })
    } catch {
      stopHandTracking()
      setCaption('Camera unavailable')
    }
  }, [handleHandLandmarks, requestFaceInit, stopHandTracking])

  const setCameraEnabled = useCallback(
    async (enabled?: boolean) => {
      const shouldEnable = enabled !== undefined ? enabled : !workerRef.current
      if (!shouldEnable) {
        stopHandTracking()
        setCaption('Camera off')
        return
      }
      await startHandInternal()
    },
    [setCaption, startHandInternal, stopHandTracking]
  )

  const handleToggleHand = useCallback(() => {
    void setCameraEnabled()
  }, [setCameraEnabled])

  const setDwellEnabledState = useCallback(
    (enabled?: boolean) => {
      setProfile((prev) => {
        const nextEnabled = enabled !== undefined ? enabled : !prev.dwellEnabled
        setCaption(`Dwell click ${nextEnabled ? 'on' : 'off'}`)
        return { ...prev, dwellEnabled: nextEnabled }
      })
    },
    [setCaption]
  )

  const handleToggleDwell = useCallback(() => {
    setDwellEnabledState()
  }, [setDwellEnabledState])

  const setCursorSensitivityState = useCallback(
    (level?: 'low' | 'med' | 'high') => {
      setProfile((prev) => {
        const nextItem = level
          ? (SENSITIVITY_LEVELS.find((l) => l.id === level) ?? SENSITIVITY_LEVELS[1])
          : (() => {
              const curIdx = SENSITIVITY_LEVELS.findIndex(
                (l) => Math.abs(l.value - prev.handSensitivity) < 0.2
              )
              return SENSITIVITY_LEVELS[(curIdx + 1) % SENSITIVITY_LEVELS.length]
            })()
        setCaption(`Cursor speed: ${nextItem.label}`)
        return { ...prev, handSensitivity: nextItem.value }
      })
    },
    [setCaption]
  )

  const handleCycleHandSensitivity = useCallback(() => {
    setCursorSensitivityState()
  }, [setCursorSensitivityState])

  const setCursorStyleState = useCallback(
    (style?: 'trackpad' | 'direct') => {
      setProfile((prev) => {
        const nextStyle =
          style ?? (prev.handControlStyle === 'trackpad' ? 'direct' : 'trackpad')
        void window.assistAPI.getCursorPosition().then((pos) => {
          handProcessor.seedCursor(pos.x, pos.y)
        })
        setCaption(nextStyle === 'trackpad' ? 'Pointer: Trackpad' : 'Pointer: Direct')
        return { ...prev, handControlStyle: nextStyle }
      })
    },
    [handProcessor, setCaption]
  )

  const handleToggleHandStyle = useCallback(() => {
    setCursorStyleState()
  }, [setCursorStyleState])

  const handSensitivityLabel =
    profile.handSensitivity < 1.3 ? 'Low' : profile.handSensitivity > 2.0 ? 'High' : 'Med'

  const setEyeScrollSpeedState = useCallback(
    (level?: 'slow' | 'normal' | 'fast' | 'turbo' | 'up' | 'down') => {
      setProfile((prev) => {
        const closestIdx = EYE_SCROLL_SPEEDS.reduce(
          (best, item, idx) =>
            Math.abs(item.value - prev.eyeScrollSpeed) <
            Math.abs(EYE_SCROLL_SPEEDS[best].value - prev.eyeScrollSpeed)
              ? idx
              : best,
          1
        )
        let nextItem = EYE_SCROLL_SPEEDS[(closestIdx + 1) % EYE_SCROLL_SPEEDS.length]
        if (level === 'up') {
          nextItem = EYE_SCROLL_SPEEDS[Math.min(EYE_SCROLL_SPEEDS.length - 1, closestIdx + 1)]
        } else if (level === 'down') {
          nextItem = EYE_SCROLL_SPEEDS[Math.max(0, closestIdx - 1)]
        } else if (level) {
          nextItem = EYE_SCROLL_SPEEDS.find((l) => l.id === level) ?? EYE_SCROLL_SPEEDS[1]
        }
        setCaption(`Eye scroll speed: ${nextItem.label}`)
        return { ...prev, eyeScrollSpeed: nextItem.value }
      })
    },
    [setCaption]
  )

  const handleCycleEyeScrollSpeed = useCallback(() => {
    setEyeScrollSpeedState()
  }, [setEyeScrollSpeedState])

  const eyeScrollSpeedLabel =
    profile.eyeScrollSpeed <= 5
      ? 'Slow'
      : profile.eyeScrollSpeed <= 9
        ? 'Normal'
        : profile.eyeScrollSpeed <= 13
          ? 'Fast'
          : 'Turbo'

  const setLanguageState = useCallback(
    (targetLang?: 'en' | 'hinglish' | 'hi') => {
      const nextLang =
        targetLang ??
        (() => {
          const idx = LANGUAGE_CYCLE.indexOf(languageRef.current)
          return LANGUAGE_CYCLE[(idx + 1) % LANGUAGE_CYCLE.length]
        })()
      languageRef.current = nextLang
      setLanguage(nextLang)
      void window.assistAPI.updatePreferences({ preferredLanguage: nextLang }).then(() => {
        const label = nextLang === 'en' ? 'English' : nextLang === 'hinglish' ? 'Hinglish' : 'Hindi'
        setCaption(`Language: ${label}`)
      })
    },
    [setCaption]
  )

  const handleCycleLanguage = useCallback(() => {
    setLanguageState()
  }, [setLanguageState])

  const handleUndoLastTool = useCallback(() => {
    void window.assistAPI.undoLastTool().then((res) => {
      setCaption(res.message)
    })
  }, [])

  const handleInteractiveEnter = useCallback(() => {
    window.assistAPI.setIgnoreMouseEvents(false)
  }, [])

  const handleInteractiveLeave = useCallback(() => {
    if (geminiModalOpenRef.current) return
    window.assistAPI.setIgnoreMouseEvents(true)
  }, [])

  useEffect(() => {
    if (geminiModalMode !== null) {
      window.assistAPI.setWindowFocusable(true)
      return () => {
        window.assistAPI.setWindowFocusable(false)
        window.assistAPI.setIgnoreMouseEvents(true)
      }
    }
    window.assistAPI.setWindowFocusable(false)
    window.assistAPI.setIgnoreMouseEvents(true)
    return undefined
  }, [geminiModalMode])

  const handleSaveGeminiKey = useCallback(
    async (apiKey: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await window.assistAPI.setGeminiKey(apiKey)
      setGeminiConfigured(res.configured)
      setGeminiMaskedKey(res.maskedKey)
      if (res.ok) {
        setGeminiModalMode(null)
        setCaption(res.configured ? 'Key saved' : 'Key removed')
      }
      return { ok: res.ok, error: res.error }
    },
    [setCaption]
  )

  const handleSkipGeminiSetup = useCallback(async () => {
    await window.assistAPI.skipGeminiSetup()
    setGeminiModalMode(null)
    setCaption('Skipped · Add key in Settings')
  }, [setCaption])

  const handleEmergencyStop = useCallback(() => {
    void window.assistAPI.triggerEmergencyStop('hud-button')
  }, [])

  const handleToggleMode = useCallback(() => {
    const cur = modeStateRef.current.mode
    const next = cur === 'PAUSED' ? 'DICTATION' : cur === 'DICTATION' ? 'POINTER' : 'PAUSED'
    applyModeEvent({ type: 'SET_MODE', mode: next, source: 'hud' })
    setCaption(next === 'DICTATION' ? 'Typing mode on' : next === 'POINTER' ? 'Cursor mode on' : 'Listening')
  }, [applyModeEvent])

  const cancelEyeCalibration = useCallback(() => {
    if (calibrationTimerRef.current !== null) {
      window.clearTimeout(calibrationTimerRef.current)
      calibrationTimerRef.current = null
    }
    setCalibrationPhase(null)
    calibrationPhaseRef.current = null
    setCalLiveStatus('waiting')
    targetFrameIntervalMsRef.current =
      modeStateRef.current.mode === 'POINTER' ? 33 : modeStateRef.current.eyeScrollActive ? 195 : 220
    setCaption('Setup cancelled')
  }, [setCaption])

  const startEyeCalibration = useCallback(async () => {
    if (calibrationPhaseRef.current) return
    setSettingsOpen(false)
    faceErrorDetailRef.current = null
    setCaption('Starting eye scroll...')
    if (!workerRef.current) {
      await startHandInternal()
      if (!workerRef.current) {
        setCaption('Turn on camera access')
        return
      }
    }
    const faceReady = await requestFaceInit()
    if (!faceReady) {
      setCaption('Could not start eye scroll')
      return
    }
    targetFrameIntervalMsRef.current = 95

    calibrationSamplesRef.current = {
      top: { strict: [], fallback: [] },
      center: { strict: [], fallback: [] },
      bottom: { strict: [], fallback: [] },
      totalFaceFrames: 0
    }

    const pickStepSamples = (bucket: { strict: number[]; fallback: number[] }): number[] =>
      bucket.strict.length >= 2
        ? bucket.strict
        : bucket.strict.length > 0
          ? [...bucket.strict, ...bucket.fallback]
          : bucket.fallback

    const restoreFrameInterval = () => {
      targetFrameIntervalMsRef.current =
        modeStateRef.current.mode === 'POINTER'
          ? 33
          : modeStateRef.current.eyeScrollActive
            ? 195
            : 220
    }

    const runStep = (phase: 'top' | 'center' | 'bottom') => {
      setCalibrationPhase(phase)
      calibrationPhaseRef.current = phase
      setCalLiveStatus('waiting')
      calibrationStepStartRef.current = performance.now()

      const pollStep = () => {
        if (calibrationPhaseRef.current !== phase) return
        const elapsed = performance.now() - calibrationStepStartRef.current
        const bucket = calibrationSamplesRef.current[phase]
        const usable = pickStepSamples(bucket).length

        if (elapsed < 1650 || (usable < 4 && elapsed < 3400)) {
          calibrationTimerRef.current = window.setTimeout(pollStep, 150)
          return
        }

        if (phase === 'top') {
          runStep('center')
        } else if (phase === 'center') {
          runStep('bottom')
        } else {
          setCalibrationPhase(null)
          calibrationPhaseRef.current = null
          calibrationTimerRef.current = null
          setCalLiveStatus('waiting')

          const raw = calibrationSamplesRef.current
          const topSamples = pickStepSamples(raw.top)
          const centerSamples = pickStepSamples(raw.center)
          const bottomSamples = pickStepSamples(raw.bottom)

          if (
            topSamples.length === 0 ||
            centerSamples.length === 0 ||
            bottomSamples.length === 0
          ) {
            restoreFrameInterval()
            const missingSteps: string[] = []
            if (topSamples.length === 0) missingSteps.push('Top')
            if (centerSamples.length === 0) missingSteps.push('Center')
            if (bottomSamples.length === 0) missingSteps.push('Bottom')

            if (raw.totalFaceFrames === 0) {
              setCaption(
                faceErrorDetailRef.current
                  ? 'Check camera & lighting'
                  : 'Face not found · Look at camera'
              )
            } else {
              setCaption(`Missed ${missingSteps.join(' & ')} · Try again`)
            }
            return
          }

          const cal = fitGazeCalibration({
            topSamples,
            centerSamples,
            bottomSamples
          })
          setProfile((prev) => ({ ...prev, gazeCalibration: cal }))
          applyModeEvent({ type: 'TOGGLE_EYE_SCROLL', enabled: true, source: 'hud' })
          setCaption('Eye scroll ready · Look top or bottom')
        }
      }

      calibrationTimerRef.current = window.setTimeout(pollStep, 1650)
    }

    runStep('top')
  }, [applyModeEvent, requestFaceInit, setCaption, startHandInternal])

  const handleToggleEyeScroll = useCallback(() => {
    const nextDesired = !modeStateRef.current.eyeScrollDesired
    if (nextDesired && !workerRef.current) {
      void startHandInternal()
    }
    applyModeEvent({ type: 'TOGGLE_EYE_SCROLL', enabled: nextDesired, source: 'hud' })
    setCaption(nextDesired ? 'Eye scroll on · Look top or bottom' : 'Eye scroll off')
  }, [applyModeEvent, setCaption, startHandInternal])

  const startMicInternal = useCallback(async () => {
    if (micListeningRef.current || micStartingRef.current) return
    micStartingRef.current = true
    setCaption('Starting mic...')
    try {
      await sttProvider.start({
        onTranscript: (payload) => {
          if (!payload.isFinal) {
            setCaption(`Hearing: "${payload.text}"`)
            return
          }
          void voiceOrchestrator
            .handleFinalTranscript(payload.text, {
              confidence: payload.confidence
            })
            .then((outcome) => {
              if (outcome.tier === 'ignored') {
                setCaption(`Heard: "${payload.text}"`)
              }
            })
        },
        onStatus: (status) => {
          if (status === 'loading_model') {
            micStartingRef.current = false
            micListeningRef.current = true
            setMicListening(true)
            setCaption('Loading voice...')
          } else if (status === 'listening') {
            micStartingRef.current = false
            micListeningRef.current = true
            setMicListening(true)
            sttProvider.syncMode(modeStateRef.current.mode)
            setCaption('You can speak now')
          } else if (status === 'hearing') {
            setCaption('Listening...')
          } else if (status === 'stopped') {
            micStartingRef.current = false
            micListeningRef.current = false
            setMicListening(false)
          }
        },
        onError: () => {
          micStartingRef.current = false
          micListeningRef.current = false
          setMicListening(false)
          setCaption('Mic could not start')
        }
      })
    } finally {
      micStartingRef.current = false
    }
  }, [setCaption, sttProvider, voiceOrchestrator])

  const handleToggleMic = useCallback(async () => {
    if (micListeningRef.current || micStartingRef.current) {
      micStartingRef.current = false
      await sttProvider.stop()
      micListeningRef.current = false
      setMicListening(false)
      setCaption('Mic muted')
      return
    }
    await startMicInternal()
  }, [setCaption, startMicInternal, sttProvider])

  const handleRunDockAction = useCallback(
    (item: ProfileAction) => {
      const action: AssistAction = item.action ?? {
        type: 'RUN_PROFILE_ACTION',
        actionId: item.id
      }
      const source: InputSource = 'hud'
      void dispatcher.dispatch(action, source).then((res) => {
        setCaption(res.executed ? item.label : `Could not run ${item.label}`)
      })
    },
    [dispatcher, setCaption]
  )

  const startHandRef = useRef<(() => Promise<void>) | null>(null)

  useEffect(() => {
    startHandRef.current = startHandInternal
  }, [startHandInternal])

  useEffect(() => {
    // Cancel any StrictMode unmount cleanup so Python STT & Camera aren't double-spawned
    if (pendingShutdownTimerRef.current !== null) {
      window.clearTimeout(pendingShutdownTimerRef.current)
      pendingShutdownTimerRef.current = null
    }
    if (autoStartedRef.current) return
    autoStartedRef.current = true
    void startMicInternal()
    void startHandInternal()
  }, [startHandInternal, startMicInternal])

  const handleQuit = useCallback(() => {
    stopHandTracking()
    void window.assistAPI.quitApp()
  }, [stopHandTracking])

  rendererActionHandlerRef.current = (action, source) => {
    switch (action.type) {
      case 'EMERGENCY_STOP':
        releaseMouseIfDown()
        applyModeEvent({ type: 'EMERGENCY_STOP', source })
        return
      case 'SET_MODE':
        if (action.mode !== 'POINTER') releaseMouseIfDown()
        applyModeEvent({ type: 'SET_MODE', mode: action.mode, source })
        if (action.mode === 'POINTER' && !workerRef.current) {
          void startHandRef.current?.()
        }
        return
      case 'TOGGLE_EYE_SCROLL': {
        const targetEnabled =
          action.enabled !== undefined ? action.enabled : !modeStateRef.current.eyeScrollDesired
        if (targetEnabled && !workerRef.current) {
          void startHandRef.current?.()
        }
        applyModeEvent({ type: 'TOGGLE_EYE_SCROLL', enabled: targetEnabled, source })
        return
      }
      case 'CALIBRATE_EYE_SCROLL':
        void startEyeCalibration()
        return
      case 'TOGGLE_DOCK':
        setDockVisible((prev) => (action.visible !== undefined ? action.visible : !prev))
        return
      case 'TOGGLE_SETTINGS':
        setSettingsOpen((prev) => {
          const next = action.visible !== undefined ? action.visible : !prev
          setCaption(next ? 'Settings opened' : 'Settings closed')
          return next
        })
        return
      case 'TOGGLE_PLAN_PANEL':
        setPlanOpen((prev) => {
          const next = action.visible !== undefined ? action.visible : !prev
          setCaption(next ? 'Agent plan shown' : 'Agent plan hidden')
          return next
        })
        return
      case 'TOGGLE_CAMERA':
        void setCameraEnabled(action.enabled)
        return
      case 'TOGGLE_DWELL':
        setDwellEnabledState(action.enabled)
        return
      case 'SET_CURSOR_SENSITIVITY':
        setCursorSensitivityState(action.level)
        return
      case 'SET_CURSOR_STYLE':
        setCursorStyleState(action.style)
        return
      case 'SET_EYE_SCROLL_SPEED':
        setEyeScrollSpeedState(action.speedLevel)
        return
      case 'SET_LANGUAGE':
        setLanguageState(action.language)
        return
      case 'QUIT_APP':
        handleQuit()
        return
    }
  }

  return (
    <div className="overlay-root">
      <OverlayHUD
        mode={modeState.mode}
        commandArmed={commandArmed}
        eyeScrollActive={modeState.eyeScrollActive}
        micListening={micListening}
        handTrackingOn={handTrackingOn}
        handSensitivityLabel={handSensitivityLabel}
        eyeScrollSpeedLabel={eyeScrollSpeedLabel}
        handStyle={profile.handControlStyle}
        dwellEnabled={profile.dwellEnabled}
        dockVisible={dockVisible}
        language={language}
        planOpen={planOpen}
        settingsOpen={settingsOpen}
        geminiConfigured={geminiConfigured}
        activeApp={activeApp}
        caption={caption}
        captionVisible={captionVisible}
        onInteractiveEnter={handleInteractiveEnter}
        onInteractiveLeave={handleInteractiveLeave}
        onEmergencyStop={handleEmergencyStop}
        onToggleMode={handleToggleMode}
        onToggleEyeScroll={handleToggleEyeScroll}
        onToggleMic={handleToggleMic}
        onToggleHand={handleToggleHand}
        onCycleHandSensitivity={handleCycleHandSensitivity}
        onCycleEyeScrollSpeed={handleCycleEyeScrollSpeed}
        onToggleHandStyle={handleToggleHandStyle}
        onToggleDwell={handleToggleDwell}
        onToggleDock={() => setDockVisible((v) => !v)}
        onCycleLanguage={handleCycleLanguage}
        onTogglePlanPanel={() => setPlanOpen((o) => !o)}
        onToggleSettings={() => setSettingsOpen((o) => !o)}
        onOpenGeminiSettings={() => {
          setSettingsOpen(false)
          setGeminiModalMode('settings')
        }}
        onCalibrateGaze={() => void startEyeCalibration()}
        onQuit={handleQuit}
      />

      {/* Subtle Obsidian Gaze-Scroll Edge Progress Shimmer (pointer-events: none) */}
      {modeState.eyeScrollActive && (gazeEdge.zone === 'TOP' || gazeEdge.zone === 'BOTTOM') && (
        <div
          className={`gaze-edge-bar ${gazeEdge.zone === 'TOP' ? 'gaze-edge-top' : 'gaze-edge-bottom'}`}
          aria-hidden="true"
        >
          <div
            className="gaze-edge-fill"
            style={{ width: `${Math.round(Math.max(14, gazeEdge.progress * 100))}%` }}
          />
        </div>
      )}

      {geminiModalMode && (
        <GeminiSetupModal
          mode={geminiModalMode}
          configured={geminiConfigured}
          maskedKey={geminiMaskedKey}
          onSaveKey={handleSaveGeminiKey}
          onSkip={handleSkipGeminiSetup}
          onClose={() => setGeminiModalMode(null)}
        />
      )}

      {/* Guided 3-Point Eye Calibration Overlay */}
      {calibrationPhase && (
        <div
          className="gaze-cal-overlay"
          onMouseEnter={handleInteractiveEnter}
          onMouseLeave={handleInteractiveLeave}
        >
          <div
            className={`gaze-cal-dot gaze-cal-${calibrationPhase}`}
            aria-label={`Look at ${calibrationPhase} calibration dot`}
          />
          <div className="gaze-cal-card">
            <div className="gaze-cal-title">Eye Scroll Setup</div>
            <div className="gaze-cal-step">
              {calibrationPhase === 'top'
                ? '1 / 3 · Look at the top dot'
                : calibrationPhase === 'center'
                  ? '2 / 3 · Look at the center dot'
                  : '3 / 3 · Look at the bottom dot'}
            </div>
            <div
              className="gaze-cal-step"
              style={{
                fontSize: '11.5px',
                color: calLiveStatus === 'locked' ? '#38bdf8' : '#f59e0b'
              }}
            >
              {calLiveStatus === 'locked' ? 'Eyes ready' : 'Look at camera'}
            </div>
            <button type="button" className="ap-mini-btn" onClick={cancelEyeCalibration}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {dockVisible && (
        <ContextualDock
          profileId={activeApp?.profileId ?? 'generic'}
          onRunAction={handleRunDockAction}
          onClose={() => setDockVisible(false)}
          onInteractiveEnter={handleInteractiveEnter}
          onInteractiveLeave={handleInteractiveLeave}
        />
      )}

      <AssistantPanel
        visible={planOpen}
        intent={latestIntent}
        plan={activePlan}
        pendingConfirmation={pendingConfirm}
        feed={feed}
        onConfirm={(planId, approved) => void handleResolveConfirmation(planId, approved)}
        onUndoLast={handleUndoLastTool}
        onClose={() => setPlanOpen(false)}
        onInteractiveEnter={handleInteractiveEnter}
        onInteractiveLeave={handleInteractiveLeave}
      />

      <VirtualCursor
        visible={cursorState.visible}
        x={cursorState.x}
        y={cursorState.y}
        gesture={cursorState.gesture}
        isDragging={cursorState.isDragging}
        dwellProgress={cursorState.dwellProgress}
        holdProgress={cursorState.holdProgress}
      />
    </div>
  )
}
