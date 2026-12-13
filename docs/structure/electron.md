# `electron/` Folder Documentation

The `electron/` directory contains all privileged **Node.js / OS-level** code: Electron's Main Process, window management, system tray, OS mouse/keyboard automation, Gemini AI & MCP tool orchestration, SQLite memory, Python speech sidecars, and the sandboxed `preload` bridge exposed to the React UI.

---

## Directory Tree

```text
electron/
├── main/
│   ├── index.ts
│   ├── ipcHandlers.ts
│   ├── overlayWindow.ts
│   ├── windowWatcher.ts
│   ├── ai/
│   │   ├── actionSchema.ts
│   │   ├── geminiClient.ts
│   │   ├── llmProvider.ts
│   │   └── promptBuilder.ts
│   ├── execution/
│   │   ├── executor.ts
│   │   └── pathGuard.ts
│   ├── intelligence/
│   │   ├── assistantOrchestrator.ts
│   │   └── nluEngine.ts
│   ├── platform/
│   │   ├── PlatformDriver.ts
│   │   ├── nutDriver.ts
│   │   └── textInjector.ts
│   ├── storage/
│   │   └── contextStore.ts
│   ├── tools/
│   │   ├── desktop.ts
│   │   ├── documents.ts
│   │   ├── filesystem.ts
│   │   ├── office.ts
│   │   ├── registry.ts
│   │   └── types.ts
│   └── voice/
│       ├── moonshineSidecar.ts
│       ├── moonshineSidecar.py
│       ├── whisperSidecar.ts
│       ├── whisperSidecar.py
│       └── winSpeechSidecar.ts
└── preload/
    ├── api.d.ts
    └── index.ts
```

---

## `electron/main/` — Core Main Process

### `electron/main/index.ts`
Application bootstrap and lifecycle coordinator:
- Loads `.env` variables strictly in the main process (keeping `GEMINI_API_KEY` out of the renderer).
- Enforces single-instance lock (`app.requestSingleInstanceLock()`).
- Instantiates core services: `NutPlatformDriver`, `GeminiClient`, `AssistantEventBus`, `ContextStore`, `WindowWatcher`, `ToolRegistry`, `PlanExecutor`, `MoonshineSpeechSidecar`, `NluEngine`, `AssistantOrchestrator`, and registers IPC handlers.
- Creates the transparent HUD window (`createOverlayWindow()`), builds the `Tray` menu, and binds the global emergency pause shortcut (`Ctrl+Shift+Space`).
- Supports `--smoke-test` mode (`npm run smoke`) to verify window creation and offline model assets before exiting.

### `electron/main/overlayWindow.ts`
Manages the transparent Electron `BrowserWindow`:
- Configures `transparent: true`, `frame: false`, `alwaysOnTop: true` (`'screen-saver'` level), `focusable: false` (critical so clicking HUD controls never steals focus from Word/Excel/Chrome), and `setVisibleOnAllWorkspaces(true)`.
- Calls `setIgnoreMouseEvents(true, { forward: true })` by default so desktop windows underneath remain clickable, toggling via `setOverlayIgnoreMouse(ignore)` when hovering HUD widgets.
- Synchronizes overlay bounds whenever display metrics/DPI change.

### `electron/main/windowWatcher.ts`
Polls the foreground OS window every `400 ms` via `get-windows`:
- `resolveProfileId(appName, windowTitle, url)` maps active apps to profile IDs (`word`, `excel`, `powerpoint`, `gdocs`, `word_web`, `browser`, or `generic`).
- Ignores JARVIS's own process/overlay title so active target context stays locked on the user's work window.
- Broadcasts `assist:active-app-changed` when focus changes.

### `electron/main/ipcHandlers.ts`
Wires renderer ↔ main IPC channels and executes direct OS actions:
- `executeActionOnOS`: executes `INSERT_TEXT`, `SHORTCUT`, `SCROLL`, `SET_FONT_SIZE`, `SET_FONT_NAME`, `SWITCH_APP`, `MOUSE_MOVE`, `MOUSE_CLICK`, `MOUSE_DOWN`, `MOUSE_UP`, and `RUN_PROFILE_ACTION`.
- `applyFontSetting`: handles Office Ribbon (`Alt -> H -> F -> S/F`) and browser menu search (`Alt+/`) for font size/type changes.
- Queues/coalesces high-frequency `assist:move-mouse-fast` messages (`flushMouseMove`) so 60Hz Air-Trackpad cursor motion never backlogs IPC.
- Exports `checkAssetHealth`, `triggerEmergencyStop`, `broadcastActiveApp`, and `registerIpcHandlers`.

