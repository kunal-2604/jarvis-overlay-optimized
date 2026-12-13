import { Button, Key, keyboard, mouse, Point } from '@nut-tree-fork/nut-js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { PlatformDriver } from './PlatformDriver'
import { SafeTextInjector } from './textInjector'

const execFileAsync = promisify(execFile)

const APP_PROCESS_HINTS: Record<string, string[]> = {
  word: ['winword', 'microsoft word'],
  'microsoft word': ['winword', 'microsoft word'],
  'ms word': ['winword', 'microsoft word'],
  excel: ['excel', 'microsoft excel'],
  'microsoft excel': ['excel', 'microsoft excel'],
  'ms excel': ['excel', 'microsoft excel'],
  powerpoint: ['powerpnt', 'powerpoint'],
  'microsoft powerpoint': ['powerpnt', 'powerpoint'],
  ppt: ['powerpnt', 'powerpoint'],
  chrome: ['chrome', 'google chrome'],
  'google chrome': ['chrome', 'google chrome'],
  edge: ['msedge', 'microsoft edge'],
  'microsoft edge': ['msedge', 'microsoft edge'],
  firefox: ['firefox'],
  notepad: ['notepad'],
  code: ['code', 'visual studio code'],
  'vs code': ['code', 'visual studio code'],
  vscode: ['code', 'visual studio code'],
  'visual studio code': ['code', 'visual studio code'],
  outlook: ['olk', 'outlook', 'microsoft outlook'],
  'microsoft outlook': ['olk', 'outlook', 'microsoft outlook'],
  onenote: ['onenote', 'microsoft onenote'],
  'microsoft onenote': ['onenote', 'microsoft onenote'],
  teams: ['ms-teams', 'teams', 'microsoft teams'],
  'microsoft teams': ['ms-teams', 'teams', 'microsoft teams'],
  calculator: ['calc', 'calculatorapp', 'applicationframehost'],
  calc: ['calc', 'calculatorapp', 'applicationframehost'],
  explorer: ['explorer'],
  'file explorer': ['explorer'],
  paint: ['mspaint'],
  terminal: ['windowsterminal', 'wt', 'cmd', 'powershell']
}

interface WinLaunchSpec {
  exes?: string[]
  officePaths?: string[]
  uris?: string[]
  startAppQueries?: string[]
}

