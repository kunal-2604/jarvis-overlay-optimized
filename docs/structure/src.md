# `src/` Folder Documentation

The `src/` directory holds everything running inside the **Renderer Process** (the Chromium overlay window) as well as **shared pure TypeScript logic** (`core/`, `vision/`, `voice/`) shared with main-process tests and Electron.

---

## Directory Tree

```text
src/
├── index.html
├── core/
│   ├── actionDispatcher.ts
│   ├── events.ts
│   ├── modeMachine.ts
│   ├── profileManager.ts
│   └── types.ts
├── ui/
│   ├── App.tsx
│   ├── main.tsx
│   ├── styles.css
│   └── components/
│       ├── AssistantPanel.tsx
│       ├── ContextualDock.tsx
│       ├── OverlayHUD.tsx
│       └── VirtualCursor.tsx
├── vision/
│   ├── eyeProcessor.ts
│   ├── faceWorker.ts
│   ├── handProcessor.ts
│   ├── pointerFilter.ts
│   └── visionWorker.ts
└── voice/
    ├── fastCommandParser.ts
    ├── sttProvider.ts
    ├── textPreprocessor.ts
    └── voiceOrchestrator.ts
```

---

## Root Renderer Files

| File | Purpose |
| :--- | :--- |
| **`src/index.html`** | Minimal HTML shell mounting `#root` and loading `/ui/main.tsx`. |
| **`src/ui/main.tsx`** | React 19 entry point (`createRoot`), wrapping `<App />` in `<React.StrictMode>` and importing `styles.css`. |

---

## `src/core/` — Shared Types, Safety State Machine & Dispatcher

| File | Purpose |
| :--- | :--- |
| **`types.ts`** | Core shared TypeScript unions and interfaces: `Mode` (`'PAUSED' \| 'DICTATION' \| 'POINTER'`), `InputSource`, `ProfileId`, `ActiveAppContext`, `AssistAction` (25 action types), `GazeCalibrationData`, `UserAccessibilityProfile`, `AssetHealthStatus`, and `TelemetryEntry`. |
| **`events.ts`** | Standardized event protocol (`IntentCategorySchema`, `ExecutionPlan`, `PlannedStep`, `AssistantEvent` union) and `AssistantEventBus` with monotonic sequence IDs and bounded 200-event ring buffer. |
| **`modeMachine.ts`** | Safety-first deterministic state machine (`createInitialModeState`, `transitionMode`, `isActionAllowedInState`): keeps dictation text strictly blocked in `PAUSED` (`LISTENING`) and `POINTER` modes; automatically suspends eye-scroll while in `POINTER` mode (`eyeScrollActive` pauses while `eyeScrollDesired` stays remembered) and restores it when leaving `POINTER`; allows `gaze` `SCROLL` in `PAUSED` only when `eyeScrollActive` is true; locks down all automation on `EMERGENCY_STOP` / `OPEN_PALM_HOLD`. |
| **`actionDispatcher.ts`** | Routes `AssistAction` objects through `isActionAllowedInState`, sends renderer-managed actions (`SET_MODE`, `TOGGLE_*`, `CALIBRATE_EYE_SCROLL`, `SET_EYE_SCROLL_SPEED`, etc.) to `App.tsx`, forwards OS actions to `window.assistAPI.executeAction`, and records execution latency telemetry. |
| **`profileManager.ts`** | Persists `UserAccessibilityProfile` in `localStorage` (`jarvis.accessibility.profile.v5`), storing pointer sensitivity, dwell timings, `handBox`, One-Euro filter tuning, gaze zones, `eyeScrollSpeed` (`8` default), `gazeCalibration`, and `wakeWord`. |

---

## `src/ui/` — Obsidian Glass UI Layer

### `src/ui/App.tsx`
Central UI and multimodal runtime coordinator:
- Auto-starts microphone STT (`startMicInternal`) and camera tracking (`startHandInternal`) on mount (with React StrictMode double-mount debouncing).
- Manages dual MediaPipe Web Workers (`workerRef` -> `visionWorker.ts`, `faceWorkerRef` -> `faceWorker.ts`) with lightweight adaptive scheduling:
  - `POINTER` (`33 ms` / 30 FPS): runs `HandLandmarker` + 60Hz `requestAnimationFrame` glide loop; pauses `FaceLandmarker`.
  - **Eye Calibration** (`95 ms`): runs `FaceLandmarker` (`320×240`) with adaptive step timers (`1.65s–3.4s`) and fallback blink tolerance; pauses `HandLandmarker`.
  - **Eye Scroll Active**: `195 ms` (~5 FPS) while reading center, `110 ms` (~9 FPS) in top/bottom zones; pauses `HandLandmarker` during active scrolling and throttles idle hand wake checks (`480×360`).
  - **In-flight guards** (`handInFlightAtRef`, `faceInFlightAtRef`) avoid redundant `createImageBitmap` calls while a worker is busy.
- Renders HUD, gaze edge progress bar, 3-dot setup overlay, Quick Tools dock, Agent Plan panel, and Virtual Cursor.

### `src/ui/styles.css`
Obsidian Glass (Theme 1) stylesheet featuring frosted translucent dark panels (`rgba(11, 14, 21, 0.90)` + `backdrop-filter: blur(20px)`), glowing electric-blue accents (`#2563eb` / `#38bdf8`), compact 2-column Settings tiles, guided 3-dot Eye Setup overlay, and `VirtualCursor` SVG ring animations.

### `src/ui/components/`

