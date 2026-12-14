import { app, globalShortcut, Menu, nativeImage, shell, Tray } from 'electron'
import dotenv from 'dotenv'
import { existsSync } from 'fs'
import { join } from 'path'
import { AssistantEventBus } from '../../src/core/events'
import { GeminiClient } from './ai/geminiClient'
import { GeminiLlmProvider, OllamaLlmProvider } from './ai/llmProvider'
import { PlanExecutor } from './execution/executor'
import { AssistantOrchestrator } from './intelligence/assistantOrchestrator'
import { NluEngine } from './intelligence/nluEngine'
import {
  broadcastActiveApp,
  checkAssetHealth,
  registerIpcHandlers,
  triggerEmergencyStop
} from './ipcHandlers'
import {
  closeSetupWindow,
  createOverlayWindow,
  getOverlayWindow,
  openSetupWindow
} from './overlayWindow'
import { NutPlatformDriver } from './platform/nutDriver'
import { ContextStore } from './storage/contextStore'
import { isGeminiKeyConfigured, resolveEnvLoadCandidates } from './storage/envConfig'
import { createDefaultToolRegistry } from './tools/registry'
import { MoonshineSpeechSidecar } from './voice/moonshineSidecar'
import { WindowWatcher } from './windowWatcher'

// Load .env strictly inside the Main Process (never expose GEMINI_API_KEY to Renderer)
const envCandidates = resolveEnvLoadCandidates(
  app.isPackaged,
  app.getAppPath(),
  process.execPath,
  app.getPath('userData')
)
const activeEnvPath = envCandidates.find((p) => existsSync(p))
if (activeEnvPath) {
  dotenv.config({ path: activeEnvPath })
}

let tray: Tray | null = null
let windowWatcher: WindowWatcher | null = null
let speechSidecar: MoonshineSpeechSidecar | null = null
let contextStore: ContextStore | null = null

