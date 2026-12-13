# JARVIS Assistive Overlay — Project Structure Guide

Welcome to the complete folder-by-folder documentation for **JARVIS Assistive Overlay** (`assist-overlay`), a hands-free Electron + React + TypeScript desktop & Office 365 assistant powered by local streaming voice recognition, Gemini LLM natural-language understanding, MediaPipe hand-gesture cursor control, and eye-gaze scrolling.

---

## Folder Documents

| Folder | Documentation | What Lives Here |
| :--- | :--- | :--- |
| **`electron/`** | [electron.md](./structure/electron.md) | Electron main process, window/tray lifecycle, OS input automation, SQLite context, Gemini AI & MCP tools, Python STT sidecars, and preload IPC bridge |
| **`src/`** | [src.md](./structure/src.md) | Renderer React HUD (`Obsidian Glass`), mode safety machine, hand & eye vision workers/filters, and voice orchestrator |
| **`profiles/`** | [profiles.md](./structure/profiles.md) | Per-application action & shortcut profiles (Word, Excel, PowerPoint, Google Docs, Word Web, Browser, Desktop) |
| **`assets/`** | [assets.md](./structure/assets.md) | Offline MediaPipe vision models (`.task`) and WebAssembly runtime files (`wasm/`) |
| **`out/`** | [out.md](./structure/out.md) | Auto-generated `electron-vite` build output (`main`, `preload`, `renderer`) |
| **`scripts/`** | [scripts.md](./structure/scripts.md) | Cross-platform launcher script (`run-electron-vite.mjs`) and root configuration files (`package.json`, `electron.vite.config.ts`, `tsconfig*.json`, `.env`, `.gitignore`) |
| **`tests/`** | [tests.md](./structure/tests.md) | Vitest unit & integration test suite (`8` test files, `47` tests) |

---

## How the Pieces Connect at Runtime

```text
  [Microphone] ──▶ Python STT (moonshineSidecar.py / whisperSidecar.py)
                        │ JSON transcripts (stdout)
                        ▼
  [Webcam]     ──▶ Web Workers (visionWorker.ts + faceWorker.ts)
                        │ Hand / Face landmarks
                        ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Renderer Process (src/ui/App.tsx)                                   │
  │  • VoiceOrchestrator -> Fast rules OR Gemini NLU (MCP Tools)        │
  │  • HandGestureProcessor -> 60Hz Air-Trackpad cursor                 │
  │  • EyeScrollProcessor -> Asymmetric gaze zones + anti-flicker dwell │
  │  • ActionDispatcher + modeMachine (PAUSED / DICTATION / POINTER)    │
  └──────────────────────────┬──────────────────────────────────────────┘
                             │ contextBridge (electron/preload/index.ts)
                             ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Electron Main Process (electron/main/index.ts)                      │
  │  • ipcHandlers -> NutPlatformDriver (OS mouse, keyboard, focus/quit)│
  │  • AssistantOrchestrator -> NluEngine + PlanExecutor (L1-L4 safety) │
  │  • ContextStore (node:sqlite) + WindowWatcher (get-windows)         │
  └─────────────────────────────────────────────────────────────────────┘
```

## Quick Commands
- **Start live overlay (dev):** `npm run dev`
- **Typecheck:** `npm run typecheck`
- **Run test suite:** `npm test`
- **Build production bundle:** `npm run build`
- **Headless Electron smoke test:** `npm run smoke`