const APP_LAUNCH_SPECS: Record<string, WinLaunchSpec> = {
  word: {
    exes: ['winword.exe'],
    officePaths: ['WINWORD.EXE'],
    startAppQueries: ['Word'],
    uris: ['ms-word:']
  },
  'microsoft word': {
    exes: ['winword.exe'],
    officePaths: ['WINWORD.EXE'],
    startAppQueries: ['Word'],
    uris: ['ms-word:']
  },
  'ms word': {
    exes: ['winword.exe'],
    officePaths: ['WINWORD.EXE'],
    startAppQueries: ['Word'],
    uris: ['ms-word:']
  },
  excel: {
    exes: ['excel.exe'],
    officePaths: ['EXCEL.EXE'],
    startAppQueries: ['Excel'],
    uris: ['ms-excel:']
  },
  'microsoft excel': {
    exes: ['excel.exe'],
    officePaths: ['EXCEL.EXE'],
    startAppQueries: ['Excel'],
    uris: ['ms-excel:']
  },
  'ms excel': {
    exes: ['excel.exe'],
    officePaths: ['EXCEL.EXE'],
    startAppQueries: ['Excel'],
    uris: ['ms-excel:']
  },
  powerpoint: {
    exes: ['powerpnt.exe'],
    officePaths: ['POWERPNT.EXE'],
    startAppQueries: ['PowerPoint'],
    uris: ['ms-powerpoint:']
  },
  'microsoft powerpoint': {
    exes: ['powerpnt.exe'],
    officePaths: ['POWERPNT.EXE'],
    startAppQueries: ['PowerPoint'],
    uris: ['ms-powerpoint:']
  },
  ppt: {
    exes: ['powerpnt.exe'],
    officePaths: ['POWERPNT.EXE'],
    startAppQueries: ['PowerPoint'],
    uris: ['ms-powerpoint:']
  },
  outlook: {
    exes: ['olk.exe', 'outlook.exe'],
    officePaths: ['OUTLOOK.EXE'],
    startAppQueries: ['Outlook']
  },
  'microsoft outlook': {
    exes: ['olk.exe', 'outlook.exe'],
    officePaths: ['OUTLOOK.EXE'],
    startAppQueries: ['Outlook']
  },
  onenote: {
    exes: ['onenote.exe'],
    officePaths: ['ONENOTE.EXE'],
    startAppQueries: ['OneNote'],
    uris: ['ms-onenote:']
  },
  'microsoft onenote': {
    exes: ['onenote.exe'],
    officePaths: ['ONENOTE.EXE'],
    startAppQueries: ['OneNote'],
    uris: ['ms-onenote:']
  },
  teams: {
    startAppQueries: ['Microsoft Teams', 'Teams'],
    uris: ['ms-teams:']
  },
  'microsoft teams': {
    startAppQueries: ['Microsoft Teams', 'Teams'],
    uris: ['ms-teams:']
  },
  'word web': { uris: ['https://word.cloud.microsoft/'] },
  'word online': { uris: ['https://word.cloud.microsoft/'] },
  'excel web': { uris: ['https://excel.cloud.microsoft/'] },
  'excel online': { uris: ['https://excel.cloud.microsoft/'] },
  'powerpoint web': { uris: ['https://powerpoint.cloud.microsoft/'] },
  'powerpoint online': { uris: ['https://powerpoint.cloud.microsoft/'] },
  chrome: { exes: ['chrome.exe'], startAppQueries: ['Google Chrome'] },
  'google chrome': { exes: ['chrome.exe'], startAppQueries: ['Google Chrome'] },
  edge: { exes: ['msedge.exe'], startAppQueries: ['Microsoft Edge'] },
  'microsoft edge': { exes: ['msedge.exe'], startAppQueries: ['Microsoft Edge'] },
  firefox: { exes: ['firefox.exe'], startAppQueries: ['Firefox'] },
  notepad: { exes: ['notepad.exe'] },
  calculator: { exes: ['calc.exe'], startAppQueries: ['Calculator'] },
  calc: { exes: ['calc.exe'], startAppQueries: ['Calculator'] },
  explorer: { exes: ['explorer.exe'] },
  'file explorer': { exes: ['explorer.exe'] },
  paint: { exes: ['mspaint.exe'] },
  code: { exes: ['code.exe'], startAppQueries: ['Visual Studio Code'] },
  'vs code': { exes: ['code.exe'], startAppQueries: ['Visual Studio Code'] },
  vscode: { exes: ['code.exe'], startAppQueries: ['Visual Studio Code'] },
  'visual studio code': { exes: ['code.exe'], startAppQueries: ['Visual Studio Code'] },
  settings: { uris: ['ms-settings:'] },
  'windows settings': { uris: ['ms-settings:'] },
  terminal: { exes: ['wt.exe', 'powershell.exe'] }
}

const KEY_ALIASES: Record<string, Key> = {
  control: Key.LeftControl,
  ctrl: Key.LeftControl,
  meta: Key.LeftCmd,
  cmd: Key.LeftCmd,
  command: Key.LeftCmd,
  win: Key.LeftWin,
  windows: Key.LeftWin,
  super: Key.LeftSuper,
  shift: Key.LeftShift,
  alt: Key.LeftAlt,
  option: Key.LeftAlt,
  enter: Key.Return,
  return: Key.Return,
  tab: Key.Tab,
  escape: Key.Escape,
  esc: Key.Escape,
  space: Key.Space,
  spacebar: Key.Space,
  backspace: Key.Backspace,
  delete: Key.Delete,
  del: Key.Delete,
  insert: Key.Insert,
  printscreen: Key.Print,
  capslock: Key.CapsLock,
  home: Key.Home,
  end: Key.End,
  pageup: Key.PageUp,
  pagedown: Key.PageDown,
  up: Key.Up,
  arrowup: Key.Up,
  down: Key.Down,
  arrowdown: Key.Down,
  left: Key.Left,
  arrowleft: Key.Left,
  right: Key.Right,
  arrowright: Key.Right,
  equal: Key.Equal,
  equals: Key.Equal,
  plus: Key.Add,
  minus: Key.Minus,
  period: Key.Period,
  comma: Key.Comma,
  semicolon: Key.Semicolon,
  quote: Key.Quote,
  grave: Key.Grave,
  slash: Key.Slash,
  backslash: Key.Backslash,
  leftbracket: Key.LeftBracket,
  rightbracket: Key.RightBracket,
  num0: Key.Num0,
  num1: Key.Num1,
  num2: Key.Num2,
  num3: Key.Num3,
  num4: Key.Num4,
  num5: Key.Num5,
  num6: Key.Num6,
  num7: Key.Num7,
  num8: Key.Num8,
  num9: Key.Num9,
  '0': Key.Num0,
  '1': Key.Num1,
  '2': Key.Num2,
  '3': Key.Num3,
  '4': Key.Num4,
  '5': Key.Num5,
  '6': Key.Num6,
  '7': Key.Num7,
  '8': Key.Num8,
  '9': Key.Num9
}

