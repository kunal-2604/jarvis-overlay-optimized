import type { AppProfile } from './types'

export const powerpointProfile: AppProfile = {
  id: 'powerpoint',
  displayName: 'Microsoft PowerPoint',
  geminiHint:
    'User is in Microsoft PowerPoint. Prefer slide actions (NEW_SLIDE, NEXT_SLIDE, PREV_SLIDE, START_PRESENTATION, EXIT_PRESENTATION, BOLD, UNDO, SAVE).',
  actions: [
    {
      id: 'NEW_SLIDE',
      label: 'New Slide',
      icon: '➕',
      description: 'Insert new slide',
      shortcut: { win32: ['Control', 'M'], darwin: ['Meta', 'Shift', 'N'] }
    },
    {
      id: 'NEW_PRESENTATION',
      label: 'New Deck',
      icon: '📽',
      description: 'Create blank presentation',
      shortcut: { win32: ['Control', 'N'], darwin: ['Meta', 'N'] }
    },
    {
      id: 'DUPLICATE_SLIDE',
      label: 'Dup Slide',
      icon: '⧉',
      description: 'Duplicate active slide',
      shortcut: { win32: ['Control', 'D'], darwin: ['Meta', 'D'] }
    },
    {
      id: 'START_CURRENT_SLIDE',
      label: 'From Here',
      icon: '▶',
      description: 'Present from current slide',
      shortcut: { win32: ['Shift', 'F5'], darwin: ['Meta', 'Enter'] }
    },
    {
      id: 'NEXT_SLIDE',
      label: 'Next Slide',
      icon: '➡',
      description: 'Advance to next slide',
      shortcut: { win32: ['PageDown'], darwin: ['PageDown'] }
    },
    {
      id: 'PREV_SLIDE',
      label: 'Prev Slide',
      icon: '⬅',
      description: 'Go to previous slide',
      shortcut: { win32: ['PageUp'], darwin: ['PageUp'] }
    },
    {
      id: 'START_PRESENTATION',
      label: 'Present',
      icon: '▶',
      description: 'Start slideshow from beginning',
      shortcut: { win32: ['F5'], darwin: ['Meta', 'Shift', 'Enter'] }
    },
    {
      id: 'EXIT_PRESENTATION',
      label: 'End Show',
      icon: '⏹',
      description: 'Exit slideshow',
      shortcut: { win32: ['Escape'], darwin: ['Escape'] }
    },
    {
      id: 'BOLD',
      label: 'Bold',
      icon: 'B',
      description: 'Toggle bold text',
      shortcut: { win32: ['Control', 'B'], darwin: ['Meta', 'B'] }
    },
    {
      id: 'UNDO',
      label: 'Undo',
      icon: '↶',
      description: 'Undo edit',
      shortcut: { win32: ['Control', 'Z'], darwin: ['Meta', 'Z'] }
    },
    {
      id: 'SAVE',
      label: 'Save',
      icon: '💾',
      description: 'Save presentation',
      shortcut: { win32: ['Control', 'S'], darwin: ['Meta', 'S'] }
    }
  ]
}