---

## `electron/main/ai/` — LLM & Schema Layer

| File | Purpose |
| :--- | :--- |
| **`actionSchema.ts`** | Zod validation (`AIActionSchema`, `ActionPlanSchema`) + JSON Schema (`ACTION_PLAN_JSON_SCHEMA`) for structured Gemini action plans (`INSERT_TEXT`, `SCROLL`, `SET_MODE`, `TOGGLE_EYE_SCROLL`, `CALIBRATE_EYE_SCROLL`, `SET_EYE_SCROLL_SPEED`, `SWITCH_APP`, etc.). |
| **`geminiClient.ts`** | Direct fallback action resolver (`GeminiClient`) with a `TokenBucketLimiter` (10 req/min free-tier quota guard), model cascade (`selectCascadeModel`: `gemini-3.1-flash-lite` for fast commands, `gemini-3.5-flash` for longer drafting, `gemini-3.5-flash-lite` fallback), and LRU response cache for non-drafting commands. |
| **`llmProvider.ts`** | Pluggable JSON-capable LLM interface (`LlmProvider`) implemented by `GeminiLlmProvider` (`@google/genai`) and `OllamaLlmProvider` (local Ollama `/api/chat` HTTP bridge). Automatically skips deprecated `2.5` Gemini models and strips Markdown fences. |
| **`promptBuilder.ts`** | Compact system-instruction builder (`buildGeminiSystemInstruction`) listing current app profile actions, keyboard tips, and valid inline `AssistAction` shapes for `GeminiClient`. |

---

## `electron/main/intelligence/` — NLU & Multi-Step Planning

| File | Purpose |
| :--- | :--- |
| **`nluEngine.ts`** | Hybrid NLU interpreter (`NluEngine`). Resolves clear deterministic patterns locally (undo, cancel, folder creation, symbolic reference opening like `"open that"`, delete requests) and delegates freeform English/Hinglish/Hindi commands, STT typos, Office 365 requests, and eye-tracking commands to the active `LlmProvider`. Includes `detectSpokenLanguage`, `resolveArgReferences`, and `normalizeLlmPlanJson` (fixing common LLM formatting quirks before strict Zod checks). |
| **`assistantOrchestrator.ts`** | Coordinates the full instruction lifecycle: records user turn in `ContextStore`, invokes `NluEngine`, emits `intent.detected`, handles `conversation.unsupported` / `conversation.clarify` / `conversation.undo`, runs multi-step tool plans via `PlanExecutor`, and dispatches `inlineActions` cleanly only if prerequisite steps succeeded. |

---

## `electron/main/execution/` — Safety & Plan Runner

| File | Purpose |
| :--- | :--- |
| **`executor.ts`** | `PlanExecutor`: converts planned steps into an `ExecutionPlan`, enforces the **4-level permission gate** (pausing Level 4 destructive actions like `delete_file` until user confirms/cancels), runs Zod input validation, executes tools, performs post-execution verification (`tool.verify`), records reversible `undo()` callbacks, and emits live `AssistantEventBus` step updates. |
| **`pathGuard.ts`** | Security boundary: `validateSafePath` prevents directory traversal (`..`), UNC shares, and writes outside `allowedRoots` (using `realpathSync` symlink checks); `validateSafeHttpUrl` restricts `open_url` strictly to `http:`/`https:`. |

---

## `electron/main/tools/` — MCP-Style Agent Tool Registry