| Component | Purpose |
| :--- | :--- |
| **`OverlayHUD.tsx`** | Top floating pill bar displaying current state (`LISTENING`, `TYPING`, `CURSOR`, `COMMAND`), active app badge (`Word`, `Excel`, `Browser`, etc.), red `STOP` panic button, settings gear toggle, animated caption pill, and the 2-column Settings drawer (Mic, Camera, Eye Scroll, Mode, Dwell Click, Sensitivity, Pointer Style, Language, Quick Tools, Agent Plan, Eye Speed, Eye Setup, Quit). |
| **`AssistantPanel.tsx`** | Obsidian Glass "Agent Plan" drawer showing step-by-step tool execution (`1 / N` pill, running spinner, green checkmark, error badge), Undo & Close buttons, Level-4 high-impact Confirmation card (`Confirm` / `Cancel`), and compact transcript/assistant feed. |
| **`ContextualDock.tsx`** | Paginated (8 per page) Quick Tools dock dynamically populated from `@profiles/registry` for the currently focused application, with crisp vector icons for each Office/browser action. |
| **`VirtualCursor.tsx`** | Lightweight `20×20 px` hardware-accelerated SVG ring cursor with radial dwell/hold progress arc (active when Dwell Click is enabled or during pointer gesture holds). |

---

## `src/vision/` — Computer Vision Workers & Signal Processing

| File | Purpose |
| :--- | :--- |
| **`visionWorker.ts`** | Dedicated Web Worker for MediaPipe `HandLandmarker` (1 hand, `GPU` delegate with cache-busted `?delegate=cpu` retry fallback). Ensures strict monotonic timestamps so MediaPipe `norm_rect` never throws packet mismatch errors. |
| **`faceWorker.ts`** | Dedicated Web Worker for MediaPipe `FaceLandmarker` (478 face+iris landmarks + blendshapes). Runs in an isolated worker realm so `self.ModuleFactory` never collides with `HandLandmarker`; tries `GPU` first with a `64×64` warm-up frame and automatically falls back to `CPU` if WebGL fails. |
| **`pointerFilter.ts`** | Cursor stabilization math: `OneEuroFilter2D` (adaptive velocity smoothing), `SpikeGuard2D` (rejects single-frame outlier jumps), `AirTrackpadController` (relative palm-delta trackpad with noise floor `0.0014`, acceleration curve, and 60Hz exponential glide interpolation), `mapHandBoxNormalized`, `mapHandBoxToScreen`, and `applyJitterDeadzone`. |
| **`handProcessor.ts`** | `HandGestureProcessor` & `classifyRawGesture`: classifies `POINT`, `PINCH`, `OPEN_PALM`, `FIST`; requires deliberate `450 ms` index-point hold to enter `POINTER`, auto-exits after `2.4 s` absence, tracks palm centroid for flicker-free cursor control, evaluates `evaluateDwellClick`, and supports pinch click/drag when `handCursorOnly` is disabled. |
| **`eyeProcessor.ts`** | `EyeScrollProcessor`, `extractEyeMetrics`, and `fitGazeCalibration`: extracts normalized vertical iris ratio, head pitch proxy, and neural blendshapes (`eyeBlinkLeft/Right`, `eyeLookDown/Up`). Fits asymmetric piecewise 3-point calibration (`scaleUp` and `scaleDown`) to compensate for downward eyelid droop, applies `0.08` zone hysteresis plus blink (`>= 0.62`) and transient missing-face (`<= 260 ms`) hold guards so the edge progress bar never flickers, and emits paced scroll events (`135 ms` pulse, speed `1–18`). |

---

## `src/voice/` — Hybrid Voice Routing & Smart Dictation

| File | Purpose |
| :--- | :--- |
| **`sttProvider.ts`** | Renderer-side `LocalWhisperSttProvider` implementing `SttProvider`: connects `window.assistAPI` speech events (`onSpeechTranscript`, `onSpeechStatus`, `onSpeechError`) with epoch guards to drop stale callbacks after stop/restart. |
| **`fastCommandParser.ts`** | Sub-millisecond local matcher for deterministic voice rules: always-on controls (stop, typing on/off, cursor on/off, eye scroll/setup/speed, settings/dock/plan toggles, quit), pointer voice clicks (`click`, `double click`, `right click`, `hold click`, `release`), editing/formatting shortcuts, Office 365 phrases (`autosum`, `new slide`, `bullet list`, `font bigger`), and navigation (`scroll down/up`, `next tab`). Also includes `isLikelyNoiseJunk` filter. |
| **`textPreprocessor.ts`** | `DictationPreprocessor`: transforms dictated speech into clean typography—auto-capitalizes sentences and standalone `"I"`, inserts inter-sentence spacing, infers `.` vs `?`, converts spoken punctuation (`comma`, `full stop`, `question mark`), and splits `"next line"` / `"new paragraph"` into `Enter` shortcuts. |
| **`voiceOrchestrator.ts`** | Central 3-tier voice pipeline: (1) always-on commands & Level-4 `"confirm"`/`"cancel"` voice responses, (2) two-step `"Command"` latch or single-breath `"Command <action>"` interruption during dictation, (3) `"Jarvis <...>"` wake prefix, (4) inline `"type this: ..."` fast start, (5) `fastCommandParser` fast path, (6) `DictationPreprocessor` in `DICTATION` mode, and (7) LLM natural-language routing (`processInstruction` -> `NluEngine`, with `queryGemini` fallback). |