export function mapKeyName(raw: string): Key | null {
  const normalized = raw.trim().toLowerCase()
  if (normalized in KEY_ALIASES) {
    return KEY_ALIASES[normalized]
  }
  // Single letter A-Z or F1-F12 matching Key enum member name
  const upperFirst = raw.trim().charAt(0).toUpperCase() + raw.trim().slice(1)
  const enumVal = (Key as unknown as Record<string, Key | undefined>)[upperFirst]
  if (typeof enumVal === 'number') {
    return enumVal
  }
  return null
}

export class NutPlatformDriver implements PlatformDriver {
  private readonly textInjector: SafeTextInjector

  constructor() {
    mouse.config.autoDelayMs = 0
    keyboard.config.autoDelayMs = 10
    this.textInjector = new SafeTextInjector((keys) => this.pressShortcut(keys))
  }

  async moveMouse(x: number, y: number): Promise<void> {
    await mouse.setPosition(new Point(Math.round(x), Math.round(y)))
  }

  async click(button: 'left' | 'right' | 'double'): Promise<void> {
    if (button === 'right') {
      await mouse.rightClick()
      return
    }
    if (button === 'double') {
      await mouse.doubleClick(Button.LEFT)
      return
    }
    await mouse.leftClick()
  }

  async mouseDown(button: 'left' | 'right'): Promise<void> {
    await mouse.pressButton(button === 'right' ? Button.RIGHT : Button.LEFT)
  }

  async mouseUp(button: 'left' | 'right'): Promise<void> {
    await mouse.releaseButton(button === 'right' ? Button.RIGHT : Button.LEFT)
  }

  async scroll(dx: number, dy: number): Promise<void> {
    const absY = Math.round(Math.abs(dy))
    const absX = Math.round(Math.abs(dx))
    if (absY > 0) {
      if (dy > 0) await mouse.scrollUp(absY)
      else await mouse.scrollDown(absY)
    }
    if (absX > 0) {
      if (dx > 0) await mouse.scrollRight(absX)
      else await mouse.scrollLeft(absX)
    }
  }

  async pressShortcut(keys: string[]): Promise<void> {
    const mapped = keys.map(mapKeyName).filter((k): k is Key => k !== null)
    if (mapped.length === 0) {
      throw new Error(`No valid keys mapped from: ${keys.join('+')}`)
    }
    try {
      await keyboard.pressKey(...mapped)
    } finally {
      await keyboard.releaseKey(...mapped)
    }
  }

  async insertText(text: string): Promise<void> {
    await this.textInjector.inject(text)
  }

