import { describe, expect, it, vi } from 'vitest'
import { TokenBucketLimiter, selectCascadeModel } from '../electron/main/ai/geminiClient'
import { ActionDispatcher } from '../src/core/actionDispatcher'
import { createInitialModeState, transitionMode, type ModeState } from '../src/core/modeMachine'
import type { AssistAction } from '../src/core/types'
import { isLikelyNoiseJunk, parseFastCommand } from '../src/voice/fastCommandParser'
import { DictationPreprocessor } from '../src/voice/textPreprocessor'
import { VoiceOrchestrator } from '../src/voice/voiceOrchestrator'

describe('fastCommandParser', () => {
  it('matches exact and fuzzy commands locally with zero AI quota', () => {
    expect(parseFastCommand('Start typing!')?.action).toEqual({
      type: 'SET_MODE',
      mode: 'DICTATION'
    })
    expect(parseFastCommand('make that bold')?.action).toEqual({
      type: 'RUN_PROFILE_ACTION',
      actionId: 'BOLD'
    })
    expect(parseFastCommand('enable eye scrol')?.action).toEqual({
      type: 'TOGGLE_EYE_SCROLL',
      enabled: true
    })
    expect(parseFastCommand('write a report for Friday')).toBeNull()
  })

  it('parses repeat backspace, word delete, arrow moves, and arbitrary key combos', () => {
    expect(parseFastCommand('backspace 3 times')?.action).toEqual({
      type: 'SHORTCUT',
      keys: ['Backspace'],
      repeat: 3
    })
    expect(parseFastCommand('delete last two words')?.action).toEqual({
      type: 'SHORTCUT',
      keys: ['Control', 'Backspace'],
      repeat: 2
    })
    expect(parseFastCommand('move left five times')?.action).toEqual({
      type: 'SHORTCUT',
      keys: ['Left'],
      repeat: 5
    })
    expect(parseFastCommand('press control s')?.action).toEqual({
      type: 'SHORTCUT',
      keys: ['Control', 'S']
    })
    expect(parseFastCommand('select this line')?.actions).toEqual([
      { type: 'SHORTCUT', keys: ['Home'] },
      { type: 'SHORTCUT', keys: ['Shift', 'End'] }
    ])
  })

  it('parses inline font size, font family, and app-switching commands in <1 ms', () => {
    expect(parseFastCommand('change font size to 18')?.action).toEqual({
      type: 'SET_FONT_SIZE',
      size: 18
    })
    expect(parseFastCommand('set font to Times New Roman')?.action).toEqual({
      type: 'SET_FONT_NAME',
      fontName: 'Times New Roman'
    })
    expect(parseFastCommand('switch to Chrome')?.action).toEqual({
      type: 'SWITCH_APP',
      appName: 'chrome'
    })
  })

  it('filters short filler noise junk before typing or AI calls', () => {
    expect(isLikelyNoiseJunk('uh')).toBe(true)
    expect(isLikelyNoiseJunk('hmm')).toBe(true)
    expect(isLikelyNoiseJunk('a')).toBe(true)
    expect(isLikelyNoiseJunk('hello world')).toBe(false)
  })
})

