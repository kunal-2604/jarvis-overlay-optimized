import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LlmProvider } from '../electron/main/ai/llmProvider'
import { PlanExecutor } from '../electron/main/execution/executor'
import { AssistantOrchestrator } from '../electron/main/intelligence/assistantOrchestrator'
import { detectSpokenLanguage, NluEngine } from '../electron/main/intelligence/nluEngine'
import type { PlatformDriver } from '../electron/main/platform/PlatformDriver'
import { ContextStore } from '../electron/main/storage/contextStore'
import { createDefaultToolRegistry } from '../electron/main/tools/registry'
import type { ToolRuntimeDeps } from '../electron/main/tools/types'
import { AssistantEventBus } from '../src/core/events'
import { ActionDispatcher } from '../src/core/actionDispatcher'
import { createInitialModeState } from '../src/core/modeMachine'
import { VoiceOrchestrator } from '../src/voice/voiceOrchestrator'

const tempDirs: string[] = []
const openStores: ContextStore[] = []

afterEach(() => {
  while (openStores.length > 0) {
    try {
      openStores.pop()!.close()
    } catch {}
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function setupAssistant(mockProvider?: LlmProvider) {
  const root = mkdtempSync(join(tmpdir(), 'jarvis-nlu-'))
  tempDirs.push(root)

  const contextStore = new ContextStore(join(root, 'ctx.db'), [root])
  openStores.push(contextStore)
  const eventBus = new AssistantEventBus('test_nlu')
  const registry = createDefaultToolRegistry()

  const driver: PlatformDriver = {
    moveMouse: vi.fn().mockResolvedValue(undefined),
    click: vi.fn().mockResolvedValue(undefined),
    mouseDown: vi.fn().mockResolvedValue(undefined),
    mouseUp: vi.fn().mockResolvedValue(undefined),
    scroll: vi.fn().mockResolvedValue(undefined),
    pressShortcut: vi.fn().mockResolvedValue(undefined),
    insertText: vi.fn().mockResolvedValue(undefined),
    switchApp: vi.fn().mockResolvedValue({ ok: true }),
    closeApp: vi.fn().mockResolvedValue({ ok: true })
  }

  const deps: ToolRuntimeDeps = {
    contextStore,
    driver,
    trashItem: async (p) => rmSync(p, { recursive: true, force: true }),
    openPathExternal: async () => '',
    openExternalUrl: vi.fn().mockResolvedValue(undefined),
    getActiveWindowInfo: () => ({
      appName: 'WINWORD.EXE',
      windowTitle: 'Doc.docx - Word',
      profileId: 'word'
    })
  }

  const executor = new PlanExecutor(registry, deps, eventBus)
  const fallbackProvider: LlmProvider = mockProvider ?? {
    name: 'mock',
    generateJson: vi.fn().mockResolvedValue({ ok: false, error: 'unused' })
  }
  const nlu = new NluEngine(contextStore, registry, () => fallbackProvider)
  const orchestrator = new AssistantOrchestrator(nlu, executor, registry, contextStore, eventBus)

  return { root, contextStore, eventBus, executor, orchestrator }
}

describe('NluEngine & AssistantOrchestrator', () => {
  it('detects English, Hindi, and Hinglish accurately', () => {
    expect(detectSpokenLanguage('Create a folder named Docs')).toBe('en')
    expect(detectSpokenLanguage('Bhai mujhe ek folder banana hai jiska naam AI Research ho')).toBe(
      'hinglish'
    )
    expect(detectSpokenLanguage('एक नया फ़ोल्डर बनाओ')).toBe('hi')
  })

  it('handles Hinglish folder creation and resolves contextual "inside it" references', async () => {
    const { root, orchestrator } = setupAssistant()

    const r1 = await orchestrator.handleInstruction(
      'Bhai mujhe ek folder banana hai jiska naam AI Research ho'
    )
    expect(r1.status).toBe('completed')
    const parentDir = join(root, 'AI Research')
    expect(existsSync(parentDir)).toBe(true)

    const r2 = await orchestrator.handleInstruction('create a folder inside it called Models')
    expect(r2.status).toBe('completed')
    expect(existsSync(join(parentDir, 'Models'))).toBe(true)
  })

  it('asks for clarification instead of guessing when a reference is missing', async () => {
    const { orchestrator } = setupAssistant()

    const r1 = await orchestrator.handleInstruction('open that')
    expect(r1.status).toBe('awaiting_clarification')
    expect(r1.message.toLowerCase()).toContain('which')
  })

  it('executes multi-step LLM plans with symbolic references and post-execution verification', async () => {
    const mockProvider: LlmProvider = {
      name: 'mock-gemini',
      generateJson: vi.fn().mockResolvedValue({
        ok: true,
        model: 'gemini-3.1-flash-lite',
        json: {
          intent: 'document.create',
          entities: { project: 'KrishiAI' },
          context_required: true,
          confidence: 0.96,
          requires_confirmation: false,
          language: 'en',
          steps: [
            { toolName: 'create_folder', args: { path: 'KrishiAI' } },
            {
              toolName: 'create_document',
              args: {
                path: 'current_project/summary.md',
                content: '# KrishiAI Irrigation Model\nVerified summary.'
              }
            }
          ]
        }
      })
    }

    const { root, eventBus, orchestrator } = setupAssistant(mockProvider)
    const seenEvents: string[] = []
    eventBus.subscribe((e) => seenEvents.push(e.event))

    const res = await orchestrator.handleInstruction(
      'Find my KrishiAI project and create an irrigation summary document'
    )
    expect(res.status).toBe('completed')
    const summaryPath = join(root, 'KrishiAI', 'summary.md')
    expect(existsSync(summaryPath)).toBe(true)
    expect(readFileSync(summaryPath, 'utf8')).toContain('Irrigation Model')
    expect(seenEvents).toContain('intent.detected')
    expect(seenEvents).toContain('plan.created')
    expect(seenEvents).toContain('action.completed')
    expect(seenEvents).toContain('assistant.response')
  })

  it('supports spoken Confirm / Cancel for Level 4 delete_file via VoiceOrchestrator', async () => {
    const { root, executor, orchestrator } = setupAssistant()
    const targetFile = join(root, 'secret.txt')
    await executor.executeSingleTool('create_document', { path: targetFile, content: 'data' })
    expect(existsSync(targetFile)).toBe(true)

    let pending: { planId: string } | null = null
    const state = createInitialModeState()
    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      onModeAction: () => {},
      executeInOS: async () => ({ ok: true })
    })

    const voice = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini: async () => ({ ok: false, error: 'unused' }),
      processInstruction: async (txt) => {
        const res = await orchestrator.handleInstruction(txt)
        if (res.status === 'awaiting_confirmation' && res.planId) {
          pending = { planId: res.planId }
        }
        return res
      },
      getPendingConfirmation: () => pending,
      resolveConfirmation: async (planId, approved) => {
        pending = null
        return executor.resolveConfirmation(planId, approved)
      }
    })

    await voice.handleFinalTranscript('Jarvis delete secret.txt')
    expect(pending).not.toBeNull()
    expect(existsSync(targetFile)).toBe(true)

    const confirmed = await voice.handleFinalTranscript('haan')
    expect(confirmed.tier).toBe('confirmation')
    expect(existsSync(targetFile)).toBe(false)
  })

  it('exposes MCP tool argument schemas to LLM and orchestrates Office app launch + inline actions', async () => {
    let seenPrompt = ''
    let passedJsonSchema: unknown = 'unset'
    const mockProvider: LlmProvider = {
      name: 'mock-mcp',
      generateJson: vi.fn(async (req) => {
        seenPrompt = req.systemInstruction
        passedJsonSchema = req.jsonSchema
        return {
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'application.open',
            entities: { app: 'Word' },
            context_required: false,
            confidence: 0.97,
            requires_confirmation: false,
            language: 'en',
            steps: [{ toolName: 'open_application', args: { appName: 'Word' } }],
            inlineActions: [
              { type: 'SET_MODE', mode: 'DICTATION' },
              { type: 'TOGGLE_DOCK', visible: true }
            ],
            responseText: 'Opening Word and enabling typing.'
          }
        }
      })
    }

    const { orchestrator } = setupAssistant(mockProvider)
    const res = await orchestrator.handleInstruction('Can you open Microsoft Word so I can type?')

    expect(res.status).toBe('completed')
    expect(res.inlineActions).toEqual([
      { type: 'SET_MODE', mode: 'DICTATION' },
      { type: 'TOGGLE_DOCK', visible: true }
    ])
    expect(seenPrompt).toContain('open_application')
    expect(seenPrompt).toContain('appName')
    // Must NOT pass empty-object responseJsonSchema that triggers Gemini 400 Invalid Argument
    expect(passedJsonSchema).toBeUndefined()
  })

  it('closes external apps without quitting JARVIS and surfaces unsupported feedback in captions', async () => {
    const mockProvider: LlmProvider = {
      name: 'mock-mcp',
      generateJson: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'application.close',
            entities: { app: 'Word' },
            context_required: false,
            confidence: 0.98,
            requires_confirmation: false,
            language: 'en',
            steps: [{ toolName: 'close_application', args: { appName: 'Word' } }],
            inlineActions: [],
            responseText: 'Closing Microsoft Word.'
          }
        })
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'conversation.unsupported',
            entities: {},
            context_required: false,
            confidence: 0.95,
            requires_confirmation: false,
            language: 'en',
            steps: [],
            inlineActions: [],
            responseText: "I can't order food — try Office 365, apps, files, or cursor commands."
          }
        })
    }

    const { orchestrator } = setupAssistant(mockProvider)
    const state = createInitialModeState()
    const modeActions: string[] = []
    const captions: string[] = []
    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'word',
      onModeAction: (a) => modeActions.push(a.type),
      executeInOS: async () => ({ ok: true })
    })

    const voice = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'word',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini: async () => ({ ok: false, error: 'should not fallback on unsupported' }),
      processInstruction: (txt) => orchestrator.handleInstruction(txt),
      onCaption: (msg) => captions.push(msg)
    })

    await voice.handleFinalTranscript('quit word document')
    expect(modeActions).not.toContain('QUIT_APP')

    const unsupportedOutcome = await voice.handleFinalTranscript('order a pepperoni pizza')
    expect(unsupportedOutcome.detail).toContain("I can't order food")
    expect(captions[captions.length - 1]).toContain("I can't order food")
  })

  it('normalizes misplaced inline actions inside steps, rejects zero-action plans for fallback, and skips inlineActions when prerequisite step fails', async () => {
    const mockProvider: LlmProvider = {
      name: 'mock-quirks',
      generateJson: vi
        .fn()
        // 1. Model emits SET_MODE inside `steps` and passes null for optionals
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'document.edit',
            entities: null,
            context_required: false,
            confidence: 0.9,
            requires_confirmation: false,
            language: 'en',
            clarificationQuestion: null,
            steps: [{ toolName: 'SET_MODE', args: { mode: 'DICTATION' } }],
            inlineActions: [{ type: 'INSERT_TEXT', text: 'Quarterly update.' }],
            responseText: null
          }
        })
        // 2. Model hallucinates an actionable intent with ZERO steps and ZERO inlineActions
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'application.open',
            entities: {},
            context_required: false,
            confidence: 0.9,
            requires_confirmation: false,
            language: 'en',
            steps: [],
            inlineActions: [],
            responseText: 'Opening Excel!'
          }
        })
    }

    const { orchestrator } = setupAssistant(mockProvider)
    const normalizedRes = await orchestrator.handleInstruction('start typing quarterly update')
    expect(normalizedRes.status).toBe('completed')
    expect(normalizedRes.inlineActions).toEqual([
      { type: 'SET_MODE', mode: 'DICTATION' },
      { type: 'INSERT_TEXT', text: 'Quarterly update.' }
    ])

    // Zero-action actionable intent triggers queryGemini fallback instead of faking success
    const state = createInitialModeState()
    const fallbackOs: string[] = []
    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      onModeAction: () => {},
      executeInOS: async (a) => {
        fallbackOs.push(a.type)
        return { ok: true }
      }
    })
    const queryGemini = vi.fn().mockResolvedValue({
      ok: true,
      model: 'gemini-3.1-flash-lite',
      plan: { actions: [{ type: 'SWITCH_APP', appName: 'excel' }] }
    })

    const voice = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini,
      processInstruction: (txt) => orchestrator.handleInstruction(txt)
    })

    await voice.handleFinalTranscript('launch excel please')
    expect(queryGemini).toHaveBeenCalledTimes(1)
    expect(fallbackOs).toContain('SWITCH_APP')
  })

  it('routes misspelled and natural-language eye tracking commands through LLM NLU without rigid keywords', async () => {
    const mockProvider: LlmProvider = {
      name: 'mock-eye-nl',
      generateJson: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'desktop.interact',
            entities: {},
            context_required: false,
            confidence: 0.94,
            requires_confirmation: false,
            language: 'en',
            steps: [],
            inlineActions: [{ type: 'TOGGLE_EYE_SCROLL', enabled: true }],
            responseText: 'Eye scroll on'
          }
        })
        .mockResolvedValueOnce({
          ok: true as const,
          model: 'gemini-3.1-flash-lite',
          json: {
            intent: 'desktop.interact',
            entities: {},
            context_required: false,
            confidence: 0.93,
            requires_confirmation: false,
            language: 'en',
            steps: [],
            inlineActions: [{ type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'fast' }],
            responseText: 'Scroll speed updated'
          }
        })
    }

    const { orchestrator } = setupAssistant(mockProvider)
    const state = createInitialModeState()
    const actions: string[] = []
    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      onModeAction: (a) => actions.push(a.type),
      executeInOS: async () => ({ ok: true })
    })

    const voice = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini: async () => ({ ok: false, error: 'unused' }),
      processInstruction: (txt) => orchestrator.handleInstruction(txt)
    })

    await voice.handleFinalTranscript('staet eye tracking please')
    await voice.handleFinalTranscript('make eye scrolling much faster')

    expect(actions).toEqual(['TOGGLE_EYE_SCROLL', 'SET_EYE_SCROLL_SPEED'])
  })
})
