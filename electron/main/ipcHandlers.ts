import { app, ipcMain, screen } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { getAppProfile } from '../../profiles/registry'
import { resolveShortcutForPlatform } from '../../profiles/types'
import type { ActiveAppContext, AssetHealthStatus, AssistAction, Mode, ProfileId } from '../../src/core/types'
import { GeminiClient, type GeminiQueryRequest } from './ai/geminiClient'
import type { PlanExecutor } from './execution/executor'
import type { AssistantOrchestrator } from './intelligence/assistantOrchestrator'
import { shutdownApplication } from './index'
import {
  closeSetupWindow,
  getOverlayWindow,
  openSetupWindow,
  setOverlayIgnoreMouse
} from './overlayWindow'
import type { PlatformDriver } from './platform/PlatformDriver'
import type { ContextStore, LongTermPreferences } from './storage/contextStore'
import {
  isGeminiKeyConfigured,
  maskApiKey,
  resolveWritableEnvPath,
  upsertEnvVar
} from './storage/envConfig'
import type { MoonshineSpeechSidecar } from './voice/moonshineSidecar'
import type { WindowWatcher } from './windowWatcher'

interface MainServices {
  driver: PlatformDriver
  windowWatcher: WindowWatcher
  geminiClient: GeminiClient
  speechSidecar: MoonshineSpeechSidecar
  contextStore: ContextStore
  planExecutor: PlanExecutor
  assistantOrchestrator: AssistantOrchestrator
}

function resolveAssetsRoot(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'assets')
  }
  return join(app.getAppPath(), 'assets')
}

export function checkAssetHealth(geminiClient?: GeminiClient): AssetHealthStatus {
  const modelsDir = join(resolveAssetsRoot(), 'models')
  return {
    handModelReady: existsSync(join(modelsDir, 'hand_landmarker.task')),
    faceModelReady: existsSync(join(modelsDir, 'face_landmarker.task')),
    wasmReady: existsSync(join(modelsDir, 'wasm', 'vision_wasm_internal.wasm')),
    geminiConfigured: geminiClient
      ? geminiClient.isConfigured()
      : Boolean(
          process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
        )
  }
}

export function triggerEmergencyStop(reason: string): void {
  const win = getOverlayWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('assist:emergency-stop-event', reason)
    win.webContents.send('assist:mode-sync', 'PAUSED')
  }
}

