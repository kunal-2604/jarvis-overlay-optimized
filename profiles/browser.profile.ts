import type { AppProfile } from './types'

export const browserProfile: AppProfile = {
  id: 'browser',
  displayName: 'Web Browser',
  geminiHint:
    'User is browsing a website. Prefer SCROLL_DOWN, SCROLL_UP, BACK, FORWARD, NEXT_TAB, PREV_TAB, NEW_TAB, FIND, COPY, PASTE, and INSERT_TEXT into focused fields.',
  actions: [
    {
      id: 'SCROLL_DOWN',
      label: 'Scroll ↓',
      icon: '⬇',
      description: 'Scroll page down',
      action: { type: 'SCROLL', direction: 'down', amount: 'page' }
    },
    {
      id: 'SCROLL_UP',
      label: 'Scroll ↑',
      icon: '⬆',
      description: 'Scroll page up',
      action: { type: 'SCROLL', direction: 'up', amount: 'page' }
    },
    {
      id: 'BACK',
      label: 'Back',
      icon: '⬅',
      description: 'Navigate back',
      shortcut: { win32: ['Alt', 'Left'], darwin: ['Meta', 'LeftBracket'] }
    },
    {
      id: 'FORWARD',
      label: 'Forward',
      icon: '➡',
      description: 'Navigate forward',
      shortcut: { win32: ['Alt', 'Right'], darwin: ['Meta', 'RightBracket'] }
    },
    {
      id: 'NEXT_TAB',
      label: 'Next Tab',
      icon: '⇥',
      description: 'Switch to next tab',
      shortcut: { win32: ['Control', 'Tab'], darwin: ['Control', 'Tab'] }
    },
    {
      id: 'PREV_TAB',
      label: 'Prev Tab',
      icon: '⇤',
      description: 'Switch to previous tab',
      shortcut: { win32: ['Control', 'Shift', 'Tab'], darwin: ['Control', 'Shift', 'Tab'] }
    },
    {
      id: 'NEW_TAB',
      label: 'New Tab',
      icon: '➕',
      description: 'Open new browser tab',
      shortcut: { win32: ['Control', 'T'], darwin: ['Meta', 'T'] }
    },
    {
      id: 'FIND',
      label: 'Find',
      icon: '🔍',
      description: 'Find on page',
      shortcut: { win32: ['Control', 'F'], darwin: ['Meta', 'F'] }
    },
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'PASTE',
      label: 'Paste',
      icon: '📥',
      description: 'Paste',
      shortcut: { win32: ['Control', 'V'], darwin: ['Meta', 'V'] }
    }
  ]
}

export const gdocsProfile: AppProfile = {
  id: 'gdocs',
  displayName: 'Google Docs',
  geminiHint:
    'User is editing a Google Docs document in the browser. Prefer formatting shortcuts (BOLD, ITALIC, UNDERLINE, BULLET_LIST, UNDO, COPY, PASTE) and INSERT_TEXT.',
  actions: [
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo edit',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'BOLD',
      label: 'Bold',
      icon: 'B',
      description: 'Toggle bold',
      shortcut: { win32: ['Control', 'B'], darwin: ['Meta', 'B'] }
    },
    {
      id: 'ITALIC',
      label: 'Italic',
      icon: 'I',
      description: 'Toggle italic',
      shortcut: { win32: ['Control', 'I'], darwin: ['Meta', 'I'] }
    },
    {
      id: 'UNDERLINE',
      label: 'Underline',
      icon: 'U',
      description: 'Toggle underline',
      shortcut: { win32: ['Control', 'U'], darwin: ['Meta', 'U'] }
    },
    {
      id: 'BULLET_LIST',
      label: 'Bullets',
      icon: '•',
      description: 'Toggle bulleted list',
      shortcut: { win32: ['Control', 'Shift', 'Num8'], darwin: ['Meta', 'Shift', 'Num8'] }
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
      id: 'SCROLL_DOWN',
      label: 'Scroll ↓',
      icon: '⬇',
      description: 'Scroll document down',
      action: { type: 'SCROLL', direction: 'down', amount: 'page' }
    },
    {
      id: 'SCROLL_UP',
      label: 'Scroll ↑',
      icon: '⬆',
      description: 'Scroll document up',
      action: { type: 'SCROLL', direction: 'up', amount: 'page' }
    }
  ]
}

export const wordWebProfile: AppProfile = {
  id: 'word_web',
  displayName: 'Word for the Web',
  geminiHint:
    'User is editing a Word document in the browser. Prefer formatting shortcuts (BOLD, ITALIC, UNDERLINE, UNDO, COPY, PASTE) and INSERT_TEXT.',
  actions: [
    ...gdocsProfile.actions
  ]
}
