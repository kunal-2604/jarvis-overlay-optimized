import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Mode } from '../../../src/core/types'
import { WhisperSpeechSidecar } from './whisperSidecar'
import type { SpeechSidecarCallbacks } from './winSpeechSidecar'

function resolveMoonshineScriptPath(): string {
  const candidates = [
    join(app.getAppPath(), 'electron', 'main', 'voice', 'moonshineSidecar.py'),
    join(__dirname, '../../electron/main/voice/moonshineSidecar.py'),
    join(process.resourcesPath, 'electron', 'main', 'voice', 'moonshineSidecar.py')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return candidates[0]
}

/**
 * Primary ultra-low-latency streaming Speech-to-Text engine using Moonshine Voice (ONNX CPU).
 * Streams partial captions every ~350 ms and emits final lines without Whisper's 30s padding lag.
 * Falls back to WhisperSpeechSidecar if Moonshine is unavailable.
 */
export class MoonshineSpeechSidecar {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private fallback: WhisperSpeechSidecar | null = null
  private currentMode: Mode = 'PAUSED'
  private language: 'en' | 'hi' | 'hinglish' = 'en'
  private currentStatus: string = 'stopped'

  constructor(private readonly callbacks: SpeechSidecarCallbacks) {}

  isRunning(): boolean {
    return (this.proc !== null && !this.proc.killed) || Boolean(this.fallback?.isRunning())
  }

  setMode(mode: Mode): void {
    this.currentMode = mode
    this.fallback?.setMode(mode)
  }

  setLanguage(language: 'en' | 'hi' | 'hinglish'): void {
    this.language = language
    this.fallback?.setLanguage(language)
  }

  start(): { ok: boolean; error?: string } {
    if (this.isRunning()) {
      this.callbacks.onStatus(this.currentStatus === 'stopped' ? 'listening' : this.currentStatus)
      return { ok: true }
    }

    // Moonshine small-streaming-en is English-only; use multilingual faster-whisper for Hindi/Hinglish
    if (this.language !== 'en') {
      return this.startFallback(`Multilingual mode (${this.language})`)
    }

    const scriptPath = resolveMoonshineScriptPath()
    if (!existsSync(scriptPath)) {
      return this.startFallback(`Missing ${scriptPath}`)
    }

    try {
      const pythonBin = process.platform === 'win32' ? 'python' : 'python3'
      const proc = spawn(pythonBin, ['-u', scriptPath], {
        windowsHide: true
      })
      this.proc = proc

      let receivedListening = false

      proc.stdout.on('data', (chunk: Buffer) => {
        if (this.proc !== proc) return
        this.buffer += chunk.toString('utf8')
        const lines = this.buffer.split(/\r?\n/)
        this.buffer = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          try {
            const msg = JSON.parse(trimmed) as {
              type: 'final' | 'interim' | 'status' | 'error'
              text?: string
              status?: string
              message?: string
            }
            if ((msg.type === 'final' || msg.type === 'interim') && msg.text) {
              this.callbacks.onTranscript({
                text: msg.text,
                isFinal: msg.type === 'final'
              })
            } else if (msg.type === 'status' && msg.status) {
              this.currentStatus = msg.status
              if (msg.status === 'listening') receivedListening = true
              this.callbacks.onStatus(msg.status)
            } else if (msg.type === 'error' && msg.message) {
              if (!receivedListening) {
                this.stop()
                this.startFallback(msg.message)
              } else {
                this.callbacks.onError(msg.message)
              }
            }
          } catch {
            // Ignore non-JSON lines
          }
        }
      })

      proc.stderr.on('data', (chunk: Buffer) => {
        if (this.proc !== proc) return
        const msg = chunk.toString('utf8').trim()
        if (msg) console.warn('[MoonshineSidecar]', msg)
      })

      proc.on('error', (err) => {
        if (this.proc !== proc) return
        this.proc = null
        if (!receivedListening) {
          this.startFallback(err.message)
        } else {
          this.callbacks.onError(err.message)
        }
      })

      proc.on('exit', (code) => {
        if (this.proc !== proc) return
        this.proc = null
        this.currentStatus = 'stopped'
        if (!receivedListening && code !== 0) {
          this.startFallback(`Moonshine exited (${code})`)
        } else {
          this.callbacks.onStatus('stopped')
        }
      })

      return { ok: true }
    } catch (err) {
      return this.startFallback(err instanceof Error ? err.message : String(err))
    }
  }

  private startFallback(reason: string): { ok: boolean; error?: string } {
    console.warn('[JARVIS] Falling back to WhisperSpeechSidecar:', reason)
    this.fallback = new WhisperSpeechSidecar(this.callbacks)
    this.fallback.setMode(this.currentMode)
    return this.fallback.start()
  }

  stop(): void {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write('quit\n')
      } catch {
        // Ignore broken pipe
      }
      this.proc.kill()
    }
    this.proc = null
    this.buffer = ''
    this.currentStatus = 'stopped'
    this.fallback?.stop()
    this.fallback = null
  }
}
