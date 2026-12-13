import type { AppProfile } from './types'

export const wordProfile: AppProfile = {
  id: 'word',
  displayName: 'Microsoft Word',
  geminiHint:
    'User is editing a Microsoft Word document. Prefer formatting shortcuts (BOLD, ITALIC, UNDERLINE, UNDO, SAVE, ALIGN_LEFT, ALIGN_CENTER, BULLET_LIST) and INSERT_TEXT for paragraphs.',
  actions: [
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo last edit',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'REDO',
      label: 'Redo',
      icon: '↷',
      description: 'Redo last undone edit',
      shortcut: { win32: ['Control', 'Y'], darwin: ['Meta', 'Shift', 'Z'] }
    },
    {
      id: 'BOLD',
      label: 'Bold',
      icon: 'B',
      description: 'Toggle bold formatting',
      shortcut: { win32: ['Control', 'B'], darwin: ['Meta', 'B'] }
    },
    {
      id: 'ITALIC',
      label: 'Italic',
      icon: 'I',
      description: 'Toggle italic formatting',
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
      id: 'SAVE',
      label: 'Save',
      icon: '💾',
      description: 'Save document',
      shortcut: { win32: ['Control', 'S'], darwin: ['Meta', 'S'] }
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
      id: 'FONT_INCREASE',
      label: 'Size +',
      icon: 'A+',
      description: 'Increase font size',
      shortcut: { win32: ['Control', 'Shift', 'Period'], darwin: ['Meta', 'Shift', 'Period'] }
    },
    {
      id: 'FONT_DECREASE',
      label: 'Size -',
      icon: 'A-',
      description: 'Decrease font size',
      shortcut: { win32: ['Control', 'Shift', 'Comma'], darwin: ['Meta', 'Shift', 'Comma'] }
    },
    {
      id: 'BULLET_LIST',
      label: 'Bullets',
      icon: '•',
      description: 'Toggle bulleted list',
      shortcut: { win32: ['Control', 'Shift', 'L'], darwin: ['Meta', 'Shift', 'L'] }
    },
    {
      id: 'ALIGN_CENTER',
      label: 'Center',
      icon: '≡',
      description: 'Center align paragraph',
      shortcut: { win32: ['Control', 'E'], darwin: ['Meta', 'E'] }
    },
    {
      id: 'ALIGN_LEFT',
      label: 'Left',
      icon: '⫷',
      description: 'Left align paragraph',
      shortcut: { win32: ['Control', 'L'], darwin: ['Meta', 'L'] }
    },
    {
      id: 'NEW_DOCUMENT',
      label: 'New Doc',
      icon: '📄',
      description: 'Create new blank document',
      shortcut: { win32: ['Control', 'N'], darwin: ['Meta', 'N'] }
    },
    {
      id: 'CLOSE_DOCUMENT',
      label: 'Close Doc',
      icon: '✕',
      description: 'Close active document tab',
      shortcut: { win32: ['Control', 'W'], darwin: ['Meta', 'W'] }
    },
    {
      id: 'SAVE_AS',
      label: 'Save As',
      icon: '💾',
      description: 'Save document as...',
      shortcut: { win32: ['F12'], darwin: ['Meta', 'Shift', 'S'] }
    },
    {
      id: 'PRINT',
      label: 'Print',
      icon: '🖨',
      description: 'Print document',
      shortcut: { win32: ['Control', 'P'], darwin: ['Meta', 'P'] }
    },
    {
      id: 'HEADING_1',
      label: 'H1',
      icon: 'H1',
      description: 'Apply Heading 1 style',
      shortcut: { win32: ['Control', 'Alt', '1'], darwin: ['Meta', 'Alt', '1'] }
    },
    {
      id: 'HEADING_2',
      label: 'H2',
      icon: 'H2',
      description: 'Apply Heading 2 style',
      shortcut: { win32: ['Control', 'Alt', '2'], darwin: ['Meta', 'Alt', '2'] }
    },
    {
      id: 'PAGE_BREAK',
      label: 'Page Break',
      icon: '⏎',
      description: 'Insert page break',
      shortcut: { win32: ['Control', 'Enter'], darwin: ['Meta', 'Enter'] }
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
