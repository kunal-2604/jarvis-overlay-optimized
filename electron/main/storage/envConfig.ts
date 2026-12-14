import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const PLACEHOLDER_KEY = 'your_gemini_api_key_here'

export function isGeminiKeyConfigured(rawKey: string | undefined | null): boolean {
  const trimmed = rawKey?.trim() ?? ''
  return trimmed.length > 0 && trimmed !== PLACEHOLDER_KEY
}

export function maskApiKey(rawKey: string | undefined | null): string | null {
  if (!isGeminiKeyConfigured(rawKey)) return null
  const trimmed = rawKey!.trim()
  if (trimmed.length <= 8) return '••••' + trimmed.slice(-2)
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`
}

export function resolveEnvLoadCandidates(
  isPackaged: boolean,
  appPath: string,
  execPath: string,
  userDataPath: string
): string[] {
  if (isPackaged) {
    return [join(userDataPath, '.env'), join(dirname(execPath), '.env')]
  }
  return [join(appPath, '.env')]
}

export function resolveWritableEnvPath(
  isPackaged: boolean,
  appPath: string,
  userDataPath: string
): string {
  return isPackaged ? join(userDataPath, '.env') : join(appPath, '.env')
}

/**
 * Inserts, updates, or clears an environment variable in a `.env` file while preserving
 * all unrelated lines and comments.
 */
export function upsertEnvVar(filePath: string, key: string, value: string | null): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const existing = existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
  const lines = existing ? existing.split(/\r?\n/) : []
  const keyPrefix = `${key}=`

  const formattedLine = value !== null ? `${key}=${value}` : null
  let found = false
  const nextLines: string[] = []

  for (const line of lines) {
    if (line.trimStart().startsWith(keyPrefix)) {
      if (!found && formattedLine !== null) {
        nextLines.push(formattedLine)
      }
      found = true
      continue
    }
    nextLines.push(line)
  }

  if (!found && formattedLine !== null) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
      nextLines.push(formattedLine)
    } else if (nextLines.length > 0) {
      nextLines[nextLines.length - 1] = formattedLine
    } else {
      nextLines.push(formattedLine)
    }
  }

  const trimmedTrailing = nextLines.join('\n').replace(/\n+$/, '')
  writeFileSync(filePath, trimmedTrailing ? `${trimmedTrailing}\n` : '', 'utf8')
}
