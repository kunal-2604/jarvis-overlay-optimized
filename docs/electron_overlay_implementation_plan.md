# Universal Assistive AI Overlay (Electron.js) — Step-by-Step Technical Implementation Plan

**Mission:** Build a cross-platform, always-on-top **Electron.js assistive overlay** that enables people with severe motor impairments to effortlessly operate **any Microsoft Office 365 application** (Word, Excel, PowerPoint, Outlook) and **any website** (Google Docs, web apps, browsers, PDFs) using **Voice + Gemini AI**, **Hand Gestures**, and **Eye Tracking**.

**Design Principles:**
1. **Clean-Slate & App-Agnostic:** Completely decoupled from any single app's internal sandbox. Uses an OS-level overlay + pluggable App Profiles so new apps and websites can be added in minutes.
2. **Non-Intrusive & Focus-Safe:** The overlay never steals keyboard focus from the underlying app (Word/Browser) during dictation or cursor actions.
3. **Safety-First for Motor Impairment:** Strict mode isolation (voice never types while paused or navigating), instant emergency-stop triggers, dwell-click fallbacks for users who cannot pinch, and tremor-filtered pointer smoothing.
4. **Free-Tier Resilient AI:** Uses a **Hybrid Voice Pipeline** (fast local/rule-based commands + Gemini Free Tier for natural language intent, smart editing, and content generation) with built-in rate-limit protection so quota limits never freeze the user.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Inputs["1. Multimodal Input Layer (Overlay Renderer / Worker)"]
        MIC["Microphone Stream"] --> STT["Local / Streaming STT"]
        CAM["Webcam Stream"] --> MP_HAND["MediaPipe Hand Landmarker"]
        CAM --> MP_EYE["MediaPipe Face/Iris Gaze Tracker"]
    end

    subgraph Brain["2. Core Assistive Brain (Electron Main / Core Engine)"]
        STT --> VOICE_ROUTER["Hybrid Voice Router"]
        VOICE_ROUTER -->|"Simple / Exact Commands"| INTENT_BUS
        VOICE_ROUTER -->|"Complex NL / Drafting"| GEMINI["Gemini Free-Tier Client + Rate Limiter"]
        GEMINI --> INTENT_BUS

        MP_HAND --> STABILIZER["Gesture Stabilizer & Tremor Filter"]
        STABILIZER --> INTENT_BUS

        MP_EYE --> GAZE_FILTER["Gaze Calibration & Scroll Zone Filter"]
        GAZE_FILTER --> INTENT_BUS

        INTENT_BUS["Unified Action Bus + Mode State Machine"]
        CTX["Active Window Watcher"] -->|"Detected App: Word / Excel / Chrome / etc."| PROFILE["App Profile Registry"]
        PROFILE --> INTENT_BUS
    end

    subgraph Execution["3. Cross-Platform OS & Overlay Output"]
        INTENT_BUS --> OVERLAY_UI["Transparent HUD / Floating Radial & Dock Toolbar"]
        INTENT_BUS --> OS_DRIVER["Platform Input Driver (Mouse, Click, Scroll, Keys, Paste)"]
    end
