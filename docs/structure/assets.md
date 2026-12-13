# `assets/` Folder Documentation

The `assets/` directory stores **offline static machine-learning models and WebAssembly runtimes** so hand tracking and eye tracking work completely locally without internet fetches at runtime.

Configured in [electron.vite.config.ts](../../electron.vite.config.ts) as Vite's `publicDir`, every file inside `assets/` is served from `/` in dev mode (`http://localhost:5173/models/...`) and copied verbatim into `out/renderer/` during `npm run build`.

---

## Directory Tree

```text
assets/
└── models/
    ├── hand_landmarker.task
    ├── face_landmarker.task
    └── wasm/
        ├── vision_wasm_internal.js
        ├── vision_wasm_internal.wasm
        ├── vision_wasm_module_internal.js
        └── vision_wasm_module_internal.wasm
```

---

## File-by-File Breakdown

### `assets/models/hand_landmarker.task` (~7.82 MB)
MediaPipe hand landmark bundle (ZIP archive containing `hand_detector.tflite` and `hand_landmarks_detector.tflite`). Loaded by [visionWorker.ts](../../src/vision/visionWorker.ts) (`./models/hand_landmarker.task`) to detect 21 3D hand keypoints per frame for pointer control, index pointing, and gestures.

### `assets/models/face_landmarker.task` (~3.76 MB)
MediaPipe face mesh & blendshapes bundle (ZIP archive containing `face_detector.tflite`, `face_landmarks_detector.tflite`, `geometry_pipeline_metadata_landmarks.binarypb`, and `face_blendshapes.tflite`). Loaded lazily by [faceWorker.ts](../../src/vision/faceWorker.ts) (`./models/face_landmarker.task`) to extract 478 face+iris landmarks plus neural eye-blink and gaze-direction blendshape scores.

### `assets/models/wasm/`
Matched MediaPipe Tasks Vision (`@mediapipe/tasks-vision@1.3.0`) Emscripten WebAssembly runtime files:
- **`vision_wasm_module_internal.js` (~337 KB) & `vision_wasm_module_internal.wasm` (~14.94 MB)**: ES-module WASM runtime loaded when `FilesetResolver.forVisionTasks(wasmBaseUrl, true)` runs inside ES-module Web Workers (`{ type: 'module' }`).
- **`vision_wasm_internal.js` (~337 KB) & `vision_wasm_internal.wasm` (~14.94 MB)**: Classic non-module WASM runtime shipped alongside the module files and checked by `checkAssetHealth()` in [ipcHandlers.ts](../../electron/main/ipcHandlers.ts).

---

## Health Verification
- At startup (`npm run smoke`), `checkAssetHealth()` verifies that `hand_landmarker.task`, `face_landmarker.task`, and `wasm/vision_wasm_internal.wasm` exist on disk.
- Keep `assets/models/wasm/` synchronized with `node_modules/@mediapipe/tasks-vision/wasm/` whenever upgrading `@mediapipe/tasks-vision`.
