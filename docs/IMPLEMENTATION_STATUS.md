# JARVIS Assistive Overlay + Voice Intelligence — Implementation Status

## Architecture Overview
This project combines:
1. **Focus-Safe Electron Assistive Overlay** (`electron_overlay_implementation_plan.md`): Transparent click-through HUD (`focusable: false`), OS input automation (`@nut-tree-fork/nut-js`), Active Window Watcher (`get-windows`), Contextual App Profiles, Safety-First Mode Machine (`PAUSED` / `DICTATION` / `POINTER` / `EYE_SCROLL`), and MediaPipe Hand Gesture Engine.
2. **Voice Intelligence & Automation Engine** (`Speech Recog.txt`): Local-first streaming STT (`moonshine-voice` + `faster-whisper` fallback), standardized event protocol, 3-layer SQLite Conversation Context Manager, structured NLU & multi-step planning (`gemini-3.1-flash-lite` free tier with pluggable LLM interface), validated 4-level permission Tool Registry, and post-execution verification.

## Startup & Verification Commands
- **Run live overlay (dev):** `npm run dev`
- **Typecheck:** `npm run typecheck`
- **Unit tests:** `npm test`
- **Production build:** `npm run build`
- **Offline models cached:**
  - `assets/models/hand_landmarker.task`, `face_landmarker.task`, `wasm/` (MediaPipe offline)
  - Moonshine `small-streaming-en` (local cache)
  - `Systran/faster-whisper-base` (local HuggingFace cache)

---

## Checklist

### Core Overlay & Hand Gestures (`electron_overlay_implementation_plan.md`)
- [x] **Phase 0 & 1:** Electron + Vite + React + TS transparent click-through overlay (`focusable: false`), tray, `Ctrl+Shift+Space` panic stop.
- [x] **Phase 2:** `PlatformDriver` (`nut-js`, clipboard-safe Unicode paste, `mouseDown`/`mouseUp`, `switchApp`), `WindowWatcher`, App Profiles (`word`, `excel`, `powerpoint`, `gdocs`, `word_web`, `browser`, `generic`).
- [x] **Phase 3:** Safety-first `modeMachine` (`PAUSED` / `DICTATION` / `POINTER` / `EYE_SCROLL`) + `ActionDispatcher` + unit tests.
- [x] **Phase 4:** Hybrid Voice + `"Command"`-keyword smart dictation (`DictationPreprocessor`, `fastCommandParser`, `moonshineSidecar`, `whisperSidecar`, `gemini-3.1-flash-lite` cascade).
- [x] **Phase 5:** MediaPipe `HandLandmarker` Web Worker, palm-knuckle stabilized `OneEuroFilter2D` + `SpikeGuard2D`, deliberate long-hold pinch click & drag, Dwell-Click, `20x20px` `VirtualCursor`.
- [ ] **Phase 6:** Eye-Tracking Scroll Mode (`FaceLandmarker` + 5-point calibration + gaze scroll zones).
- [ ] **Phase 7 & 8:** Calibration settings UI, session telemetry CSV/JSON export, OS permissions onboarding, `electron-builder` packaging.

### Voice Intelligence Integration (`Speech Recog.txt`)
- [x] **Integration Step 1:** Standardized Event Protocol (`src/core/events.ts`), 3-layer SQLite Context Store (`electron/main/storage/contextStore.ts`), Main/Preload IPC wiring, and unit tests.
- [x] **Integration Step 2:** Validated Tool Registry (`electron/main/tools/*`), 4-level Permission Gate & Verifier (`electron/main/execution/executor.ts`), safe Path Guard (`electron/main/execution/pathGuard.ts`), and unit tests (`tests/toolExecution.test.ts`).
- [x] **Integration Step 3:** Structured NLU & Hinglish Engine (`electron/main/intelligence/nluEngine.ts`), Multi-Step Assistant Orchestrator (`electron/main/intelligence/assistantOrchestrator.ts`), Pluggable Gemini/Ollama Provider (`electron/main/ai/llmProvider.ts`), and unit tests (`tests/nluAndPlanner.test.ts`).
- [x] **Integration Step 4:** Overlay Action Plan Preview & Level-4 Confirmation Drawer ([AssistantPanel.tsx](file:///c:/Users/kmchw/OneDrive/Documents/Jarvis%20Alternative%20Approach/src/ui/components/AssistantPanel.tsx)), spoken Confirm/Cancel support ([voiceOrchestrator.ts](file:///c:/Users/kmchw/OneDrive/Documents/Jarvis%20Alternative%20Approach/src/voice/voiceOrchestrator.ts)), and English / Hinglish / Hindi STT selector ([whisperSidecar.py](file:///c:/Users/kmchw/OneDrive/Documents/Jarvis%20Alternative%20Approach/electron/main/voice/whisperSidecar.py)).
