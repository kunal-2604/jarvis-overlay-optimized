import type { AssistAction, ProfileId } from '../src/core/types'

export type PlatformKey = 'win32' | 'darwin' | 'linux'

export interface ProfileShortcutMap {
  win32: string[]
  darwin: string[]
  linux?: string[]
}

export interface ProfileAction {
  id: string
  label: string
  icon: string
  description: string
  shortcut?: ProfileShortcutMap
  action?: AssistAction
}

export interface AppProfile {
  id: ProfileId
  displayName: string
  geminiHint: string
  actions: ProfileAction[]
}

export function resolveShortcutForPlatform(
  map: ProfileShortcutMap,
  platform = 'win32'
): string[] {
  if (platform === 'darwin') return map.darwin
  if (platform === 'linux' && map.linux) return map.linux
  return map.win32
}
