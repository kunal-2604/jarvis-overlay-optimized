import type { AppProfile } from './types'

export const genericProfile: AppProfile = {
  id: 'generic',
  displayName: 'Desktop App',
  geminiHint:
    'User is in a general desktop application. Use universal actions: UNDO, COPY, PASTE, SELECT_ALL, ENTER, SCROLL_DOWN, SCROLL_UP, or INSERT_TEXT.',
  actions: [
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo last action',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'COPY',
      label: 'Copy',
      icon: '📋',
      description: 'Copy selection',
      shortcut: { win32: ['Control', 'C'], darwin: ['Meta', 'C'] }
    },
    {
      id: 'PASTE',
      label: 'Paste',
      icon: '📥',
      description: 'Paste clipboard',
      shortcut: { win32: ['Control', 'V'], darwin: ['Meta', 'V'] }
    },
    {
      id: 'SELECT_ALL',
      label: 'Select All',
      icon: '⬚',
      description: 'Select all content',
      shortcut: { win32: ['Control', 'A'], darwin: ['Meta', 'A'] }
    },
    {
      id: 'ENTER',
      label: 'Enter',
      icon: '↵',
      description: 'Press Enter / New line',
      shortcut: { win32: ['Enter'], darwin: ['Enter'] }
    },
    {
      id: 'SAVE',
      label: 'Save',
      icon: '💾',
      description: 'Save current file',
      shortcut: { win32: ['Control', 'S'], darwin: ['Meta', 'S'] }
    },
    {
      id: 'SCROLL_DOWN',
      label: 'Scroll ↓',
      icon: '⬇',
      description: 'Scroll down',
      action: { type: 'SCROLL', direction: 'down', amount: 'page' }
    },
    {
      id: 'SCROLL_UP',
      label: 'Scroll ↑',
      icon: '⬆',
      description: 'Scroll up',
      action: { type: 'SCROLL', direction: 'up', amount: 'page' }
    }
  ]
}
