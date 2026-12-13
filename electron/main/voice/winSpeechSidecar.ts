import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { Mode } from '../../../src/core/types'
import { FAST_COMMAND_PHRASES } from '../../../src/voice/fastCommandParser'

export interface SpeechTranscriptEvent {
  text: string
  isFinal: boolean
  confidence?: number
  audioLevel?: number
  grammar?: string
}

export interface SpeechSidecarCallbacks {
  onTranscript: (event: SpeechTranscriptEvent) => void
  onStatus: (status: string) => void
  onError: (error: string) => void
}

function buildPowershellSpeechScript(commandPhrases: string[]): string {
  const escapedPhrases = commandPhrases
    .map((p) => `'${p.replace(/'/g, "''")}'`)
    .join(', ')

  return `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Speech
  $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $recognizer.SetInputToDefaultAudioDevice()
  $recognizer.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
  $recognizer.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(650)

  $choices = New-Object System.Speech.Recognition.Choices
  $choices.Add([string[]]@(${escapedPhrases}))
  $cmdBuilder = New-Object System.Speech.Recognition.GrammarBuilder
  $cmdBuilder.Append($choices)
  $cmdGrammar = New-Object System.Speech.Recognition.Grammar($cmdBuilder)
  $cmdGrammar.Name = 'commands'
  $recognizer.LoadGrammar($cmdGrammar)

  $dictGrammar = New-Object System.Speech.Recognition.DictationGrammar
  $dictGrammar.Name = 'dictation'
  $dictGrammar.Enabled = $false
  $recognizer.LoadGrammar($dictGrammar)

  Register-ObjectEvent -InputObject $recognizer -EventName SpeechRecognized -Action {
    $res = $Event.SourceEventArgs.Result
    if (-not $res -or -not $res.Text) { return }
    $conf = [double]$res.Confidence
    if ($conf -lt 0.45) { return }
    [Console]::Out.WriteLine((@{
      type = 'final'
      text = $res.Text
      confidence = [Math]::Round($conf, 2)
    } | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
  } | Out-Null

  $recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  [Console]::Out.WriteLine((@{ type = 'status'; status = 'listening' } | ConvertTo-Json -Compress))
  [Console]::Out.Flush()

  $readTask = [Console]::In.ReadLineAsync()
  while ($true) {
    if ($readTask.IsCompleted) {
      $line = $readTask.Result
      if ($null -eq $line) { break }
      $trimmed = $line.Trim()
      if ($trimmed) {
        try {
          $cmd = $trimmed | ConvertFrom-Json
          if ($cmd.type -eq 'mode') {
            $dictGrammar.Enabled = ($cmd.mode -eq 'DICTATION')
          }
        } catch {}
      }
      $readTask = [Console]::In.ReadLineAsync()
    }
    Start-Sleep -Milliseconds 100
  }
} catch {
  [Console]::Out.WriteLine((@{ type = 'error'; message = $_.Exception.Message } | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  exit 1
}
`
}

export class WindowsSpeechSidecar {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private currentMode: Mode = 'PAUSED'

  constructor(private readonly callbacks: SpeechSidecarCallbacks) {}

  isRunning(): boolean {
    return this.proc !== null && !this.proc.killed
  }

  setMode(mode: Mode): void {
    this.currentMode = mode
    if (!this.proc || this.proc.killed || !this.proc.stdin.writable) return
    try {
      this.proc.stdin.write(`${JSON.stringify({ type: 'mode', mode })}\n`)
    } catch {}
  }

  start(): { ok: boolean; error?: string } {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Windows Speech fallback is only supported on Windows' }
    }
    if (this.isRunning()) {
      return { ok: true }
    }

    try {
      const script = buildPowershellSpeechScript(FAST_COMMAND_PHRASES)
      const encoded = Buffer.from(script, 'utf16le').toString('base64')
      this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true
      })

      this.proc.stdout.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString('utf8')
        const lines = this.buffer.split(/\r?\n/)
        this.buffer = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          try {
            const msg = JSON.parse(trimmed) as {
              type: 'final' | 'status' | 'error'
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
              if (msg.status === 'listening') {
                this.setMode(this.currentMode)
              }
              this.callbacks.onStatus(msg.status)
            } else if (msg.type === 'error' && msg.message) {
              this.callbacks.onError(msg.message)
            }
          } catch {}
        }
      })

      this.proc.stderr.on('data', (chunk: Buffer) => {
        const msg = chunk.toString('utf8').trim()
        if (msg) this.callbacks.onError(msg)
      })

      this.proc.on('exit', () => {
        this.proc = null
        this.callbacks.onStatus('stopped')
      })

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  stop(): void {
    if (this.proc && !this.proc.killed) {
      this.proc.kill()
    }
    this.proc = null
    this.buffer = ''
  }
}
