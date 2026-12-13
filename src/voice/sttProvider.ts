import type { Mode } from '../core/types'

export interface SpeechTranscriptPayload {
  text: string
  isFinal: boolean
  confidence?: number
}

export interface SttCallbacks {
  onTranscript: (payload: SpeechTranscriptPayload) => void
  onStatus: (status: string) => void
  onError: (error: string) => void
}

export interface SttProvider {
  readonly name: string
  isSupported(): boolean
  start(callbacks: SttCallbacks): Promise<void>
  stop(): Promise<void>
  syncMode?(mode: Mode): void
}

export class LocalWhisperSttProvider implements SttProvider {
  readonly name = 'Local Whisper (Silero VAD)'
  private unsubTranscript: (() => void) | null = null
  private unsubStatus: (() => void) | null = null
  private unsubError: (() => void) | null = null
  private epoch = 0

  isSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.assistAPI?.startSpeech === 'function'
  }

  async start(callbacks: SttCallbacks): Promise<void> {
    const myEpoch = ++this.epoch
    this.cleanupListeners()
    this.unsubTranscript = window.assistAPI.onSpeechTranscript((payload) => {
      if (this.epoch === myEpoch) callbacks.onTranscript(payload)
    })
    this.unsubStatus = window.assistAPI.onSpeechStatus((status) => {
      if (this.epoch === myEpoch) callbacks.onStatus(status)
    })
    this.unsubError = window.assistAPI.onSpeechError((error) => {
      if (this.epoch === myEpoch) callbacks.onError(error)
    })

    const res = await window.assistAPI.startSpeech()
    if (this.epoch === myEpoch && !res.ok) {
      callbacks.onError(res.error ?? 'Could not start speech recognition')
    }
  }

  syncMode(mode: Mode): void {
    window.assistAPI.setSpeechMode(mode)
  }

  async stop(): Promise<void> {
    ++this.epoch
    this.cleanupListeners()
    await window.assistAPI.stopSpeech()
  }

  private cleanupListeners(): void {
    this.unsubTranscript?.()
    this.unsubStatus?.()
    this.unsubError?.()
    this.unsubTranscript = null
    this.unsubStatus = null
    this.unsubError = null
  }
}
