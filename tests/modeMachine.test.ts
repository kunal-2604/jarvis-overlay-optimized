import { describe, expect, it } from 'vitest'
import {
  createInitialModeState,
  isActionAllowedInState,
  transitionMode
} from '../src/core/modeMachine'

describe('modeMachine safety transitions', () => {
  it('starts in PAUSED mode with eye scroll off', () => {
    const s = createInitialModeState()
    expect(s.mode).toBe('PAUSED')
    expect(s.eyeScrollActive).toBe(false)
  })

  it('blocks voice dictation in PAUSED and POINTER modes', () => {
    const paused = createInitialModeState()
    expect(
      isActionAllowedInState(paused, { type: 'INSERT_TEXT', text: 'hello' }, 'voice').allowed
    ).toBe(false)

    const pointer = transitionMode(paused, { type: 'POINT_GESTURE_DETECTED' })
    expect(pointer.mode).toBe('POINTER')
    expect(
      isActionAllowedInState(pointer, { type: 'INSERT_TEXT', text: 'hello' }, 'voice').allowed
    ).toBe(false)
    expect(
      isActionAllowedInState(pointer, { type: 'INSERT_TEXT', text: 'hello' }, 'gemini').allowed
    ).toBe(false)
  })

  it('allows voice dictation only in DICTATION mode', () => {
    const paused = createInitialModeState()
    const dict = transitionMode(paused, { type: 'TOGGLE_DICTATION', source: 'voice' })
    expect(dict.mode).toBe('DICTATION')
    expect(
      isActionAllowedInState(dict, { type: 'INSERT_TEXT', text: 'hello world' }, 'voice').allowed
    ).toBe(true)
  })

  it('auto-suspends eye scroll when POINT_GESTURE_DETECTED triggers POINTER and restores after', () => {
    let state = createInitialModeState()
    state = transitionMode(state, { type: 'TOGGLE_EYE_SCROLL', enabled: true, source: 'hud' })
    expect(state.eyeScrollDesired).toBe(true)
    expect(state.eyeScrollActive).toBe(true)

    state = transitionMode(state, { type: 'POINT_GESTURE_DETECTED' })
    expect(state.mode).toBe('POINTER')
    expect(state.eyeScrollDesired).toBe(true)
    expect(state.eyeScrollActive).toBe(false)

    state = transitionMode(state, { type: 'SET_MODE', mode: 'DICTATION', source: 'hud' })
    expect(state.mode).toBe('DICTATION')
    expect(state.eyeScrollActive).toBe(true)
  })

  it('locks everything down on EMERGENCY_STOP or OPEN_PALM_HOLD', () => {
    let state = createInitialModeState()
    state = transitionMode(state, { type: 'SET_MODE', mode: 'DICTATION', source: 'voice' })
    state = transitionMode(state, { type: 'TOGGLE_EYE_SCROLL', enabled: true, source: 'hud' })

    const stopped = transitionMode(state, { type: 'EMERGENCY_STOP', source: 'hotkey' })
    expect(stopped.mode).toBe('PAUSED')
    expect(stopped.eyeScrollDesired).toBe(false)
    expect(stopped.eyeScrollActive).toBe(false)

    const palmStopped = transitionMode(state, { type: 'OPEN_PALM_HOLD' })
    expect(palmStopped.mode).toBe('PAUSED')
    expect(palmStopped.eyeScrollActive).toBe(false)
  })

  it('returns from POINTER to PAUSED on POINTER_IDLE_EXIT and restores desired eye scroll', () => {
    let state = createInitialModeState()
    state = transitionMode(state, { type: 'TOGGLE_EYE_SCROLL', enabled: true, source: 'hud' })
    state = transitionMode(state, { type: 'POINT_GESTURE_DETECTED' })
    expect(state.mode).toBe('POINTER')
    expect(state.eyeScrollActive).toBe(false)

    state = transitionMode(state, { type: 'POINTER_IDLE_EXIT' })
    expect(state.mode).toBe('PAUSED')
    expect(state.eyeScrollActive).toBe(true)
  })

  it('allows gaze SCROLL in PAUSED (LISTENING) mode only when eyeScrollActive is true', () => {
    const pausedOff = createInitialModeState()
    expect(
      isActionAllowedInState(pausedOff, { type: 'SCROLL', direction: 'down', amount: 3 }, 'gaze')
        .allowed
    ).toBe(false)

    const pausedOn = transitionMode(pausedOff, {
      type: 'TOGGLE_EYE_SCROLL',
      enabled: true,
      source: 'hud'
    })
    expect(pausedOn.mode).toBe('PAUSED')
    expect(pausedOn.eyeScrollActive).toBe(true)
    expect(
      isActionAllowedInState(pausedOn, { type: 'SCROLL', direction: 'down', amount: 3 }, 'gaze')
        .allowed
    ).toBe(true)
  })
})