export function broadcastActiveApp(context: ActiveAppContext): void {
  const win = getOverlayWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('assist:active-app-changed', context)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function applyFontSetting(
  driver: PlatformDriver,
  profileId: ProfileId,
  kind: 'size' | 'name',
  value: string
): Promise<{ ok: boolean; error?: string }> {
  if (profileId === 'word' || profileId === 'powerpoint' || profileId === 'excel') {
    // Office Ribbon key-tip sequence: Alt -> H (Home) -> F -> S (Size) or F (Font Name)
    await driver.pressShortcut(['Alt'])
    await sleep(90)
    await driver.pressShortcut(['H'])
    await sleep(90)
    await driver.pressShortcut(['F'])
    await sleep(90)
    await driver.pressShortcut([kind === 'size' ? 'S' : 'F'])
    await sleep(110)
    await driver.insertText(value)
    await sleep(60)
    await driver.pressShortcut(['Enter'])
    return { ok: true }
  }

  if (profileId === 'gdocs' || profileId === 'word_web') {
    // Google Docs / Word Web: Alt+/ opens menu search -> type font name or "Font size <n>"
    await driver.pressShortcut(['Alt', 'Slash'])
    await sleep(140)
    await driver.insertText(kind === 'size' ? `Font size ${value}` : value)
    await sleep(140)
    await driver.pressShortcut(['Enter'])
    return { ok: true }
  }

  return {
    ok: false,
    error: `Direct font ${kind} shortcut is not supported in ${profileId}; try Word or Google Docs.`
  }
}

async function executeActionOnOS(
  driver: PlatformDriver,
  action: AssistAction,
  profileId: ProfileId
): Promise<{ ok: boolean; error?: string }> {
  try {
    switch (action.type) {
      case 'INSERT_TEXT':
        await driver.insertText(action.text)
        return { ok: true }

      case 'SHORTCUT': {
        const repeat = Math.max(1, Math.min(20, action.repeat ?? 1))
        for (let i = 0; i < repeat; i++) {
          await driver.pressShortcut(action.keys)
          if (i + 1 < repeat) await sleep(25)
        }
        return { ok: true }
      }

      case 'SCROLL': {
        const step =
          typeof action.amount === 'number'
            ? action.amount
            : action.amount === 'page'
              ? 8
              : 3
        const dy = action.direction === 'up' ? step : -step
        await driver.scroll(0, dy)
        return { ok: true }
      }

      case 'SET_FONT_SIZE':
        return applyFontSetting(driver, profileId, 'size', String(action.size))

      case 'SET_FONT_NAME':
        return applyFontSetting(driver, profileId, 'name', action.fontName)

      case 'SWITCH_APP':
        return driver.switchApp(action.appName)

      case 'MOUSE_MOVE':
        await driver.moveMouse(action.x, action.y)
        return { ok: true }

      case 'MOUSE_CLICK':
        await driver.click(action.button)
        return { ok: true }

      case 'MOUSE_DOWN':
        await driver.mouseDown(action.button)
        return { ok: true }

      case 'MOUSE_UP':
        await driver.mouseUp(action.button)
        return { ok: true }

      case 'RUN_PROFILE_ACTION': {
        const profile = getAppProfile(profileId)
        const item = profile.actions.find((a) => a.id === action.actionId)
        if (!item) {
          return { ok: false, error: `Unknown profile action "${action.actionId}" for ${profileId}` }
        }
        const repeat = Math.max(1, Math.min(10, action.repeat ?? 1))
        for (let i = 0; i < repeat; i++) {
          if (item.action) {
            const subRes = await executeActionOnOS(driver, item.action, profileId)
            if (!subRes.ok) return subRes
          } else if (item.shortcut) {
            await driver.pressShortcut(resolveShortcutForPlatform(item.shortcut, process.platform))
          }
        }
        return { ok: true }
      }

      default:
        return { ok: false, error: `Action ${action.type} is handled in renderer state` }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function registerIpcHandlers(services: MainServices): void {
  ipcMain.on('assist:set-ignore-mouse', (_event, ignore: boolean) => {
    setOverlayIgnoreMouse(Boolean(ignore))
  })

  ipcMain.on('assist:open-gemini-setup', (_event, mode: 'onboarding' | 'settings') => {
    openSetupWindow(mode === 'onboarding' ? 'onboarding' : 'settings')
  })

  ipcMain.on('assist:close-gemini-setup', () => {
    closeSetupWindow()
  })

  ipcMain.handle('assist:emergency-stop', (_event, reason: string) => {
    triggerEmergencyStop(reason || 'hud')
  })

  ipcMain.handle('assist:quit-app', () => {
    shutdownApplication()
  })

  ipcMain.handle('assist:get-active-app', () => {
    return services.windowWatcher.getCurrentContext()
  })

  ipcMain.handle('assist:get-cursor-pos', () => {
    return screen.getCursorScreenPoint()
  })

  ipcMain.handle(
    'assist:execute-action',
    async (_event, payload: { action: AssistAction; profileId: ProfileId }) => {
      return executeActionOnOS(services.driver, payload.action, payload.profileId)
    }
  )

  ipcMain.handle('assist:query-gemini', async (_event, req: GeminiQueryRequest) => {
    return services.geminiClient.resolveIntent(req)
  })

  ipcMain.handle('assist:start-speech', () => {
    return services.speechSidecar.start()
  })

  ipcMain.handle('assist:stop-speech', () => {
    services.speechSidecar.stop()
    return { ok: true }
  })

  ipcMain.on('assist:set-speech-mode', (_event, mode: Mode) => {
    services.speechSidecar.setMode(mode)
  })

  let mouseMoveInFlight = false
  let pendingMousePos: { x: number; y: number } | null = null

  const flushMouseMove = async () => {
    if (mouseMoveInFlight || !pendingMousePos) return
    mouseMoveInFlight = true
    try {
      while (pendingMousePos) {
        const next = pendingMousePos
        pendingMousePos = null
        await services.driver.moveMouse(next.x, next.y)
      }
    } finally {
      mouseMoveInFlight = false
    }
  }

  ipcMain.handle('assist:get-context-snapshot', () => {
    return services.contextStore.getSnapshot()
  })

  ipcMain.handle('assist:get-gemini-key-status', () => {
    const rawKey = process.env.GEMINI_API_KEY
    const prefs = services.contextStore.getSnapshot().preferences
    return {
      configured: isGeminiKeyConfigured(rawKey),
      maskedKey: maskApiKey(rawKey),
      onboardingCompleted: Boolean(prefs.onboardingCompleted)
    }
  })

  ipcMain.handle('assist:set-gemini-key', (_event, apiKey: string) => {
    const trimmed = typeof apiKey === 'string' ? apiKey.trim() : ''
    try {
      const envPath = resolveWritableEnvPath(
        app.isPackaged,
        app.getAppPath(),
        app.getPath('userData')
      )
      if (!trimmed) {
        upsertEnvVar(envPath, 'GEMINI_API_KEY', null)
        delete process.env.GEMINI_API_KEY
      } else {
        upsertEnvVar(envPath, 'GEMINI_API_KEY', trimmed)
        process.env.GEMINI_API_KEY = trimmed
      }
      services.contextStore.updatePreferences({ onboardingCompleted: true })
      const current = process.env.GEMINI_API_KEY
      const status = {
        configured: isGeminiKeyConfigured(current),
        maskedKey: maskApiKey(current),
        onboardingCompleted: true
      }
      const win = getOverlayWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send('assist:gemini-key-updated', status)
      }
      closeSetupWindow()
      return {
        ok: true,
        ...status
      }
    } catch (err) {
      return {
        ok: false,
        configured: isGeminiKeyConfigured(process.env.GEMINI_API_KEY),
        maskedKey: maskApiKey(process.env.GEMINI_API_KEY),
        onboardingCompleted: Boolean(services.contextStore.getSnapshot().preferences.onboardingCompleted),
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle('assist:skip-gemini-setup', () => {
    const updated = services.contextStore.updatePreferences({ onboardingCompleted: true })
    closeSetupWindow()
    return { onboardingCompleted: updated.onboardingCompleted }
  })

  ipcMain.handle('assist:update-preferences', (_event, patch: Partial<LongTermPreferences>) => {
    const updated = services.contextStore.updatePreferences(patch)
    if (patch.preferredLanguage) {
      services.speechSidecar.setLanguage(updated.preferredLanguage)
      if (services.speechSidecar.isRunning()) {
        services.speechSidecar.stop()
        services.speechSidecar.start()
      }
    }
    return updated
  })

  ipcMain.handle(
    'assist:resolve-confirmation',
    async (_event, payload: { planId: string; approved: boolean }) => {
      return services.planExecutor.resolveConfirmation(payload.planId, payload.approved)
    }
  )

  ipcMain.handle('assist:undo-last-tool', async () => {
    return services.planExecutor.undoLast()
  })

  ipcMain.handle('assist:process-instruction', async (_event, text: string) => {
    return services.assistantOrchestrator.handleInstruction(text)
  })

  ipcMain.on('assist:move-mouse-fast', (_event, pos: { x: number; y: number }) => {
    pendingMousePos = pos
    void flushMouseMove()
  })
}