  async switchApp(appName: string): Promise<{ ok: boolean; error?: string }> {
    const normalizedName = appName
      .trim()
      .toLowerCase()
      .replace(
        /\b(document|documents|spreadsheet|workbook|presentation|slides|application|app|window|program|file)\b/g,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim()
    const query = normalizedName || appName.trim().toLowerCase()
    if (!query) return { ok: false, error: 'Empty app name' }

    const hints = APP_PROCESS_HINTS[query] ?? [query]
    const spec = APP_LAUNCH_SPECS[query]
    const exes = spec?.exes ?? []
    const officeCandidates = (spec?.officePaths ?? []).flatMap((name) => [
      `C:\\Program Files\\Microsoft Office\\root\\Office16\\${name}`,
      `C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\${name}`,
      `C:\\Program Files\\Microsoft Office\\Office16\\${name}`
    ])
    const startQueries = spec?.startAppQueries ?? [query]
    const uris = spec?.uris ?? []

    if (process.platform === 'win32') {
      const psList = (items: string[]) =>
        items.length === 0 ? '@()' : `@('${items.map((h) => h.replace(/'/g, "''")).join("','")}')`

      const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
}
"@
$targets = ${psList(hints)}
$exes = ${psList(exes)}
$officePaths = ${psList(officeCandidates)}
$startQueries = ${psList(startQueries)}
$uris = ${psList(uris)}

function Find-TargetWindow {
  $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 }
  return $procs | Where-Object {
    $pn = $_.ProcessName.ToLower()
    $wt = $_.MainWindowTitle.ToLower()
    foreach ($t in $targets) {
      if ($pn -like "*$t*" -or $wt -like "*$t*") { return $true }
    }
    return $false
  } | Select-Object -First 1
}

function Focus-Window($proc) {
  $h = $proc.MainWindowHandle
  if ([WinFocus]::IsIconic($h)) { [WinFocus]::ShowWindow($h, 9) | Out-Null }
  [WinFocus]::SetForegroundWindow($h) | Out-Null
}

$existing = Find-TargetWindow
if ($existing) {
  Focus-Window $existing
  Write-Output ("FOCUSED:" + $existing.ProcessName)
  exit 0
}

$launched = $false

foreach ($p in $officePaths) {
  if (Test-Path -LiteralPath $p) {
    try {
      Start-Process -FilePath $p
      $launched = $true
      break
    } catch {}
  }
}

if (-not $launched) {
  foreach ($exe in $exes) {
    try {
      Start-Process -FilePath $exe
      $launched = $true
      break
    } catch {}
  }
}

if (-not $launched -and (Get-Command Get-StartApps -ErrorAction SilentlyContinue)) {
  try {
    $allStartApps = Get-StartApps
    foreach ($sq in $startQueries) {
      $sa = $allStartApps | Where-Object { $_.Name -ieq $sq } | Select-Object -First 1
      if (-not $sa) {
        $sa = $allStartApps | Where-Object { $_.Name -like "*$sq*" } | Select-Object -First 1
      }
      if ($sa -and $sa.AppID) {
        Start-Process ("shell:AppsFolder\\" + $sa.AppID)
        $launched = $true
        break
      }
    }
  } catch {}
}

if (-not $launched) {
  foreach ($u in $uris) {
    try {
      Start-Process $u
      $launched = $true
      break
    } catch {}
  }
}

if (-not $launched) {
  Write-Output 'NOT_FOUND'
  exit 0
}

for ($i = 0; $i -lt 12; $i++) {
  Start-Sleep -Milliseconds 350
  $win = Find-TargetWindow
  if ($win) {
    Focus-Window $win
    Start-Sleep -Milliseconds 350
    Write-Output ("LAUNCHED:" + $win.ProcessName)
    exit 0
  }
}

Write-Output ("LAUNCHED:" + '${appName.replace(/'/g, "''")}')
`
      try {
        const encoded = Buffer.from(psScript, 'utf16le').toString('base64')
        const { stdout } = await execFileAsync('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-EncodedCommand',
          encoded
        ])
        const out = stdout.trim()
        if (out.startsWith('FOCUSED:') || out.startsWith('LAUNCHED:')) {
          return { ok: true }
        }
        return { ok: false, error: `Could not find or launch "${appName}" on Windows` }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }

    return { ok: false, error: `App launching/switching not implemented on ${process.platform}` }
  }

  async closeApp(appName: string): Promise<{ ok: boolean; error?: string }> {
    const normalizedName = appName
      .trim()
      .toLowerCase()
      .replace(
        /\b(document|documents|spreadsheet|workbook|presentation|slides|application|app|window|program|file)\b/g,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim()
    const query = normalizedName || appName.trim().toLowerCase()
    if (!query) return { ok: false, error: 'Empty app name' }

    // Safety guard: never terminate JARVIS overlay via closeApp tool
    if (query.includes('jarvis') || query.includes('assist-overlay')) {
      return { ok: false, error: 'Use explicit "quit jarvis" command to close JARVIS itself' }
    }

    const hints = APP_PROCESS_HINTS[query] ?? [query]
    if (process.platform === 'win32') {
      const patterns = hints.map((h) => h.replace(/'/g, "''")).join("','")
      const psScript = `
$selfPid = ${process.pid}
$targets = @('${patterns}')
$procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Id -ne $selfPid }
$matches = $procs | Where-Object {
  $pn = $_.ProcessName.ToLower()
  $wt = $_.MainWindowTitle.ToLower()
  if ($wt -like '*jarvis*' -or $wt -like '*antigravity*') { return $false }
  foreach ($t in $targets) {
    if ($pn -like "*$t*" -or $wt -like "*$t*") { return $true }
  }
  return $false
}
if (-not $matches) { Write-Output 'NOT_FOUND'; exit 0 }
$closedNames = @()
foreach ($m in $matches) {
  if ($m.CloseMainWindow()) {
    $closedNames += $m.ProcessName
  }
}
if ($closedNames.Count -gt 0) {
  Write-Output ("CLOSED:" + (($closedNames | Select-Object -Unique) -join ','))
} else {
  Write-Output 'CLOSE_DECLINED'
}
`
      try {
        const encoded = Buffer.from(psScript, 'utf16le').toString('base64')
        const { stdout } = await execFileAsync('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-EncodedCommand',
          encoded
        ])
        const out = stdout.trim()
        if (out.startsWith('CLOSED:')) {
          return { ok: true }
        }
        if (out === 'CLOSE_DECLINED') {
          return {
            ok: false,
            error: `"${appName}" window did not accept graceful close (save dialog may be open)`
          }
        }
        return { ok: false, error: `No open window found matching "${appName}"` }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }

    return { ok: false, error: `App closing not implemented on ${process.platform}` }
  }
}