| File | Purpose |
| :--- | :--- |
| **`types.ts`** | `ToolDefinition`, `ToolRuntimeDeps`, and `ToolRegistry` (including `summarizeForPrompt()`, which auto-generates JSON argument schemas for the LLM prompt). |
| **`registry.ts`** | Registers all 18 built-in tools grouped across Permission Levels 1–4 (`createDefaultToolRegistry`). |
| **`desktop.ts`** | `get_active_window` (L1), `open_application` (L2), `open_url` (L2), `close_application` (L3 — safely blocks closing JARVIS itself), and `keyboard_shortcut` (L3). |
| **`documents.ts`** | `read_document` (L1, capped at 64 KB), `create_document` (L2, with undo trash/restore), and `edit_document` (L3 append/replace, with undo restore). |
| **`filesystem.ts`** | `search_files` (L1, max depth 5), `list_directory` (L1), `create_folder` (L2, with undo), `open_file` (L2), `copy_file` (L2), `move_file` (L3, with undo), `rename_file` (L3, with undo), and `delete_file` (L4 — moves to Recycle Bin via `shell.trashItem`, requires explicit confirmation). |
| **`office.ts`** | `office_action` (L3 — 44 Office 365 operations across Word, Excel, PowerPoint, Outlook including Ribbon sequences for numbered lists and tables) and `excel_cell` (L3 — uses `Ctrl+G` Go To to jump to any cell/range like `B4` and insert values/formulas). |

---

## `electron/main/platform/` — OS Input Automation

| File | Purpose |
| :--- | :--- |
| **`PlatformDriver.ts`** | Abstract TypeScript interface decoupling OS input simulation from business logic (allowing clean mocks in tests). |
| **`nutDriver.ts`** | Windows/macOS/Linux `NutPlatformDriver` powered by `@nut-tree-fork/nut-js`. Implements 0ms-delay `moveMouse`, `click`, `mouseDown/Up`, `scroll`, `mapKeyName` + `pressShortcut`, and Windows PowerShell helpers `switchApp` (focuses existing window -> checks Office16 install paths -> `Get-StartApps` / UWP -> URIs) and `closeApp` (graceful `CloseMainWindow()` excluding JARVIS). |
| **`textInjector.ts`** | `SafeTextInjector`: serializes text insertions in a promise queue, preserves existing clipboard contents, pastes via `Ctrl+V` (`Cmd+V` on macOS) so English, Hindi Devanagari, and symbols insert reliably into Word/Excel/Chrome, then restores the clipboard after `90 ms`. |

---

## `electron/main/storage/` — Persistent Memory

| File | Purpose |
| :--- | :--- |
| **`contextStore.ts`** | 3-layer memory manager (`ContextStore`) backed by Node's built-in `node:sqlite` (`DatabaseSync`) with automatic `.json` fallback: (1) Short-term rolling last 20 conversation turns, (2) Working context (`currentProjectDir`, `openedDocument`, `lastCreatedFolder`, `lastCreatedFile`, `recentFiles`, symbolic reference resolver `"inside it"` / `"that file"`), and (3) Long-term preferences (`preferredLanguage`, `llmProvider`, `allowedRoots`). |

---

## `electron/main/voice/` — 3-Tier Local STT Sidecars

| File | Purpose |
| :--- | :--- |
| **`moonshineSidecar.ts` & `moonshineSidecar.py`** | **Primary English streaming STT**: spawns `moonshineSidecar.py` using `moonshine_voice` (`SMALL_STREAMING` ONNX CPU model) to stream interim phrases every `~350 ms` and crisp final utterances via stdout JSON. Automatically falls back to `WhisperSpeechSidecar` if Hindi/Hinglish is selected or Moonshine fails. |
| **`whisperSidecar.ts` & `whisperSidecar.py`** | **Multilingual / Fallback offline STT**: captures 16 kHz mic audio via `sounddevice`, runs adaptive RMS noise-floor calibration + VAD utterance framing + `faster-whisper` (`int8` CPU) with context prompt biasing and hallucination filtering. Falls back to `WindowsSpeechSidecar` if Python dependencies fail. |
| **`winSpeechSidecar.ts`** | **Windows built-in fallback (`System.Speech`)**: runs a hidden PowerShell speech recognizer loading command grammar from `FAST_COMMAND_PHRASES` plus `DictationGrammar` toggled dynamically when entering `DICTATION` mode. |

---

## `electron/preload/` — Sandboxed Renderer Bridge

| File | Purpose |
| :--- | :--- |
| **`index.ts`** | Exposes `window.assistAPI` to the React UI via `contextBridge.exposeInMainWorld`, isolating Node/Electron internals from the renderer (`contextIsolation: true`). |
| **`api.d.ts`** | TypeScript declaration for `window.assistAPI` (`AssistAPI` interface) consumed across `src/` and `tsconfig.web.json`. |
