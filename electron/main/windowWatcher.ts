import type { ActiveAppContext, ProfileId } from '../../src/core/types'

const BROWSER_NAMES = ['chrome', 'msedge', 'firefox', 'brave', 'opera', 'safari', 'arc', 'vivaldi']

export function resolveProfileId(appName: string, windowTitle: string, url?: string): ProfileId {
  const app = appName.toLowerCase()
  const title = windowTitle.toLowerCase()
  const urlLower = (url ?? '').toLowerCase()

  if (app.includes('winword') || app.includes('microsoft word')) {
    return 'word'
  }
  if (app.includes('excel') || app.includes('microsoft excel')) {
    return 'excel'
  }
  if (app.includes('powerpnt') || app.includes('powerpoint')) {
    return 'powerpoint'
  }

  const isBrowser = BROWSER_NAMES.some((b) => app.includes(b))
  if (isBrowser) {
    if (title.includes('google docs') || urlLower.includes('docs.google.com/document')) {
      return 'gdocs'
    }
    if (
      title.includes('microsoft word') ||
      title.includes(' - word') ||
      urlLower.includes('word.office') ||
      urlLower.includes('onedrive.live.com/edit')
    ) {
      return 'word_web'
    }
    return 'browser'
  }

  return 'generic'
}

export class WindowWatcher {
  private timer: NodeJS.Timeout | null = null
  private lastContext: ActiveAppContext = {
    profileId: 'generic',
    appName: 'Desktop',
    windowTitle: '',
    processId: 0,
    isSelfOverlay: false
  }
  private polling = false

  constructor(
    private readonly onChange: (context: ActiveAppContext) => void,
    private readonly intervalMs = 400
  ) {}

  getCurrentContext(): ActiveAppContext {
    return this.lastContext
  }

  start(): void {
    if (this.timer) return
    void this.pollOnce()
    this.timer = setInterval(() => {
      void this.pollOnce()
    }, this.intervalMs)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.polling) return
    this.polling = true
    try {
      const { activeWindow } = await import('get-windows')
      const win = await activeWindow({
        accessibilityPermission: false,
        screenRecordingPermission: false
      })
      if (!win) return

      const appName = win.owner?.name ?? 'Unknown'
      const windowTitle = win.title ?? ''
      const processId = win.owner?.processId ?? 0

      // Ignore our own overlay/setup windows so target app context remains stable
      if (
        processId === process.pid ||
        windowTitle === 'JARVIS' ||
        windowTitle === 'JARVIS Setup' ||
        windowTitle === 'JARVIS Assistive Overlay'
      ) {
        return
      }

      const url = 'url' in win ? win.url : undefined
      const profileId = resolveProfileId(appName, windowTitle, url)

      const next: ActiveAppContext = {
        profileId,
        appName,
        windowTitle,
        processId,
        isSelfOverlay: false
      }

      if (
        next.profileId !== this.lastContext.profileId ||
        next.appName !== this.lastContext.appName ||
        next.windowTitle !== this.lastContext.windowTitle
      ) {
        this.lastContext = next
        this.onChange(next)
      }
    } catch {
      // Transient OS focus transitions (e.g. UAC, lock screen) are safely ignored
    } finally {
      this.polling = false
    }
  }
}
