import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

export interface ConversationTurn {
  id?: number
  sessionId: string
  role: 'user' | 'assistant'
  text: string
  intent?: string
  timestamp: string
}

export interface WorkingContext {
  currentProjectDir: string | null
  openedDocument: string | null
  selectedText: string | null
  activeApp: string | null
  recentFiles: string[]
  previousActionIds: string[]
  lastCreatedFolder: string | null
  lastCreatedFile: string | null
}

export interface LongTermPreferences {
  preferredLanguage: 'en' | 'hi' | 'hinglish'
  preferredScript: 'latin' | 'devanagari'
  sttEngine: 'moonshine' | 'whisper'
  llmProvider: 'gemini' | 'ollama'
  ollamaModel: string
  allowedRoots: string[]
  onboardingCompleted: boolean
}

export interface ContextSnapshot {
  recentTurns: ConversationTurn[]
  lastInstruction: string | null
  pendingClarification: string | null
  executionState: 'idle' | 'listening' | 'planning' | 'awaiting_confirmation' | 'executing'
  working: WorkingContext
  preferences: LongTermPreferences
  storageBackend: 'sqlite' | 'json'
}

interface SqliteDbLike {
  exec(sql: string): void
  prepare(sql: string): {
    run(...params: unknown[]): unknown
    get(...params: unknown[]): Record<string, unknown> | undefined
    all(...params: unknown[]): Array<Record<string, unknown>>
  }
  close(): void
}

const DEFAULT_WORKING: WorkingContext = {
  currentProjectDir: null,
  openedDocument: null,
  selectedText: null,
  activeApp: null,
  recentFiles: [],
  previousActionIds: [],
  lastCreatedFolder: null,
  lastCreatedFile: null
}

export function createDefaultPreferences(defaultAllowedRoots: string[] = []): LongTermPreferences {
  return {
    preferredLanguage: 'en',
    preferredScript: 'latin',
    sttEngine: 'moonshine',
    llmProvider: 'gemini',
    ollamaModel: 'qwen2.5:3b',
    allowedRoots: defaultAllowedRoots,
    onboardingCompleted: false
  }
}

/**
 * 3-Layer Conversation Context Store backed by built-in `node:sqlite` (DatabaseSync),
 * with automatic JSON persistence fallback if the host runtime disables node:sqlite.
 */
export class ContextStore {
  private db: SqliteDbLike | null = null
  private jsonFallbackPath: string | null = null
  private backend: 'sqlite' | 'json' = 'json'

  private shortTermTurns: ConversationTurn[] = []
  private lastInstruction: string | null = null
  private pendingClarification: string | null = null
  private executionState: ContextSnapshot['executionState'] = 'idle'
  private working: WorkingContext
  private preferences: LongTermPreferences

  constructor(
    private readonly dbFilePath: string,
    defaultAllowedRoots: string[] = []
  ) {
    this.working = { ...DEFAULT_WORKING, recentFiles: [], previousActionIds: [] }
    this.preferences = createDefaultPreferences(defaultAllowedRoots)

    mkdirSync(dirname(dbFilePath), { recursive: true })
    this.initStorage(defaultAllowedRoots)
  }

  private initStorage(defaultAllowedRoots: string[]): void {
    try {
      const req = createRequire(import.meta.url)
      const sqlite = req('node:sqlite') as { DatabaseSync: new (path: string) => SqliteDbLike }
      const db = new sqlite.DatabaseSync(this.dbFilePath)
      db.exec(`
        CREATE TABLE IF NOT EXISTS turns (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id TEXT NOT NULL,
          role TEXT NOT NULL,
          text TEXT NOT NULL,
          intent TEXT,
          timestamp TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS kv_state (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `)
      this.db = db
      this.backend = 'sqlite'
      this.loadFromSqlite(defaultAllowedRoots)
    } catch {
      this.backend = 'json'
      this.jsonFallbackPath = `${this.dbFilePath}.json`
      this.loadFromJson(defaultAllowedRoots)
    }
  }

  private loadFromSqlite(defaultAllowedRoots: string[]): void {
    if (!this.db) return
    const turnRows = this.db
      .prepare(
        'SELECT id, session_id, role, text, intent, timestamp FROM turns ORDER BY id DESC LIMIT 20'
      )
      .all()
    this.shortTermTurns = turnRows.reverse().map((r) => ({
      id: Number(r.id),
      sessionId: String(r.session_id),
      role: r.role === 'assistant' ? 'assistant' : 'user',
      text: String(r.text),
      intent: r.intent ? String(r.intent) : undefined,
      timestamp: String(r.timestamp)
    }))

    const lastUser = [...this.shortTermTurns].reverse().find((t) => t.role === 'user')
    this.lastInstruction = lastUser?.text ?? null

    const wRow = this.db.prepare('SELECT value FROM kv_state WHERE key = ?').get('working')
    if (wRow?.value) {
      this.working = { ...DEFAULT_WORKING, ...JSON.parse(String(wRow.value)) }
    }

    const pRow = this.db.prepare('SELECT value FROM kv_state WHERE key = ?').get('preferences')
    if (pRow?.value) {
      this.preferences = {
        ...createDefaultPreferences(defaultAllowedRoots),
        ...JSON.parse(String(pRow.value))
      }
    }
  }

