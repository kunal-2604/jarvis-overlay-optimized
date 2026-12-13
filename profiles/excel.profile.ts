import type { AppProfile } from './types'

export const excelProfile: AppProfile = {
  id: 'excel',
  displayName: 'Microsoft Excel',
  geminiHint:
    'User is in Microsoft Excel. Support cell navigation (TAB, ENTER, ARROW_DOWN, ARROW_RIGHT), AUTOSUM, BOLD, UNDO, SAVE, and inserting values or formulas.',
  actions: [
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo last cell edit',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'ENTER_CELL',
      label: 'Confirm',
      icon: '↵',
      description: 'Confirm cell and move down',
      shortcut: { win32: ['Enter'], darwin: ['Enter'] }
    },
    {
      id: 'NEXT_CELL',
      label: 'Next Cell',
      icon: '⇥',
      description: 'Move to next cell right',
      shortcut: { win32: ['Tab'], darwin: ['Tab'] }
    },
    {
      id: 'AUTOSUM',
      label: 'AutoSum',
      icon: 'Σ',
      description: 'Insert SUM formula',
      shortcut: { win32: ['Alt', 'Equal'], darwin: ['Meta', 'Shift', 'T'] }
    },
    {
      id: 'BOLD',
      label: 'Bold',
      icon: 'B',
      description: 'Bold cell text',
      shortcut: { win32: ['Control', 'B'], darwin: ['Meta', 'B'] }
    },
    {
      id: 'SAVE',
      label: 'Save',
      icon: '💾',
      description: 'Save workbook',
      shortcut: { win32: ['Control', 'S'], darwin: ['Meta', 'S'] }
    },
    {
      id: 'COPY',
      label: 'Copy',
      icon: '📋',
      description: 'Copy cell',
      shortcut: { win32: ['Control', 'C'], darwin: ['Meta', 'C'] }
    },
    {
      id: 'PASTE',
      label: 'Paste',
      icon: '📥',
      description: 'Paste into cell',
      shortcut: { win32: ['Control', 'V'], darwin: ['Meta', 'V'] }
    },
    {
      id: 'NEW_WORKBOOK',
      label: 'New Book',
      icon: '📊',
      description: 'Create new blank workbook',
      shortcut: { win32: ['Control', 'N'], darwin: ['Meta', 'N'] }
    },
    {
      id: 'NEW_SHEET',
      label: 'New Sheet',
      icon: '➕',
      description: 'Insert new worksheet',
      shortcut: { win32: ['Shift', 'F11'], darwin: ['Shift', 'F11'] }
    },
    {
      id: 'FILTER_TOGGLE',
      label: 'Filter',
      icon: '⏷',
      description: 'Toggle AutoFilter',
      shortcut: { win32: ['Control', 'Shift', 'L'], darwin: ['Meta', 'Shift', 'F'] }
    },
    {
      id: 'FORMAT_CURRENCY',
      label: 'Currency',
      icon: '$',
      description: 'Apply currency format',
      shortcut: { win32: ['Control', 'Shift', '4'], darwin: ['Control', 'Shift', '4'] }
    },
    {
      id: 'FORMAT_PERCENT',
      label: 'Percent',
      icon: '%',
      description: 'Apply percentage format',
      shortcut: { win32: ['Control', 'Shift', '5'], darwin: ['Control', 'Shift', '5'] }
    },
    {
      id: 'INSERT_CHART',
      label: 'Chart',
      icon: '📈',
      description: 'Insert quick chart',
      shortcut: { win32: ['Alt', 'F1'], darwin: ['Alt', 'F1'] }
    },
    {
      id: 'NEXT_SHEET',
      label: 'Sheet →',
      icon: '📄',
      description: 'Switch to next worksheet',
      shortcut: { win32: ['Control', 'PageDown'], darwin: ['Control', 'PageDown'] }
    },
    {
      id: 'PREV_SHEET',
      label: '← Sheet',
      icon: '📄',
      description: 'Switch to previous worksheet',
      shortcut: { win32: ['Control', 'PageUp'], darwin: ['Control', 'PageUp'] }
    }
  ]
}
