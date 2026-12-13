import { z } from 'zod'
import { validateSafeHttpUrl } from '../execution/pathGuard'
import type { ToolDefinition } from './types'

export const getActiveWindowTool: ToolDefinition<Record<string, never>> = {
  name: 'get_active_window',
  description: 'Inspect the currently focused application and window title.',
  permissionLevel: 1,
  inputSchema: z.object({}),
  async execute(_args, deps) {
    const info = deps.getActiveWindowInfo()
    return {
      ok: true,
      message: `Active window: ${info.appName} — ${info.windowTitle}`,
      data: info
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const openApplicationTool: ToolDefinition<{ appName: string }> = {
  name: 'open_application',
  description:
    'Launch or focus any Windows desktop or Office 365 application (e.g. Word, Microsoft Word, Excel, PowerPoint, Outlook, Teams, OneNote, Word Web, Excel Web, Chrome, Edge, Notepad, Calculator, File Explorer, VS Code).',
  permissionLevel: 2,
  inputSchema: z.object({ appName: z.string().min(1).max(80) }),
  async execute(args, deps) {
    const res = await deps.driver.switchApp(args.appName)
    if (!res.ok) {
      return { ok: false, message: res.error ?? `Could not open ${args.appName}` }
    }
    return {
      ok: true,
      message: `Opened ${args.appName}`,
      data: { appName: args.appName }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const closeApplicationTool: ToolDefinition<{ appName: string }> = {
  name: 'close_application',
  description:
    'Gracefully close an open external Windows / Office 365 application window (e.g. Word, Excel, PowerPoint, Chrome, Edge, Notepad, Outlook). Never closes JARVIS itself.',
  permissionLevel: 3,
  inputSchema: z.object({ appName: z.string().min(1).max(80) }),
  async execute(args, deps) {
    const res = await deps.driver.closeApp(args.appName)
    if (!res.ok) {
      return { ok: false, message: res.error ?? `Could not close ${args.appName}` }
    }
    return {
      ok: true,
      message: `Closed ${args.appName}`,
      data: { appName: args.appName }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const keyboardShortcutTool: ToolDefinition<{ keys: string[]; repeat?: number }> = {
  name: 'keyboard_shortcut',
  description: 'Execute a validated keyboard shortcut in the currently active window.',
  permissionLevel: 3,
  inputSchema: z.object({
    keys: z.array(z.string().min(1)).min(1).max(4),
    repeat: z.number().int().min(1).max(20).optional()
  }),
  async execute(args, deps) {
    const count = args.repeat ?? 1
    for (let i = 0; i < count; i++) {
      await deps.driver.pressShortcut(args.keys)
    }
    return {
      ok: true,
      message: `Executed shortcut ${args.keys.join('+')} (${count}x).`,
      data: { keys: args.keys, repeat: count }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const openUrlTool: ToolDefinition<{ url: string }> = {
  name: 'open_url',
  description: 'Open an HTTP/HTTPS web URL in the user default browser.',
  permissionLevel: 2,
  inputSchema: z.object({ url: z.string().min(1).max(500) }),
  async execute(args, deps) {
    const check = validateSafeHttpUrl(args.url)
    if (!check.valid || !check.url) {
      return { ok: false, message: check.reason ?? 'Invalid URL' }
    }
    await deps.openExternalUrl(check.url)
    return {
      ok: true,
      message: `Opened URL ${check.url}.`,
      data: { url: check.url }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}
