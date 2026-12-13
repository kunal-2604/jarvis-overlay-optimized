# `profiles/` Folder Documentation

The `profiles/` directory defines **context-aware per-application capabilities** used both to populate the floating **Quick Tools** dock (`ContextualDock`) and to give Gemini LLM context hints (`geminiHint`) and profile actions matching whichever window currently has OS focus.

---

## Directory Tree

```text
profiles/
├── types.ts
├── registry.ts
├── word.profile.ts
├── excel.profile.ts
├── powerpoint.profile.ts
├── browser.profile.ts
└── generic.profile.ts
```

---

## File-by-File Breakdown

### `profiles/types.ts`
Defines the profile data contract and platform helper:
- `PlatformKey`: `'win32' | 'darwin' | 'linux'`
- `ProfileShortcutMap`: maps Windows (`win32`), macOS (`darwin`), and optional `linux` shortcut arrays (`['Control', 'B']` vs `['Meta', 'B']`).
- `ProfileAction`: `{ id, label, icon, description, shortcut?, action? }` — an action can fire either an OS shortcut or a structured `AssistAction` (e.g. `SCROLL`).
- `AppProfile`: `{ id, displayName, geminiHint, actions }`.
- `resolveShortcutForPlatform(map, platform)`: returns the OS-appropriate key combination at runtime.

### `profiles/registry.ts`
Maps every `ProfileId` (`word`, `excel`, `powerpoint`, `gdocs`, `word_web`, `browser`, `generic`) to its `AppProfile` object and exports `getAppProfile(profileId)` with safe fallback to `genericProfile`.

### `profiles/word.profile.ts`
Profile for **Microsoft Word** (`WINWORD.EXE`):
- 19 actions: `UNDO`, `REDO`, `BOLD`, `ITALIC`, `UNDERLINE`, `SAVE`, `COPY`, `PASTE`, `FONT_INCREASE`, `FONT_DECREASE`, `BULLET_LIST`, `ALIGN_CENTER`, `ALIGN_LEFT`, `NEW_DOCUMENT`, `CLOSE_DOCUMENT`, `SAVE_AS` (`F12`), `PRINT`, `HEADING_1`, and `HEADING_2`.

### `profiles/excel.profile.ts`
Profile for **Microsoft Excel** (`EXCEL.EXE`):
- 16 actions: `UNDO`, `ENTER_CELL`, `NEXT_CELL` (`Tab`), `AUTOSUM` (`Alt+=`), `BOLD`, `SAVE`, `COPY`, `PASTE`, `NEW_WORKBOOK`, `NEW_SHEET` (`Shift+F11`), `FILTER_TOGGLE`, `FORMAT_CURRENCY` (`Ctrl+Shift+4`), `FORMAT_PERCENT` (`Ctrl+Shift+5`), `INSERT_CHART` (`Alt+F1`), `NEXT_SHEET`, and `PREV_SHEET`.

### `profiles/powerpoint.profile.ts`
Profile for **Microsoft PowerPoint** (`POWERPNT.EXE`):
- 11 actions: `NEW_SLIDE` (`Ctrl+M`), `NEW_PRESENTATION`, `DUPLICATE_SLIDE` (`Ctrl+D`), `START_CURRENT_SLIDE` (`Shift+F5`), `NEXT_SLIDE`, `PREV_SLIDE`, `START_PRESENTATION` (`F5`), `EXIT_PRESENTATION` (`Escape`), `BOLD`, `UNDO`, and `SAVE`.

### `profiles/browser.profile.ts`
Exports **three** browser/web-editor profiles:
- `browserProfile` (`browser`): `SCROLL_DOWN`, `SCROLL_UP`, `BACK`, `FORWARD`, `NEXT_TAB`, `PREV_TAB`, `NEW_TAB`, `FIND`, `UNDO`, `PASTE`.
- `gdocsProfile` (`gdocs`): Google Docs editing actions (`UNDO`, `BOLD`, `ITALIC`, `UNDERLINE`, `BULLET_LIST`, `COPY`, `PASTE`, `SCROLL_DOWN`, `SCROLL_UP`).
- `wordWebProfile` (`word_web`): Word for the Web sharing `gdocsProfile.actions` with Word Online prompt hints.

### `profiles/generic.profile.ts`
Fallback profile (`generic`, **"Desktop App"**) used when focus is on Notepad, File Explorer, VS Code, or unknown apps:
- 8 universal actions: `UNDO`, `COPY`, `PASTE`, `SELECT_ALL`, `ENTER`, `SAVE`, `SCROLL_DOWN`, and `SCROLL_UP`.
