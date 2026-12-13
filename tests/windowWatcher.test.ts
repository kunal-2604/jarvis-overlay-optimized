import { describe, expect, it } from 'vitest'
import { resolveProfileId } from '../electron/main/windowWatcher'

describe('resolveProfileId', () => {
  it('detects Office desktop apps', () => {
    expect(resolveProfileId('WINWORD.EXE', 'Report.docx - Word')).toBe('word')
    expect(resolveProfileId('EXCEL.EXE', 'Budget.xlsx - Excel')).toBe('excel')
    expect(resolveProfileId('POWERPNT.EXE', 'Pitch.pptx - PowerPoint')).toBe('powerpoint')
  })

  it('detects Google Docs and Word for the Web inside browsers', () => {
    expect(resolveProfileId('chrome.exe', 'Project Notes - Google Docs')).toBe('gdocs')
    expect(resolveProfileId('msedge.exe', 'Resume.docx - Microsoft Word')).toBe('word_web')
    expect(resolveProfileId('chrome.exe', 'Wikipedia - Chromium')).toBe('browser')
  })

  it('falls back to generic for other apps', () => {
    expect(resolveProfileId('notepad.exe', 'Untitled - Notepad')).toBe('generic')
  })
})
