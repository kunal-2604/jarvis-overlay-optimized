# `scripts/` & Root Config Documentation

This document covers the `scripts/` helper directory and the root project configuration files (`package.json`, `electron.vite.config.ts`, `tsconfig*.json`, `.env`, `.gitignore`).

---

## `scripts/`

### `scripts/run-electron-vite.mjs`
Cross-platform Node launcher wrapper invoked by `npm run dev`, `npm run preview`, and `npm run smoke`:
1. Copies `process.env` and **deletes `ELECTRON_RUN_AS_NODE`** (essential on Windows/IDE terminals where `ELECTRON_RUN_AS_NODE=1` would otherwise force `electron.exe` to boot as plain Node instead of a GUI Electron process).
2. In `electron` mode (`npm run smoke`), resolves the local `electron` binary directly and launches `electron . --smoke-test`.
3. Otherwise resolves `electron-vite/package.json` cleanly via `require.resolve` -> `bin/electron-vite.js` (avoiding Node ESM `ERR_PACKAGE_PATH_NOT_EXPORTED` subpath errors) and forwards `dev` or `preview` arguments.

---

## Root Configuration Files

| File | Purpose |
| :--- | :--- |
| **`package.json`** | Project manifest (`assist-overlay`), npm scripts (`dev`, `build`, `preview`, `smoke`, `typecheck`, `test`, `pack:dir`, `dist:win`), and dependencies (`electron`, `react`, `@mediapipe/tasks-vision`, `@google/genai`, `@nut-tree-fork/nut-js`, `get-windows`, `zod`, `dotenv`). |
| **`electron.vite.config.ts`** | Configures the 3 build targets (`main`, `preload`, `renderer`), sets renderer root to `src/`, `publicDir` to `assets/`, and path aliases `@` -> `src/` and `@profiles` -> `profiles/`. |
| **`tsconfig.json`** | Solution project-references root linking `tsconfig.node.json` and `tsconfig.web.json`. |
| **`tsconfig.node.json`** | TypeScript config for Node/Main/Test files (`electron/**/*`, `profiles/**/*`, `tests/**/*`, and shared `src/core/`, `src/voice/`, `src/vision/` pure TS modules). |
| **`tsconfig.web.json`** | TypeScript config for Chromium Renderer + Workers (`src/**/*`, `profiles/**/*`, `electron/preload/api.d.ts`) using `vite/client` and React JSX. |
| **`.env`** | Local runtime secrets (`GEMINI_API_KEY`, optional model overrides), read strictly by Electron's main process and ignored by git. |
| **`.gitignore`** | Excludes `node_modules/`, `out/`, `dist/`, `release/`, `*.tsbuildinfo`, Vite/Vitest caches, `.env*`, Python `__pycache__/`/`.venv/`, logs, and OS/IDE clutter. |
| **`docs/`** | Architecture docs, folder guides, and implementation plan/status notes (`electron_overlay_implementation_plan.md`, `IMPLEMENTATION_STATUS.md`, `PROJECT_ARCHITECTURE.md`, `structure/*`). |