function createTrayIconImage(): Electron.NativeImage {
  const iconCandidates = app.isPackaged
    ? [join(process.resourcesPath, 'assets', 'icons', 'icon.png')]
    : [join(app.getAppPath(), 'assets', 'icons', 'icon.png')]

  for (const iconPath of iconCandidates) {
    if (existsSync(iconPath)) {
      const loaded = nativeImage.createFromPath(iconPath)
      if (!loaded.isEmpty()) {
        return loaded.resize({ width: 16, height: 16, quality: 'best' })
      }
    }
  }

  // Fallback 16x16 BGRA bitmap (cyan ring on dark slate background)
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const dx = x - 7.5
      const dy = y - 7.5
      const dist = Math.sqrt(dx * dx + dy * dy)
      const isRing = dist >= 4.2 && dist <= 6.2
      const isCore = dist <= 1.8
      if (isRing || isCore) {
        buf[idx] = 0xf8
        buf[idx + 1] = 0xbd
        buf[idx + 2] = 0x38
        buf[idx + 3] = 0xff
      } else {
        buf[idx] = 0x2a
        buf[idx + 1] = 0x17
        buf[idx + 2] = 0x0f
        buf[idx + 3] = 0xff
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}

function setupTray(): void {
  tray = new Tray(createTrayIconImage())
  tray.setToolTip('JARVIS')

  const rebuildMenu = () => {
    const win = getOverlayWindow()
    const visible = Boolean(win && !win.isDestroyed() && win.isVisible())
    const menu = Menu.buildFromTemplate([
      {
        label: 'Emergency Pause (Ctrl+Shift+Space)',
        click: () => triggerEmergencyStop('tray')
      },
      {
        label: visible ? 'Hide Overlay' : 'Show Overlay',
        click: () => {
          if (!win || win.isDestroyed()) return
          if (win.isVisible()) win.hide()
          else win.showInactive()
          rebuildMenu()
        }
      },
      { type: 'separator' },
      {
        label: 'Quit JARVIS',
        click: () => shutdownApplication()
      }
    ])
    tray?.setContextMenu(menu)
  }

  rebuildMenu()
  tray.on('click', () => {
    const win = getOverlayWindow()
    if (!win || win.isDestroyed()) return
    if (win.isVisible()) win.hide()
    else win.showInactive()
    rebuildMenu()
  })
}

export function shutdownApplication(): void {
  globalShortcut.unregisterAll()
  closeSetupWindow()
  windowWatcher?.stop()
  speechSidecar?.stop()
  if (tray) {
    tray.destroy()
    tray = null
  }
  const win = getOverlayWindow()
  if (win && !win.isDestroyed()) {
    win.destroy()
  }
  contextStore?.close()
  app.quit()
  setTimeout(() => app.exit(0), 400).unref()
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = getOverlayWindow()
    if (win && !win.isDestroyed()) {
      win.showInactive()
    }
  })

  if (process.platform === 'darwin') {
    app.dock?.hide()
  }

  app.whenReady().then(() => {
    const driver = new NutPlatformDriver()
    const geminiClient = new GeminiClient()
    const eventBus = new AssistantEventBus()
    contextStore = new ContextStore(join(app.getPath('userData'), 'jarvis-context.db'), [
      app.getPath('documents'),
      app.getPath('desktop'),
      app.getPath('downloads'),
      app.getAppPath()
    ])

    eventBus.subscribe((evt) => {
      const win = getOverlayWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send('assist:event', evt)
      }
    })

    windowWatcher = new WindowWatcher((context) => {
      contextStore?.updateWorkingContext({
        activeApp: `${context.appName} (${context.profileId})`
      })
      broadcastActiveApp(context)
    }, 400)

    const toolRegistry = createDefaultToolRegistry()
    const planExecutor = new PlanExecutor(
      toolRegistry,
      {
        contextStore,
        driver,
        trashItem: (fullPath) => shell.trashItem(fullPath),
        openPathExternal: (fullPath) => shell.openPath(fullPath),
        openExternalUrl: (url) => shell.openExternal(url),
        getActiveWindowInfo: () => {
          const ctx = windowWatcher!.getCurrentContext()
          return {
            appName: ctx.appName,
            windowTitle: ctx.windowTitle,
            profileId: ctx.profileId
          }
        }
      },
      eventBus
    )
    speechSidecar = new MoonshineSpeechSidecar({
      onTranscript: (payload) => {
        const lang = contextStore?.getSnapshot().preferences.preferredLanguage ?? 'en'
        eventBus.emit(payload.isFinal ? 'transcript.final' : 'transcript.partial', {
          text: payload.text,
          language: lang,
          is_final: payload.isFinal,
          confidence: payload.confidence
        })
        const win = getOverlayWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send('assist:speech-transcript', payload)
        }
      },
      onStatus: (status) => {
        if (status === 'listening') {
          eventBus.emit('audio.started', { engine: 'moonshine' })
        } else if (status === 'hearing') {
          eventBus.emit('audio.speech_detected', { engine: 'moonshine' })
        } else if (status === 'stopped') {
          eventBus.emit('audio.speech_ended', { engine: 'moonshine' })
        }
        const win = getOverlayWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send('assist:speech-status', status)
        }
      },
      onError: (error) => {
        const win = getOverlayWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send('assist:speech-error', error)
        }
      }
    })
    speechSidecar.setLanguage(contextStore.getSnapshot().preferences.preferredLanguage)

    const geminiProvider = new GeminiLlmProvider()
    const ollamaProvider = new OllamaLlmProvider(
      () => contextStore!.getSnapshot().preferences.ollamaModel
    )
    const nluEngine = new NluEngine(contextStore, toolRegistry, () =>
      contextStore!.getSnapshot().preferences.llmProvider === 'ollama'
        ? ollamaProvider
        : geminiProvider
    )
    const assistantOrchestrator = new AssistantOrchestrator(
      nluEngine,
      planExecutor,
      toolRegistry,
      contextStore,
      eventBus
    )

    registerIpcHandlers({
      driver,
      windowWatcher,
      geminiClient,
      speechSidecar,
      contextStore,
      planExecutor,
      assistantOrchestrator
    })

    const win = createOverlayWindow()
    setupTray()
    windowWatcher.start()

    const isSmoke = process.argv.includes('--smoke-test')
    const needsOnboarding =
      !isSmoke &&
      !isGeminiKeyConfigured(process.env.GEMINI_API_KEY) &&
      !contextStore.getSnapshot().preferences.onboardingCompleted
    if (needsOnboarding) {
      openSetupWindow('onboarding')
    }

    // Global emergency stop hotkey available in every mode
    const registered = globalShortcut.register('CommandOrControl+Shift+Space', () => {
      triggerEmergencyStop('hotkey')
    })
    if (!registered) {
      console.warn('[JARVIS] Failed to register global shortcut CommandOrControl+Shift+Space')
    }

    if (process.argv.includes('--smoke-test')) {
      win.webContents.once('did-finish-load', () => {
        const health = checkAssetHealth(geminiClient)
        const info = {
          alwaysOnTop: win.isAlwaysOnTop(),
          focusable: win.isFocusable(),
          bounds: win.getBounds(),
          shortcutRegistered: registered,
          health
        }
        console.log('[JARVIS_SMOKE_OK]', JSON.stringify(info))
        setTimeout(() => app.quit(), 400)
      })
      win.webContents.once('did-fail-load', (_e, code, desc) => {
        console.error('[JARVIS_SMOKE_FAIL]', code, desc)
        app.exit(1)
      })
    }
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    closeSetupWindow()
    windowWatcher?.stop()
    speechSidecar?.stop()
    contextStore?.close()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