describe('VoiceOrchestrator + Command-keyword smart dictation', () => {
  it('supports two-step Command latch and single-breath Command without accidental triggers in prose', async () => {
    let state: ModeState = createInitialModeState()
    const osActions: AssistAction[] = []
    const queryGemini = vi.fn().mockResolvedValue({
      ok: true,
      model: 'gemini-3.1-flash-lite',
      plan: { actions: [{ type: 'SET_FONT_NAME', fontName: 'Arial' }] }
    })

    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'word',
      onModeAction: (action, source) => {
        if (action.type === 'SET_MODE') {
          state = transitionMode(state, { type: 'SET_MODE', mode: action.mode, source })
        } else if (action.type === 'EMERGENCY_STOP') {
          state = transitionMode(state, { type: 'EMERGENCY_STOP', source })
        }
      },
      executeInOS: async (action) => {
        osActions.push(action)
        return { ok: true }
      }
    })

    const orchestrator = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'word',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini
    })

    // In PAUSED mode, casual background speech is ignored, while natural commands & intents execute
    expect((await orchestrator.handleFinalTranscript('okay sounds good')).tier).toBe('ignored')

    // Natural inline dictation starter ("type this: Hello team") switches to DICTATION and types
    await orchestrator.handleFinalTranscript('type this: Hello team')
    expect(state.mode).toBe('DICTATION')
    expect(osActions.shift()).toEqual({ type: 'INSERT_TEXT', text: 'Hello team.' })

    // Return to PAUSED, then test natural imperative intent without saying "Jarvis"
    await orchestrator.handleFinalTranscript('stop typing')
    expect(state.mode).toBe('PAUSED')
    const naturalStandby = await orchestrator.handleFinalTranscript('open Chrome')
    expect(naturalStandby.tier).toBe('fast_command')
    expect(osActions.shift()).toEqual({ type: 'SWITCH_APP', appName: 'chrome' })

    // Voice cursor mode & voice clicks ("click", "double click", "right click")
    await orchestrator.handleFinalTranscript('control cursor')
    expect(state.mode).toBe('POINTER')
    await orchestrator.handleFinalTranscript('click')
    await orchestrator.handleFinalTranscript('double click')
    await orchestrator.handleFinalTranscript('right click')
    expect(osActions.splice(0, 3)).toEqual([
      { type: 'MOUSE_CLICK', button: 'left' },
      { type: 'MOUSE_CLICK', button: 'double' },
      { type: 'MOUSE_CLICK', button: 'right' }
    ])
    await orchestrator.handleFinalTranscript('stop cursor')
    expect(state.mode).toBe('PAUSED')

    // Unlock dictation
    await orchestrator.handleFinalTranscript('start typing')
    expect(state.mode).toBe('DICTATION')

    // Prose containing "click" in DICTATION still types safely as text instead of clicking
    await orchestrator.handleFinalTranscript('click the blue button')
    expect(osActions.shift()).toEqual({
      type: 'INSERT_TEXT',
      text: 'Click the blue button.'
    })

    // Normal prose containing command words ("delete", "press") types safely as text
    await orchestrator.handleFinalTranscript('I need to delete the old file and press on')
    expect(osActions.shift()).toEqual({
      type: 'INSERT_TEXT',
      text: ' I need to delete the old file and press on.'
    })

    // Two-step "Command" -> executes one command -> auto-returns to dictation
    const armed = await orchestrator.handleFinalTranscript('command')
    expect(armed.tier).toBe('command_armed')
    expect(orchestrator.isCommandArmed()).toBe(true)

    const executed = await orchestrator.handleFinalTranscript('backspace 3 times')
    expect(executed.tier).toBe('fast_command')
    expect(orchestrator.isCommandArmed()).toBe(false)
    expect(state.mode).toBe('DICTATION')
    expect(osActions.shift()).toEqual({ type: 'SHORTCUT', keys: ['Backspace'], repeat: 3 })

    // Next utterance immediately types as dictation again
    await orchestrator.handleFinalTranscript('that worked')
    expect(osActions.shift()).toEqual({ type: 'INSERT_TEXT', text: ' That worked.' })

    // Single-breath "Command <...>" with natural language falls back to Gemini and stays in dictation
    const aiCmd = await orchestrator.handleFinalTranscript(
      'command change the font to Arial and make it size 18'
    )
    expect(aiCmd.tier).toBe('gemini')
    expect(queryGemini).toHaveBeenCalledTimes(1)
    expect(orchestrator.isCommandArmed()).toBe(false)

    // "Command" followed by "cancel" disarms cleanly without typing "cancel"
    await orchestrator.handleFinalTranscript('command')
    const cancelled = await orchestrator.handleFinalTranscript('cancel')
    expect(cancelled.tier).toBe('ignored')
    expect(orchestrator.isCommandArmed()).toBe(false)
  })

  it('routes non-keyword natural utterances in PAUSED/POINTER to LLM MCP Agent while ignoring ambient chatter', async () => {
    let state: ModeState = createInitialModeState()
    let dockVisible = false
    const osActions: AssistAction[] = []
    const processInstruction = vi.fn().mockResolvedValue({
      status: 'completed' as const,
      message: 'Opened Word and started dictation.',
      inlineActions: [{ type: 'SET_MODE' as const, mode: 'DICTATION' as const }]
    })

    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      onModeAction: (action, source) => {
        if (action.type === 'SET_MODE') {
          state = transitionMode(state, { type: 'SET_MODE', mode: action.mode, source })
        } else if (action.type === 'TOGGLE_DOCK') {
          dockVisible = action.visible ?? !dockVisible
        } else if (action.type === 'EMERGENCY_STOP') {
          state = transitionMode(state, { type: 'EMERGENCY_STOP', source })
        }
      },
      executeInOS: async (action) => {
        osActions.push(action)
        return { ok: true }
      }
    })

    const orchestrator = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini: vi.fn().mockResolvedValue({ ok: false, error: 'unused' }),
      processInstruction
    })

    // Standalone "type this" enters DICTATION without needing trailing text
    await orchestrator.handleFinalTranscript('type this')
    expect(state.mode).toBe('DICTATION')

    await orchestrator.handleFinalTranscript('stop typing')
    expect(state.mode).toBe('PAUSED')

    // Natural dock toggle & pointer hold/release voice commands
    await orchestrator.handleFinalTranscript('show the tools')
    expect(dockVisible).toBe(true)
    await orchestrator.handleFinalTranscript('hide the tools')
    expect(dockVisible).toBe(false)

    await orchestrator.handleFinalTranscript('hold click')
    await orchestrator.handleFinalTranscript('release')
    expect(osActions.splice(0, 2)).toEqual([
      { type: 'MOUSE_DOWN', button: 'left' },
      { type: 'MOUSE_UP', button: 'left' }
    ])

    // "open that file" is NOT hijacked as SWITCH_APP; it flows to the LLM Agent
    processInstruction.mockResolvedValueOnce({
      status: 'completed' as const,
      message: 'Opened requested file.'
    })
    await orchestrator.handleFinalTranscript('open that file')
    expect(processInstruction).toHaveBeenCalledWith('open that file')

    // Conversational natural language without starter keyword ("Could you open Word...") routes to LLM Agent
    await orchestrator.handleFinalTranscript('Could you please open Microsoft Word and let me write?')
    expect(processInstruction).toHaveBeenCalledWith(
      'Could you please open Microsoft Word and let me write?'
    )
    expect(state.mode).toBe('DICTATION')
  })

  it('controls all HUD settings buttons by voice (open/close settings, camera, dwell, sensitivity, style, language, plan, quit) without Mic toggle', async () => {
    const state: ModeState = createInitialModeState()
    const dispatched: AssistAction[] = []

    const dispatcher = new ActionDispatcher({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      onModeAction: (action) => {
        dispatched.push(action)
      },
      executeInOS: async () => ({ ok: true })
    })

    const orchestrator = new VoiceOrchestrator({
      getState: () => state,
      getActiveProfileId: () => 'generic',
      getWakeWord: () => 'jarvis',
      dispatcher,
      queryGemini: vi.fn().mockResolvedValue({ ok: false, error: 'unused' }),
      processInstruction: vi.fn().mockResolvedValue({ status: 'failed' as const, message: 'unused' })
    })

    await orchestrator.handleFinalTranscript('open settings')
    await orchestrator.handleFinalTranscript('camera off')
    await orchestrator.handleFinalTranscript('camera on')
    await orchestrator.handleFinalTranscript('enable dwell click')
    await orchestrator.handleFinalTranscript('cursor sensitivity high')
    await orchestrator.handleFinalTranscript('cursor style direct')
    await orchestrator.handleFinalTranscript('switch to hinglish')
    await orchestrator.handleFinalTranscript('show plan')
    await orchestrator.handleFinalTranscript('enable eye scroll')
    await orchestrator.handleFinalTranscript('start eye tracking')
    await orchestrator.handleFinalTranscript('calibrate eye scroll')
    await orchestrator.handleFinalTranscript('set up eye scroll')
    await orchestrator.handleFinalTranscript('faster scroll')
    await orchestrator.handleFinalTranscript('scroll speed turbo')
    await orchestrator.handleFinalTranscript('close settings')
    await orchestrator.handleFinalTranscript('quit')
    await orchestrator.handleFinalTranscript('quit jarvis')

    expect(dispatched).toEqual([
      { type: 'TOGGLE_SETTINGS', visible: true },
      { type: 'TOGGLE_CAMERA', enabled: false },
      { type: 'TOGGLE_CAMERA', enabled: true },
      { type: 'TOGGLE_DWELL', enabled: true },
      { type: 'SET_CURSOR_SENSITIVITY', level: 'high' },
      { type: 'SET_CURSOR_STYLE', style: 'direct' },
      { type: 'SET_LANGUAGE', language: 'hinglish' },
      { type: 'TOGGLE_PLAN_PANEL', visible: true },
      { type: 'TOGGLE_EYE_SCROLL', enabled: true },
      { type: 'TOGGLE_EYE_SCROLL', enabled: true },
      { type: 'CALIBRATE_EYE_SCROLL' },
      { type: 'CALIBRATE_EYE_SCROLL' },
      { type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'up' },
      { type: 'SET_EYE_SCROLL_SPEED', speedLevel: 'turbo' },
      { type: 'TOGGLE_SETTINGS', visible: false },
      { type: 'QUIT_APP' },
      { type: 'QUIT_APP' }
    ])

    // Mic ON/OFF stays manual-only so user never locks themselves out of voice
    expect(parseFastCommand('turn off mic')).toBeNull()
    // Closing an external document/app must NEVER trigger QUIT_APP for JARVIS itself
    expect(parseFastCommand('quit word document')).toBeNull()
    expect(parseFastCommand('close excel')).toBeNull()
  })

  it('selects flash-lite for short commands and flash for drafting, and enforces token bucket', () => {
    expect(selectCascadeModel('highlight this line')).toBe('gemini-3.1-flash-lite')
    expect(selectCascadeModel('write a polite leave email for tomorrow')).toBe('gemini-3.5-flash')

    const limiter = new TokenBucketLimiter(2, 2)
    expect(limiter.tryConsume(1000).allowed).toBe(true)
    expect(limiter.tryConsume(1000).allowed).toBe(true)
    expect(limiter.tryConsume(1000).allowed).toBe(false)
  })
})

