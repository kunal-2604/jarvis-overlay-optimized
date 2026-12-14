import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ContextStore } from '../electron/main/storage/contextStore'
import {
  isGeminiKeyConfigured,
  maskApiKey,
  resolveEnvLoadCandidates,
  resolveWritableEnvPath,
  upsertEnvVar
} from '../electron/main/storage/envConfig'
import { AssistantEventBus, IntentPayloadSchema } from '../src/core/events'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('AssistantEventBus & IntentPayloadSchema', () => {
  it('emits monotonic sequenced events and validates intent schema', () => {
    const bus = new AssistantEventBus('session_test')
    const seen: number[] = []
    const unsub = bus.subscribe((e) => seen.push(e.sequence))

    const e1 = bus.emit('audio.started', { engine: 'moonshine' })
    const e2 = bus.emit('transcript.final', {
      text: 'Create folder AI Models',
      language: 'en',
      is_final: true,
      confidence: 0.95
    })
    unsub()

    expect(e1.sequence).toBe(1)
    expect(e2.sequence).toBe(2)
    expect(seen).toEqual([1, 2])

    const parsed = IntentPayloadSchema.safeParse({
      intent: 'filesystem.create_folder',
      entities: { folder_name: 'AI Models' },
      context_required: true,
      confidence: 0.97,
      requires_confirmation: false,
      language: 'en'
    })
    expect(parsed.success).toBe(true)
  })
})

describe('ContextStore (3-layer SQLite persistence)', () => {
  it('persists turns, working context, preferences, and resolves references across restarts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-ctx-'))
    tempDirs.push(dir)
    const dbPath = join(dir, 'context.db')

    const store1 = new ContextStore(dbPath, [dir])
    expect(store1.getSnapshot().storageBackend).toBe('sqlite')

    store1.appendTurn({ sessionId: 's1', role: 'user', text: 'Find KrishiAI', intent: 'filesystem.search' })
    store1.appendTurn({ sessionId: 's1', role: 'assistant', text: 'Found KrishiAI folder.' })
    store1.updateWorkingContext({
      currentProjectDir: join(dir, 'KrishiAI'),
      lastCreatedFolder: join(dir, 'KrishiAI', 'AI Models'),
      openedDocument: join(dir, 'KrishiAI', 'model.py')
    })
    store1.updatePreferences({ preferredLanguage: 'hinglish' })
    store1.close()

    // Reopen from disk to verify persistence
    const store2 = new ContextStore(dbPath, [dir])
    const snap = store2.getSnapshot()
    expect(snap.recentTurns).toHaveLength(2)
    expect(snap.lastInstruction).toBe('Find KrishiAI')
    expect(snap.preferences.preferredLanguage).toBe('hinglish')
    expect(store2.resolveReference('inside it')).toBe(join(dir, 'KrishiAI', 'AI Models'))
    expect(store2.resolveReference('open that file')).toBe(join(dir, 'KrishiAI', 'model.py'))

    // Compact LLM context bounds history
    for (let i = 0; i < 8; i++) {
      store2.appendTurn({ sessionId: 's1', role: 'user', text: `Turn ${i}` })
    }
    expect(store2.getCompactContextForLLM(3).recentTurns).toHaveLength(3)
    expect(store2.getSnapshot().preferences.onboardingCompleted).toBe(false)
    store2.updatePreferences({ onboardingCompleted: true })
    expect(store2.getSnapshot().preferences.onboardingCompleted).toBe(true)
    store2.close()
  })
})

describe('envConfig (Gemini API key storage & masking)', () => {
  it('validates, masks, and safely updates/clears GEMINI_API_KEY in .env without touching other vars', () => {
    expect(isGeminiKeyConfigured(undefined)).toBe(false)
    expect(isGeminiKeyConfigured('your_gemini_api_key_here')).toBe(false)
    expect(isGeminiKeyConfigured('AIzaSyDemoKey9876')).toBe(true)
    expect(maskApiKey('your_gemini_api_key_here')).toBeNull()
    expect(maskApiKey('AIzaSyDemoKey9876')).toBe('AIza••••9876')

    const dir = mkdtempSync(join(tmpdir(), 'jarvis-env-'))
    tempDirs.push(dir)
    const envPath = join(dir, '.env')
    writeFileSync(envPath, '# Header\nGEMINI_FAST_MODEL=gemini-3.1-flash-lite\n', 'utf8')

    upsertEnvVar(envPath, 'GEMINI_API_KEY', 'AIzaSyFirstKey1111')
    expect(readFileSync(envPath, 'utf8')).toContain('GEMINI_API_KEY=AIzaSyFirstKey1111')
    expect(readFileSync(envPath, 'utf8')).toContain('GEMINI_FAST_MODEL=gemini-3.1-flash-lite')

    upsertEnvVar(envPath, 'GEMINI_API_KEY', 'AIzaSyUpdatedKey2222')
    const afterUpdate = readFileSync(envPath, 'utf8')
    expect(afterUpdate).toContain('GEMINI_API_KEY=AIzaSyUpdatedKey2222')
    expect(afterUpdate).not.toContain('AIzaSyFirstKey1111')

    upsertEnvVar(envPath, 'GEMINI_API_KEY', null)
    const afterClear = readFileSync(envPath, 'utf8')
    expect(afterClear).not.toContain('GEMINI_API_KEY=')
    expect(afterClear).toContain('GEMINI_FAST_MODEL=gemini-3.1-flash-lite')

    expect(existsSync(envPath)).toBe(true)
    expect(resolveWritableEnvPath(false, '/app', '/userData')).toBe(join('/app', '.env'))
    expect(resolveWritableEnvPath(true, '/app', '/userData')).toBe(join('/userData', '.env'))
    expect(resolveEnvLoadCandidates(true, '/app', '/bin/app.exe', '/userData')[0]).toBe(
      join('/userData', '.env')
    )
  })
})
