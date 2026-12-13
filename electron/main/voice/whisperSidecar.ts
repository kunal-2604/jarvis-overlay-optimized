import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Mode } from '../../../src/core/types'
import { WindowsSpeechSidecar, type SpeechSidecarCallbacks } from './winSpeechSidecar'

function resolveWhisperScriptPath(): string {
  const candidates = [
    join(app.getAppPath(), 'electron', 'main', 'voice', 'whisperSidecar.py'),
    join(__dirname, '../../electron/main/voice/whisperSidecar.py'),
    join(process.resourcesPath, 'electron', 'main', 'voice', 'whisperSidecar.py')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return candidates[0]
}

/**
 * Primary offline Speech-to-Text engine using faster-whisper + Silero VAD + adaptive noise floor.
 * Falls back to WindowsSpeechSidecar only if Python/faster-whisper fails to launch.
 */
export class WhisperSpeechSidecar {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private fallback: WindowsSpeechSidecar | null = null
  private currentMode: Mode = 'PAUSED'
  private language: 'en' | 'hi' | 'hinglish' = 'en'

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
  }

  start(): { ok: boolean; error?: string } {
    if (this.isRunning()) {
      return { ok: true }
    }

    const scriptPath = resolveWhisperScriptPath()
    if (!existsSync(scriptPath)) {
      return this.startFallback(`Missing ${scriptPath}`)
    }

    try {
      const pythonBin = process.platform === 'win32' ? 'python' : 'python3'
      this.proc = spawn(pythonBin, ['-u', scriptPath], {
        windowsHide: true,
        env: { ...process.env, JARVIS_STT_LANG: this.language }
      })

      let receivedListening = false

      this.proc.stdout.on('data', (chunk: Buffer) => {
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
              confidence?: number
            }
            if (msg.type === 'final' && msg.text) {
              this.callbacks.onTranscript({
                text: msg.text,
                isFinal: true,
                confidence: msg.confidence
              })
            } else if (msg.type === 'status' && msg.status) {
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

      this.proc.stderr.on('data', (chunk: Buffer) => {
        const msg = chunk.toString('utf8').trim()
        if (!msg) return
        // faster-whisper/ctranslate2 may log harmless warnings; only treat exit failure as fatal
        console.warn('[WhisperSidecar]', msg)
      })

      this.proc.on('error', (err) => {
        this.proc = null
        if (!receivedListening) {
          this.startFallback(err.message)
        } else {
          this.callbacks.onError(err.message)
        }
      })

      this.proc.on('exit', (code) => {
        this.proc = null
        if (!receivedListening && code !== 0) {
          this.startFallback(`Whisper exited (${code})`)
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
    console.warn('[JARVIS] Falling back to Windows Speech:', reason)
    this.fallback = new WindowsSpeechSidecar(this.callbacks)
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
    this.fallback?.stop()
    this.fallback = null
  }
}
