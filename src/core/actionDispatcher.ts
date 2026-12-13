import { isActionAllowedInState, type ModeState } from './modeMachine'
import type { AssistAction, InputSource, ProfileId, TelemetryEntry } from './types'

export interface ActionExecutionResult {
  executed: boolean
  reason?: string
  latencyMs: number
}

export type RendererManagedAction = Extract<
  AssistAction,
  {
    type:
      | 'SET_MODE'
      | 'TOGGLE_EYE_SCROLL'
      | 'CALIBRATE_EYE_SCROLL'
      | 'TOGGLE_DOCK'
      | 'TOGGLE_SETTINGS'
      | 'TOGGLE_PLAN_PANEL'
      | 'TOGGLE_CAMERA'
      | 'TOGGLE_DWELL'
      | 'SET_CURSOR_SENSITIVITY'
      | 'SET_CURSOR_STYLE'
      | 'SET_EYE_SCROLL_SPEED'
      | 'SET_LANGUAGE'
      | 'QUIT_APP'
      | 'EMERGENCY_STOP'
  }
>

const RENDERER_MANAGED_TYPES = new Set<AssistAction['type']>([
  'SET_MODE',
  'TOGGLE_EYE_SCROLL',
  'CALIBRATE_EYE_SCROLL',
  'TOGGLE_DOCK',
  'TOGGLE_SETTINGS',
  'TOGGLE_PLAN_PANEL',
  'TOGGLE_CAMERA',
  'TOGGLE_DWELL',
  'SET_CURSOR_SENSITIVITY',
  'SET_CURSOR_STYLE',
  'SET_EYE_SCROLL_SPEED',
  'SET_LANGUAGE',
  'QUIT_APP',
  'EMERGENCY_STOP'
])

export interface DispatcherPorts {
  getState: () => ModeState
  getActiveProfileId: () => ProfileId
  onModeAction: (action: RendererManagedAction, source: InputSource) => void
  executeInOS: (action: AssistAction, profileId: ProfileId) => Promise<{ ok: boolean; error?: string }>
  onTelemetry?: (entry: TelemetryEntry) => void
}

export class ActionDispatcher {
  constructor(private readonly ports: DispatcherPorts) {}

  async dispatch(action: AssistAction, source: InputSource): Promise<ActionExecutionResult> {
    const started = performance.now()
    const state = this.ports.getState()
    const activeApp = this.ports.getActiveProfileId()
    const check = isActionAllowedInState(state, action, source)

    if (!check.allowed) {
      const latencyMs = Math.round(performance.now() - started)
      this.ports.onTelemetry?.({
        timestamp: new Date().toISOString(),
        activeApp,
        mode: state.mode,
        source,
        actionType: action.type,
        success: false,
        latencyMs,
        detail: check.reason
      })
      return { executed: false, reason: check.reason, latencyMs }
    }

    if (RENDERER_MANAGED_TYPES.has(action.type)) {
      this.ports.onModeAction(action as RendererManagedAction, source)
      const latencyMs = Math.round(performance.now() - started)
      this.ports.onTelemetry?.({
        timestamp: new Date().toISOString(),
        activeApp,
        mode: this.ports.getState().mode,
        source,
        actionType: action.type,
        success: true,
        latencyMs
      })
      return { executed: true, latencyMs }
    }

    const osResult = await this.ports.executeInOS(action, activeApp)
    const latencyMs = Math.round(performance.now() - started)
    this.ports.onTelemetry?.({
      timestamp: new Date().toISOString(),
      activeApp,
      mode: state.mode,
      source,
      actionType: action.type,
      success: osResult.ok,
      latencyMs,
      detail: osResult.error
    })
    return {
      executed: osResult.ok,
      reason: osResult.error,
      latencyMs
    }
  }
}