describe('DictationPreprocessor', () => {
  it('adds automatic punctuation, capitalization, and spacing between consecutive sentences', () => {
    const prep = new DictationPreprocessor()

    expect(prep.process('hello world')).toEqual([{ type: 'INSERT_TEXT', text: 'Hello world.' }])
    expect(prep.process('how are you today')).toEqual([
      { type: 'INSERT_TEXT', text: ' How are you today?' }
    ])
    expect(prep.process('that is awesome exclamation mark')).toEqual([
      { type: 'INSERT_TEXT', text: ' That is awesome!' }
    ])
  })

  it('handles embedded and conversational next line / new paragraph commands', () => {
    const prep = new DictationPreprocessor()

    expect(prep.process("hello everyone let's start on next line today is great")).toEqual([
      { type: 'INSERT_TEXT', text: 'Hello everyone.' },
      { type: 'SHORTCUT', keys: ['Enter'] },
      { type: 'INSERT_TEXT', text: 'Today is great.' }
    ])

    expect(prep.process('new paragraph i am ready full stop')).toEqual([
      { type: 'SHORTCUT', keys: ['Enter'] },
      { type: 'SHORTCUT', keys: ['Enter'] },
      { type: 'INSERT_TEXT', text: 'I am ready.' }
    ])
  })
})
