import { clipboard } from 'electron'
import type { PlatformDriver } from './PlatformDriver'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Clipboard-safe Unicode text injector.
 * Preserves existing clipboard text, pastes via OS shortcut so Unicode/Hindi/emoji work
 * identically in Word, Excel, PowerPoint, and Google Docs, then restores clipboard.
 */
export class SafeTextInjector {
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private readonly pressShortcut: PlatformDriver['pressShortcut'],
    private readonly restoreDelayMs = 90
  ) {}

  inject(text: string): Promise<void> {
    if (!text) return Promise.resolve()

    const job = this.queue.then(async () => {
      const previousText = await clipboard.readText()
      try {
        await clipboard.writeText(text)
        const pasteShortcut = process.platform === 'darwin' ? ['Meta', 'V'] : ['Control', 'V']
        await this.pressShortcut(pasteShortcut)
        await sleep(this.restoreDelayMs)
      } finally {
        await clipboard.writeText(previousText)
      }
    })

    // Keep queue alive even if one injection fails
    this.queue = job.catch(() => {})
    return job
  }
}