```

### Core Process Split in Electron
Electron separates privileged OS access (**Main Process**) from camera/UI rendering (**Renderer Process**) via a strict **Preload IPC Bridge**:
- **Main Process (`electron/main`):**
  - Creates & manages the transparent, click-through overlay `BrowserWindow`.
  - Watches the active foreground window (`activeWindow` polling/events).
  - Executes OS-level mouse, click, scroll, keyboard shortcuts, and clipboard-paste text injection.
  - Holds API keys securely (`.env` / OS keychain) and calls the **Gemini API** (never expose API keys in the Renderer!).
- **Renderer Process (`src/renderer` — React + TypeScript):**
  - Renders the transparent HUD (mode badge, live captions, virtual cursor, hold/dwell progress rings, contextual floating action buttons).
  - Runs **MediaPipe WASM** (Hand + Face/Iris) locally on the webcam feed using a Web Worker so UI stays at 60 FPS.
  - Captures microphone audio and runs/streams STT.
- **Preload Bridge (`electron/preload`):**
  - Exposes a minimal, type-safe `window.assistAPI` via `contextBridge`.

---

## 2. Recommended Tech Stack

| Layer | Recommended Choice | Why |
|---|---|---|
| **Desktop Shell** | **Electron + Vite + TypeScript + React** | Fast HMR, easy transparent frameless windows, cross-platform builds (`.exe`, `.dmg`, `.AppImage`). |
| **OS Input Automation** | **`@nut-tree-fork/nut-js`** (or native OS helper abstraction) | Cross-platform mouse move, click, scroll, key combos, clipboard paste across Windows/macOS/Linux. |
| **Active Window Detection** | **`active-win`** (or `get-windows`) | Detects active app name (`WINWORD.EXE`, `EXCEL.EXE`, `chrome.exe`) + window title/URL context. |
| **Hand & Eye Vision** | **`@mediapipe/tasks-vision`** (bundled locally) | Runs offline at 30+ FPS; provides both 21 hand landmarks (`HandLandmarker`) and 478 face + iris landmarks (`FaceLandmarker`). |
| **LLM / AI Intent** | **`@google/genai`** (Gemini 2.5 Flash / Flash-Lite Free Tier) | Fast JSON structured outputs / tool calling for natural-language commands & text drafting. |
| **Speech-to-Text (STT)** | **Pluggable Engine:** Local `whisper.cpp` / Web Speech / Cloud STT | Keeps continuous dictation fast and free without burning Gemini free-tier RPM limits on every spoken word. |
| **State & Validation** | **Zustand** (or pure TS store) + **Zod** | Clean reactive state across Main/Renderer + strict runtime validation of Gemini JSON outputs. |
| **Packaging** | **`electron-builder`** | Generates Windows NSIS installer, macOS `.dmg` (with Entitlements), and Linux `.AppImage`. |

---

## 3. Clean Project Folder Structure

```text
assist-overlay/
├── electron/
│   ├── main/
│   │   ├── index.ts                 # App lifecycle, single-instance lock, tray icon
│   │   ├── overlayWindow.ts         # Transparent, always-on-top, click-through window manager
│   │   ├── ipcHandlers.ts           # Secure IPC routes between Main & Renderer
│   │   ├── windowWatcher.ts         # Polls active foreground app/title -> emits context changes
│   │   ├── ai/
│   │   │   ├── geminiClient.ts      # Gemini Free-Tier client + token-bucket rate limiter + retry
│   │   │   ├── promptBuilder.ts     # Injects active app profile & available actions into Gemini
│   │   │   └── actionSchema.ts      # Zod schema validating AI-returned actions
│   │   └── platform/
│   │       ├── PlatformDriver.ts    # Interface for OS input (Windows / macOS / Linux)
│   │       ├── nutDriver.ts         # Cross-platform mouse, scroll, shortcut, Unicode paste driver
│   │       └── textInjector.ts      # Safe Unicode text insertion (clipboard preserve + restore)
│   └── preload/
│       └── index.ts                 # Typed contextBridge API (`window.assistAPI`)
├── profiles/                        # JSON/TS App-Specific Action Maps (Easy to extend!)
│   ├── types.ts
│   ├── word.profile.ts              # Word shortcuts & toolbar buttons
│   ├── excel.profile.ts             # Excel cell nav, Sum, format, sheet switch
│   ├── powerpoint.profile.ts        # Slide nav, new slide, start presentation
│   ├── browser.profile.ts           # Scroll, back/forward, tab switch, Google Docs helpers
│   └── generic.profile.ts           # Universal fallback (Copy, Paste, Undo, Enter, Scroll)
├── src/                             # Renderer (React + TypeScript)
│   ├── core/
│   │   ├── types.ts                 # Unified Action, Mode, InputSource, Calibration types
│   │   ├── modeMachine.ts           # Pure state machine (PAUSED, DICTATION, POINTER, SCROLL_GAZE)
│   │   ├── actionDispatcher.ts      # Routes validated actions to OS Driver or Overlay UI
│   │   └── profileManager.ts        # Calibrated user profile & accessibility settings
│   ├── vision/
│   │   ├── visionWorker.ts          # Off-main-thread MediaPipe Hand + Face/Iris loop
│   │   ├── handProcessor.ts         # Pinch, Fist, Open Palm, Point, Thumbs, Hold/Dwell logic
│   │   ├── pointerFilter.ts         # One-Euro / EMA tremor-smoothing + screen coordinate mapper
│   │   └── gazeTracker.ts           # Iris calibration + smooth scroll-zone controller
│   ├── voice/
│   │   ├── sttProvider.ts           # Pluggable Speech-to-Text interface
│   │   ├── fastCommandParser.ts     # Instant zero-latency local command matcher (saves AI quota)
│   │   └── voiceOrchestrator.ts     # Decides Dictation vs Fast Command vs Gemini AI call
│   └── ui/
│       ├── App.tsx
│       ├── components/
│       │   ├── OverlayHUD.tsx       # Compact top/side status bar (Mode, Mic, Active App, Panic Stop)
│       │   ├── ContextualDock.tsx   # Oversized (64px+) buttons loaded from active App Profile
│       │   ├── VirtualCursor.tsx    # Smooth cursor + Pinch/Dwell countdown ring
│       │   ├── GazeScrollZones.tsx  # Visual edge indicators when Eye-Scroll is active
│       │   └── CalibrationWizard.tsx# Guided 5-point gaze & hand range-of-motion setup
├── assets/
│   └── models/                      # Locally bundled MediaPipe `.wasm` & `.task` files
├── tests/
└── package.json
```

---

## 4. Phase-by-Phase Implementation Plan

---

### Phase 0: Project Setup & Cross-Platform Electron Foundation
**Goal:** Boot a Vite + Electron + React + TypeScript workspace with bundled MediaPipe assets (zero CDN dependency).

**Steps:**
1. Initialize project using `electron-vite` (or Vite + Electron Forge) with strict TypeScript.
2. Bundle `@mediapipe/tasks-vision` WASM files and download `hand_landmarker.task` + `face_landmarker.task` into `assets/models/` so vision works 100% offline.
3. Configure `.env` loading in the **Main Process** only (`GEMINI_API_KEY`).
4. Add a system tray icon with quick "Pause / Resume / Quit" controls and a global emergency hotkey (e.g., `Ctrl+Shift+Space`) via Electron `globalShortcut`.

**Done When:** Running `npm run dev` launches an Electron window with hot-reload, and `assets/models/` loads cleanly without network calls.

---

### Phase 1: The Transparent, Click-Through, Non-Focus-Stealing Overlay
**Goal:** Create an overlay that floats above Word, Excel, PowerPoint, and Chrome without blocking normal clicks or stealing typing focus.

**Technical Implementation (`electron/main/overlayWindow.ts`):**
1. **Window Configuration:**
   ```ts
   const overlay = new BrowserWindow({
     x: display.bounds.x,
     y: display.bounds.y,
     width: display.bounds.width,
     height: display.bounds.height,
     transparent: true,
     frame: false,
     alwaysOnTop: true,
     skipTaskbar: true,
     focusable: false,       // CRITICAL: Clicking HUD never steals focus from Word/Browser!
     hasShadow: false,
     resizable: false,
     webPreferences: {
       preload: path.join(__dirname, "../preload/index.js"),
       contextIsolation: true,
       nodeIntegration: false,
     },
   });

   // Highest practical z-order on Windows/macOS so it sits over Office & Fullscreen Browser
   overlay.setAlwaysOnTop(true, "screen-saver");
   overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
   ```
2. **Dynamic Click-Through (`setIgnoreMouseEvents`):**
   - By default, enable click-through across the entire screen:
     `overlay.setIgnoreMouseEvents(true, { forward: true })`
   - In the Renderer UI, attach `onMouseEnter` / `onMouseLeave` (or hit-test the virtual cursor) on interactive overlay panels (`OverlayHUD`, `ContextualDock`, `CalibrationWizard`):
     - Hovering an interactive panel → IPC tells Main `overlay.setIgnoreMouseEvents(false)`.
     - Leaving interactive panel → IPC tells Main `overlay.setIgnoreMouseEvents(true, { forward: true })`.
   - **Virtual Gesture Cursor Exception:** When the user moves the cursor via **Hand Gesture**, the Main process moves the real OS mouse (or draws a virtual pointer and dispatches OS clicks when outside the HUD, and clicks DOM buttons directly when over the HUD).

**Cross-Platform Caveats to Handle Early:**
- **Windows:** `focusable: false` works cleanly with `screen-saver` z-level; test over maximized Word/Excel/Chrome.
- **macOS:** Requires **Accessibility Permission** (`System Settings -> Privacy & Security -> Accessibility`) and `app.dock.hide()` if acting as a pure utility panel.
- **Linux:** Transparent click-through requires a compositor (X11 with compositor or Wayland layer-shell nuances; document X11 as primary Linux target).

**Done When:** You can open Microsoft Word and Google Docs, see the floating overlay bar on top, type in Word normally, and click a button on the overlay bar **without Word losing its blinking text cursor**.

---

### Phase 2: OS Input Driver & Active-App Context Engine
**Goal:** Give JARVIS the ability to know *which* app is active and execute reliable keyboard, mouse, scroll, and text actions anywhere.

**Steps:**
1. **Cross-Platform Driver Interface (`electron/main/platform/PlatformDriver.ts`):**
   ```ts
   export interface PlatformDriver {
     moveMouse(x: number, y: number): Promise<void>;
     click(button: "left" | "right" | "double"): Promise<void>;
     scroll(dx: number, dy: number): Promise<void>;
     pressShortcut(keys: string[]): Promise<void>; // e.g. ["Control", "B"] or ["Meta", "B"] on macOS
     insertText(text: string): Promise<void>;
   }
   ```
2. **Safe Unicode Text Injection (`textInjector.ts`):**
   - Never type long sentences key-by-key (too slow and breaks non-English/Hindi/special characters).
   - **Clipboard-Safe Paste Strategy:**
     1. Save current OS clipboard text.
     2. Write dictated text to clipboard.
     3. Trigger `Ctrl+V` (Windows/Linux) or `Cmd+V` (macOS) via `PlatformDriver`.
     4. Wait ~60–100 ms, then restore previous clipboard content.
   - Because `focusable: false` kept Word/Google Docs focused, `insertText()` works identically in **Word, Excel, PowerPoint, Google Docs, Notion, WhatsApp Web, or any text box**.
3. **Active Window Watcher (`windowWatcher.ts`):**
   - Poll `activeWindow()` every `400 ms` (ignoring the overlay itself).
   - Map process name + window title to a **Profile ID**:
     - `winword` / `Microsoft Word` → `"word"`
     - `excel` / `Microsoft Excel` → `"excel"`
     - `powerpnt` / `Microsoft PowerPoint` → `"powerpoint"`
     - `chrome` / `msedge` / `firefox` with `"Google Docs"` in title → `"gdocs"`
     - `chrome` / `msedge` with `"Word"` in title → `"word_web"`
     - Any browser → `"browser"`
     - Fallback → `"generic"`
4. **App Profiles (`profiles/*.profile.ts`):**
   - Each profile defines:
     - **Quick-Access Dock Buttons** (6–10 oversized `64x64px+` buttons tailored to that app, e.g., Bold, Undo, Save, New Slide, AutoSum, Scroll Up/Down).
     - **OS Shortcut Mapping** (abstract action `"BOLD"` → `["Ctrl", "B"]` on Windows, `["Cmd", "B"]` on macOS).
     - **Context Hint for Gemini** (so Gemini knows what actions make sense right now).

**Done When:** Switching from Word to Excel to Chrome automatically updates the overlay's contextual buttons, and clicking any button triggers the correct action in the active app without losing focus.

---

### Phase 3: Safety-First Mode State Machine & Unified Action Bus
**Goal:** Guarantee that voice, hand gestures, and eye tracking never fight each other or trigger unintended actions.

**Modes (`src/core/modeMachine.ts`):**
1. **`PAUSED` (Safe Rest State):**
   - Dictation is **strictly locked OFF**.
   - Camera/mic only listen for explicit wake/unlock signals (`"Jarvis start typing"`, Fist hold, or manual HUD click).
2. **`DICTATION` (Voice Typing + Voice Commands):**
   - Spoken text is typed into the active app.
   - Explicit voice commands (`"stop typing"`, `"make that bold"`, `"undo"`) or AI requests execute without typing command words.
   - If the user raises a **Pointing Gesture**, automatically switch to `POINTER` mode and **immediately mute/block dictation**.
3. **`POINTER` (Hand-Gesture Cursor & Tool Control):**
   - Hand controls the screen cursor; Dwell-click and Pinch-click are active.
   - Clicking a Contextual Dock button or holding Open Palm returns cleanly to `PAUSED` (or user's preferred sticky mode).
4. **`EYE_SCROLL` (Gaze Scrolling Overlay):**
   - Can be toggled ON alongside `PAUSED` or `DICTATION` as a sub-capability, **auto-suspended** during `POINTER` mode so gaze and hand don't conflict.

**Emergency Stop ("Panic Switch"):**
- Available in **every mode**:
  - **Voice:** `"Jarvis stop"` / `"Stop everything"`
  - **Gesture:** Open Palm held for `700 ms`
  - **Hotkey:** `Ctrl+Shift+Space`
  - **UI:** Fixed high-contrast red button on HUD.

**Done When:** Automated unit tests verify every state transition, confirming zero accidental typing in `PAUSED` or `POINTER` modes.

---

### Phase 4: Voice Pipeline + Gemini Free-Tier Integration
**Goal:** Fast, accurate dictation and intelligent natural-language control while staying comfortably inside Gemini's free tier limits.

#### Why Hybrid Routing Matters for Gemini Free Tier
Gemini free-tier models (e.g., `gemini-2.5-flash` / `gemini-2.5-flash-lite`) have strict **Requests Per Minute (RPM)** and **Requests Per Day (RPD)** limits. If you send every 2-second speech chunk to Gemini, you will hit `429 Too Many Requests` within minutes during normal dictation.

**The 3-Tier Hybrid Voice Architecture:**
1. **Tier 1 — Continuous Speech-to-Text (Zero Gemini Quota Used):**
   - Use a fast STT engine (e.g., local `whisper.cpp` / Web Speech API in Electron / streaming STT) to convert speech into live text + interim captions.
2. **Tier 2 — Instant Local Command Parser (`fastCommandParser.ts`, < 1 ms, Zero Quota):**
   - Handles 80% of frequent commands locally with deterministic rules + fuzzy matching:
     - Mode controls: `"start typing"`, `"stop typing"`, `"pause"`, `"enable eye scroll"`
     - High-frequency actions: `"undo"`, `"save"`, `"bold"`, `"italic"`, `"copy"`, `"paste"`, `"new line"`, `"scroll down"`, `"next slide"`
   - If matched → executes immediately via `PlatformDriver` with **zero API latency**.
3. **Tier 3 — Gemini Free-Tier Smart Assistant (`geminiClient.ts`, Called Only When Needed):**
   - Triggered when the user uses the wake phrase or a complex request (e.g., *"Jarvis, write a polite leave email for tomorrow"*, *"Jarvis, turn this into a 3-bullet summary"*, *"Jarvis, select the last sentence and highlight it"*).
   - Uses Gemini **Structured Outputs / Function Calling** constrained by a strict Zod `ActionPlan` schema:
     ```ts
     type AIAction =
       | { type: "INSERT_TEXT"; text: string }
       | { type: "RUN_PROFILE_ACTION"; actionId: string; repeat?: number }
       | { type: "SHORTCUT"; keys: string[] }
       | { type: "SCROLL"; direction: "up" | "down"; amount: "small" | "page" }
       | { type: "SET_MODE"; mode: Mode };
     ```
   - **Free-Tier Protection Mechanisms:**
     - **Token-Bucket Rate Limiter:** Caps outgoing Gemini calls (e.g., max 10–12 RPM) with a polite HUD status (`"AI cooling down..."`) and falls back to local commands.
     - **Model Cascade:** Route short intent classification to `gemini-2.5-flash-lite` (higher free RPM/RPD) and long content drafting to `gemini-2.5-flash`.
     - **Response Caching:** Cache repeated natural-language mappings (e.g., `"make text bigger"` → `FONT_INCREASE`).

**Done When:** Continuous dictation types smoothly with zero API quota drain, fast commands execute in <50 ms, and complex natural-language prompts trigger validated Gemini multi-step actions inside Word and Google Docs.

---

### Phase 5: Hand Gesture Engine (Full-Screen Pointer, Pinch & Dwell-Click)
**Goal:** Let users navigate both the floating Contextual Dock and any underlying app/website completely hands-free.

**Steps:**
1. **Web Worker Vision Loop (`visionWorker.ts`):**
   - Run `@mediapipe/tasks-vision` `HandLandmarker` (`numHands: 1`) on `OffscreenCanvas` / transferred frames at ~25–30 FPS.
2. **Tremor & Jitter Filtering (`pointerFilter.ts`):**
   - Users with motor impairments often experience hand tremors or limited reach.
   - **Adaptive Range-of-Motion Box:** Instead of requiring full arm extension across the camera frame, map the user's comfortable calibrated box (e.g., central 40–70% of camera) to **100% of the monitor screen**.
   - **One-Euro Filter (Recommended over simple EMA):** Smooths jitter heavily when the hand is still (for accurate button targeting), while staying responsive during fast cursor moves.
3. **Gesture Classification & Stabilization (`handProcessor.ts`):**
   - **Hysteresis State Buffer:** Require `N` consecutive frames (e.g., 4 frames) to enter a gesture and `M` frames (e.g., 3 frames) to exit.
   - **Supported Gestures:**
     - `POINT` (Index extended) → Move cursor across screen.
     - `PINCH` (Thumb-Index ratio < calibrated threshold) → Arm click (`300 ms`), lock cursor position during release so unpinching doesn't slip off target, fire click on release.
     - `OPEN_PALM` (Hold `700 ms`) → Emergency Pause.
     - `FIST` (Hold `700 ms`) → Toggle Dictation.
4. **Dwell-Click Fallback (Critical Accessibility Feature):**
   - Toggleable setting for users who cannot perform a finger pinch.
   - If the cursor stays within a `25 px` radius for `DWELL_MS` (configurable: `800–2000 ms`), render the circular progress ring on `VirtualCursor` and fire a left-click automatically, followed by a `900 ms` cooldown to prevent accidental double-clicks.

**Done When:** User can smoothly point across the entire screen, click both JARVIS dock buttons and Word/Chrome UI elements using either Pinch-Release or Dwell-Click, without tremor jitter.

---

### Phase 6: Eye-Tracking Scroll Mode
**Goal:** Allow effortless hands-free reading and navigation of long Word documents, PDFs, and web pages using a standard webcam (with optional hardware tracker support).

**Implementation (`src/vision/gazeTracker.ts`):**
1. **Why Eye-Tracking for *Scrolling* (Not Tiny Buttons):**
   - Standard webcams have ~2–4° gaze estimation error—too noisy for small buttons, **but ideal for coarse vertical scroll zones**.
2. **Iris Tracking Pipeline:**
   - Use MediaPipe `FaceLandmarker` (`outputFaceBlendshapes: true`, `numFaces: 1`) to extract:
     - Left/right iris center landmarks (`468`, `473`) relative to eye corner & eyelid landmarks.
     - Head pitch estimation (crucial! People naturally tilt their head slightly when looking down).
     - Blink / wink detection (`eyeBlinkLeft` / `eyeBlinkRight` blendshapes) to ignore blinks so blinking doesn't cause jump-scrolling.
3. **5-Point Calibration (`CalibrationWizard.tsx`):**
   - User looks at 5 targets on screen (Center, Top, Bottom, Left, Right) for 1.5s each.
   - Fit a lightweight linear/polynomial regression mapping `(irisRatioX, irisRatioY, headPitch) -> normalizedScreenY`.
4. **Gaze Scroll Zone State Machine (`GazeScrollZones.tsx`):**
   - Divide screen height into 3 zones with **hysteresis**:
     - **Top 18% (Scroll Up Zone):** If gaze stays here > `350 ms`, emit smooth upward `PlatformDriver.scroll(0, +step)`.
     - **Middle 64% (Dead / Reading Zone):** **Zero scrolling** — user reads comfortably without drift.
     - **Bottom 18% (Scroll Down Zone):** If gaze stays here > `350 ms`, emit smooth downward `PlatformDriver.scroll(0, -step)`.
   - **Proportional Speed:** Looking deeper into the top/bottom edge gently increases scroll speed; looking back at the middle stops scrolling immediately.
   - **Visual Feedback:** Show subtle translucent edge bars at the top/bottom of the screen that light up when gaze enters the scroll zone.

**Done When:** User completes a 10-second 5-point calibration and can smoothly read and scroll through a 10-page Word document and a website without touching mouse, keyboard, or hands.

---

### Phase 7: Accessibility UI, Calibration Profiles & Telemetry
**Goal:** Tailor the experience to individual motor needs and record performance metrics.

**Features:**
1. **User Profile Persistence (`localStorage` / JSON file in `app.getPath("userData")`):**
   - Save calibrated hand box, pinch threshold, One-Euro filter tuning, dwell duration, eye-scroll zone size, scroll speed, and preferred voice language.
2. **Accessible Contextual Dock (`ContextualDock.tsx`):**
   - Minimum `64×64 px` buttons with `14 px` spacing, high-contrast themes (Light / Dark / High-Contrast Yellow-on-Black), clear labels + icons, dockable to Top, Left, or Right edge.
   - **Auto-Scrolling Dock:** If a profile has more than 8 buttons, support dwell-hover "Next Page" arrows so no button is ever unreachable.
3. **Session Logger & Exporter:**
   - Log `{ timestamp, activeApp, mode, source, actionType, success, latencyMs }` locally and export to CSV/JSON for usability evaluation and debugging.

---

### Phase 8: Cross-Platform Testing & Packaging
**Goal:** Ship reliable installers and handle OS security permissions cleanly.

1. **OS Permission Onboarding Screen:**
   - On first launch, check & guide the user through:
     - **Windows:** Camera & Microphone privacy permissions.
     - **macOS:** Camera, Microphone, **and Accessibility** (`AXIsProcessTrusted`) permissions (required for mouse/keyboard control).
     - **Linux:** X11/Wayland input permissions (`xdotool` / `ydotool` group permissions).
2. **Build Targets (`electron-builder`):**
   - Windows: NSIS `.exe` installer
   - macOS: `.dmg` (Universal x64 + arm64, hardened runtime entitlements for camera/mic)
   - Linux: `.AppImage` / `.deb`
3. **End-to-End Acceptance Suite:**
   - Test across **MS Word Desktop**, **Excel Desktop**, **PowerPoint**, **Google Docs (Chrome)**, and a **long PDF/Wikipedia page**:
     - Voice dictation + Gemini formatting/drafting
     - Gesture pointer + Dwell-click on both JARVIS Dock and app UI
     - Eye-tracking vertical scroll
     - Emergency Stop from every mode

---

## 5. Recommended Build Order (Quick Summary)

| Step | Focus | Estimated Effort |
|---|---|---|
| **Week 1** | Phase 0 + Phase 1: Electron transparent click-through overlay (`focusable: false`) | Core foundation |
| **Week 2** | Phase 2 + Phase 3: OS Driver (`nut-js` + clipboard text injection), Active-App profiles, Mode State Machine | Works on Word, Excel, Chrome |
| **Week 3** | Phase 4: Hybrid Voice (STT + Fast local rules + Gemini Free Tier with rate limiter) | Hands-free typing & AI |
| **Week 4** | Phase 5: MediaPipe Hand Worker, One-Euro filter, Pinch-release + Dwell-click | Hands-free cursor & tools |
| **Week 5** | Phase 6 + Phase 7: Eye-Tracking Scroll + 5-Point Calibration + Accessible Dock UI | Full 3-modality loop |
| **Week 6** | Phase 8: Cross-platform packaging, OS permissions wizard, real-world testing | Release-ready v1 |

---

## 6. Key Technical Gotchas to Watch Out For
1. **Never put `GEMINI_API_KEY` in Renderer:** Always call `@google/genai` from `electron/main/` only.
2. **Never let the overlay steal focus:** Keep `focusable: false` on the main HUD window. Only spawn a separate focusable modal if the user explicitly opens Settings/API Key entry, then close/blur it back to the target app.
3. **Always guard Gemini Free Tier with local fast-path commands:** Continuous speech dictation should **never** go through Gemini's REST API chunk-by-chunk; only send intentional commands/drafting requests.
4. **Always test Dwell-Click alongside Pinch:** Many users with severe motor impairments experience fatigue from repeated pinching; Dwell-Click + Eye-Scroll + Voice makes the system usable even with zero finger pinch strength.
