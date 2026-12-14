import { app, BrowserWindow, screen, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'

function resolveWindowIconPath(): string | undefined {
  const fileName = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const candidate = app.isPackaged
    ? join(process.resourcesPath, 'assets', 'icons', fileName)
    : join(app.getAppPath(), 'assets', 'icons', fileName)
  return existsSync(candidate) ? candidate : undefined
}

let overlayWindow: BrowserWindow | null = null
let setupWindow: BrowserWindow | null = null
let setupWindowMode: 'onboarding' | 'settings' | null = null

export function getOverlayWindow(): BrowserWindow | null {
  return overlayWindow
}

export function setOverlayIgnoreMouse(ignore: boolean): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  if (ignore) {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  } else {
    overlayWindow.setIgnoreMouseEvents(false)
  }
}

export function closeSetupWindow(): void {
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.close()
  }
  setupWindow = null
  setupWindowMode = null
}

export function openSetupWindow(mode: 'onboarding' | 'settings'): BrowserWindow {
  if (setupWindow && !setupWindow.isDestroyed()) {
    if (setupWindowMode !== mode) {
      setupWindowMode = mode
      if (process.env.ELECTRON_RENDERER_URL) {
        const base = process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '')
        void setupWindow.loadURL(`${base}/?setup=${mode}`)
      } else {
        void setupWindow.loadFile(join(__dirname, '../renderer/index.html'), {
          search: `setup=${mode}`
        })
      }
    }
    if (setupWindow.isMinimized()) setupWindow.restore()
    setupWindow.show()
    setupWindow.focus()
    return setupWindow
  }

  setupWindowMode = mode
  const win = new BrowserWindow({
    width: 440,
    height: 360,
    title: 'JARVIS Setup',
    icon: resolveWindowIconPath(),
    backgroundColor: '#0b0e15',
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    center: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    focusable: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show()
      win.focus()
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    const base = process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '')
    void win.loadURL(`${base}/?setup=${mode}`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      search: `setup=${mode}`
    })
  }

  win.on('closed', () => {
    setupWindow = null
    setupWindowMode = null
  })

  setupWindow = win
  return win
}

export function createOverlayWindow(): BrowserWindow {
  const primaryDisplay = screen.getPrimaryDisplay()
  const { x, y, width, height } = primaryDisplay.bounds

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    icon: resolveWindowIconPath(),
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false, // CRITICAL: Clicking HUD never steals focus from Word/Browser
    hasShadow: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  // Highest practical z-order so HUD floats over Office & Fullscreen Browser
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  // Click-through everywhere by default; interactive panels temporarily disable this on hover
  win.setIgnoreMouseEvents(true, { forward: true })

  win.once('ready-to-show', () => {
    win.showInactive()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Keep overlay aligned if display resolution or taskbar/DPI metrics change
  const syncBounds = () => {
    if (win.isDestroyed()) return
    const display = screen.getPrimaryDisplay()
    win.setBounds(display.bounds)
  }
  screen.on('display-metrics-changed', syncBounds)

  win.on('closed', () => {
    screen.removeListener('display-metrics-changed', syncBounds)
    overlayWindow = null
  })

  overlayWindow = win
  return win
}
