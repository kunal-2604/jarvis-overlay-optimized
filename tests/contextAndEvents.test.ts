import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ContextStore } from '../electron/main/storage/contextStore'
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
    store2.close()
  })
})