  private loadFromJson(defaultAllowedRoots: string[]): void {
    if (!this.jsonFallbackPath || !existsSync(this.jsonFallbackPath)) return
    try {
      const raw = JSON.parse(readFileSync(this.jsonFallbackPath, 'utf8')) as Partial<ContextSnapshot>
      if (Array.isArray(raw.recentTurns)) this.shortTermTurns = raw.recentTurns.slice(-20)
      if (raw.working) this.working = { ...DEFAULT_WORKING, ...raw.working }
      if (raw.preferences) {
        this.preferences = { ...createDefaultPreferences(defaultAllowedRoots), ...raw.preferences }
      }
      const lastUser = [...this.shortTermTurns].reverse().find((t) => t.role === 'user')
      this.lastInstruction = lastUser?.text ?? null
    } catch {
      // Ignore corrupt fallback file
    }
  }

  private persistKv(key: 'working' | 'preferences', data: unknown): void {
    if (this.backend === 'sqlite' && this.db) {
      this.db
        .prepare(
          'INSERT INTO kv_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        )
        .run(key, JSON.stringify(data))
      return
    }
    this.persistJson()
  }

  private persistJson(): void {
    if (!this.jsonFallbackPath) return
    writeFileSync(
      this.jsonFallbackPath,
      JSON.stringify(
        {
          recentTurns: this.shortTermTurns.slice(-20),
          working: this.working,
          preferences: this.preferences
        },
        null,
        2
      ),
      'utf8'
    )
  }

  appendTurn(turn: Omit<ConversationTurn, 'id' | 'timestamp'>): ConversationTurn {
    const entry: ConversationTurn = {
      ...turn,
      timestamp: new Date().toISOString()
    }
    if (entry.role === 'user') {
      this.lastInstruction = entry.text
    }

    if (this.backend === 'sqlite' && this.db) {
      this.db
        .prepare(
          'INSERT INTO turns (session_id, role, text, intent, timestamp) VALUES (?, ?, ?, ?, ?)'
        )
        .run(entry.sessionId, entry.role, entry.text, entry.intent ?? null, entry.timestamp)
    }

    this.shortTermTurns.push(entry)
    if (this.shortTermTurns.length > 20) {
      this.shortTermTurns.shift()
    }
    if (this.backend === 'json') {
      this.persistJson()
    }
    return entry
  }

  updateWorkingContext(patch: Partial<WorkingContext>): WorkingContext {
    this.working = { ...this.working, ...patch }
    if (patch.recentFiles) {
      this.working.recentFiles = Array.from(new Set(patch.recentFiles)).slice(-15)
    }
    if (patch.previousActionIds) {
      this.working.previousActionIds = patch.previousActionIds.slice(-20)
    }
    this.persistKv('working', this.working)
    return this.working
  }

  recordRecentFile(filePath: string): void {
    const next = [filePath, ...this.working.recentFiles.filter((f) => f !== filePath)].slice(0, 15)
    this.updateWorkingContext({ recentFiles: next })
  }

  updatePreferences(patch: Partial<LongTermPreferences>): LongTermPreferences {
    this.preferences = { ...this.preferences, ...patch }
    this.persistKv('preferences', this.preferences)
    return this.preferences
  }

  setExecutionState(state: ContextSnapshot['executionState'], pendingClarification: string | null = null): void {
    this.executionState = state
    this.pendingClarification = pendingClarification
  }

  getSnapshot(): ContextSnapshot {
    return {
      recentTurns: [...this.shortTermTurns],
      lastInstruction: this.lastInstruction,
      pendingClarification: this.pendingClarification,
      executionState: this.executionState,
      working: { ...this.working },
      preferences: { ...this.preferences },
      storageBackend: this.backend
    }
  }

  /**
   * Returns only relevant recent context for LLM prompts (never dumps full unbounded history).
   */
  getCompactContextForLLM(maxTurns = 4): {
    recentTurns: Array<{ role: string; text: string; intent?: string }>
    working: WorkingContext
    preferredLanguage: LongTermPreferences['preferredLanguage']
  } {
    return {
      recentTurns: this.shortTermTurns.slice(-maxTurns).map((t) => ({
        role: t.role,
        text: t.text,
        ...(t.intent ? { intent: t.intent } : {})
      })),
      working: { ...this.working },
      preferredLanguage: this.preferences.preferredLanguage
    }
  }

  /**
   * Resolves conversational references like "inside it", "that folder", "that file", or "previous document".
   */
  resolveReference(referencePhrase: string): string | null {
    const q = referencePhrase.toLowerCase().trim()
    if (/\b(folder|directory|project|inside it|there)\b/.test(q)) {
      return this.working.lastCreatedFolder ?? this.working.currentProjectDir
    }
    if (/\b(file|document|doc|that|it|previous one)\b/.test(q)) {
      return (
        this.working.lastCreatedFile ??
        this.working.openedDocument ??
        this.working.recentFiles[0] ??
        this.working.currentProjectDir
      )
    }
    return null
  }

  close(): void {
    if (this.db) {
      this.db.close()
      this.db = null
    }
  }
}
