# `tests/` Folder Documentation

The `tests/` directory contains the **Vitest** automated test suite (`8` test files, `47` tests total), runnable anytime via `npm test`. Tests cover safety state transitions, hand/eye vision math, voice command parsing, dictation formatting, MCP tool security/execution, NLU planning, and SQLite context persistence.

---

## Directory Tree

```text
tests/
├── contextAndEvents.test.ts
├── eyeProcessor.test.ts
├── handProcessor.test.ts
├── modeMachine.test.ts
├── nluAndPlanner.test.ts
├── toolExecution.test.ts
├── voicePipeline.test.ts
└── windowWatcher.test.ts
```

---

## Test Suite Breakdown

| File | Tests | What It Verifies |
| :--- | :---: | :--- |
| **`modeMachine.test.ts`** | 7 | Default `PAUSED` state, blocking dictation in `PAUSED`/`POINTER`, `DICTATION` insertion, auto-suspension/restoration of eye scroll around `POINTER`, `EMERGENCY_STOP`/`OPEN_PALM_HOLD` safety lock, `POINTER_IDLE_EXIT`, and `gaze` `SCROLL` permission gating when `eyeScrollActive` is true/false. |
| **`handProcessor.test.ts`** | 8 | Hand gesture classification (`POINT`, `PINCH`, `OPEN_PALM`, `FIST`), deliberate index-point entry, 60Hz Air-Trackpad smoothing & idle auto-exit, `SpikeGuard2D`, `OneEuroFilter2D`, dwell click, and legacy pinch-click/drag behavior. |
| **`eyeProcessor.test.ts`** | 4 | 3-point calibration (`fitGazeCalibration`), blink suppression + `POINTER` auto-suspend + TOP/BOTTOM dwell scrolling, mild downward lid-droop tolerance (`blinkScore < 0.62`), asymmetric `scaleUp`/`scaleDown` compensation, and anti-flicker grace holds across transient missing-face frames. |
| **`voicePipeline.test.ts`** | 10 | Fast command parsing, always-on controls, pointer voice clicks, natural-language settings & eye-scroll/speed voice commands, noise filtering, `DictationPreprocessor` punctuation/spacing/`next line`, `"Command"` latch flow, and Gemini cascade/token-bucket limiter checks. |
| **`nluAndPlanner.test.ts`** | 9 | Language detection (`en`/`hi`/`hinglish`), Hinglish folder creation with `"inside it"` context resolution, clarification prompts, multi-step plans with verification, spoken Level-4 `Confirm`/`Cancel`, MCP schema prompt exposure, app-close disambiguation (`Word` vs `JARVIS`), malformed LLM plan normalization, and misspelled natural-language eye commands. |
| **`toolExecution.test.ts`** | 4 | `pathGuard` traversal/UNC/URL checks, folder/file create/search/read/rename + undo verification, Level-4 `delete_file` confirmation gate, and `close_application` / `office_action` / `excel_cell` execution. |
| **`contextAndEvents.test.ts`** | 2 | Monotonic `AssistantEventBus` sequencing + `IntentPayloadSchema`, and 3-layer `ContextStore` SQLite persistence across restarts. |
| **`windowWatcher.test.ts`** | 3 | `resolveProfileId` mapping for desktop Office apps, Google Docs / Word Web browser titles, and generic fallback. |
