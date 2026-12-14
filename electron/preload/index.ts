import { contextBridge, ipcRenderer } from 'electron'
import type { AssistAPI } from './api'

const assistAPI: AssistAPI = {
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send('assist:set-ignore-mouse', ignore)
  },
  openGeminiSetup: (mode) => {
    ipcRenderer.send('assist:open-gemini-setup', mode)
  },
  closeGeminiSetup: () => {
    ipcRenderer.send('assist:close-gemini-setup')
  },
  moveMouseFast: (x: number, y: number) => {
    ipcRenderer.send('assist:move-mouse-fast', { x, y })
  },
  triggerEmergencyStop: (reason = 'hud') => {
    return ipcRenderer.invoke('assist:emergency-stop', reason)
  },
  quitApp: () => {
    return ipcRenderer.invoke('assist:quit-app')
  },
  getActiveApp: () => {
    return ipcRenderer.invoke('assist:get-active-app')
  },
  getCursorPosition: () => {
    return ipcRenderer.invoke('assist:get-cursor-pos')
  },
  getContextSnapshot: () => {
    return ipcRenderer.invoke('assist:get-context-snapshot')
  },
  getGeminiKeyStatus: () => {
    return ipcRenderer.invoke('assist:get-gemini-key-status')
  },
  setGeminiKey: (apiKey) => {
    return ipcRenderer.invoke('assist:set-gemini-key', apiKey)
  },
  skipGeminiSetup: () => {
    return ipcRenderer.invoke('assist:skip-gemini-setup')
  },
  updatePreferences: (patch) => {
    return ipcRenderer.invoke('assist:update-preferences', patch)
  },
  resolveConfirmation: (planId, approved) => {
    return ipcRenderer.invoke('assist:resolve-confirmation', { planId, approved })
  },
  undoLastTool: () => {
    return ipcRenderer.invoke('assist:undo-last-tool')
  },
  processInstruction: (text) => {
    return ipcRenderer.invoke('assist:process-instruction', text)
  },
  executeAction: (action, profileId) => {
    return ipcRenderer.invoke('assist:execute-action', { action, profileId })
  },
  queryGemini: (req) => {
    return ipcRenderer.invoke('assist:query-gemini', req)
  },
  startSpeech: () => {
    return ipcRenderer.invoke('assist:start-speech')
  },
  stopSpeech: () => {
    return ipcRenderer.invoke('assist:stop-speech')
  },
  setSpeechMode: (mode) => {
    ipcRenderer.send('assist:set-speech-mode', mode)
  },
  onEmergencyStop: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, reason: string) => callback(reason)
    ipcRenderer.on('assist:emergency-stop-event', listener)
    return () => ipcRenderer.removeListener('assist:emergency-stop-event', listener)
  },
  onActiveAppChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, context: Parameters<typeof callback>[0]) =>
      callback(context)
    ipcRenderer.on('assist:active-app-changed', listener)
    return () => ipcRenderer.removeListener('assist:active-app-changed', listener)
  },
  onModeSync: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, mode: Parameters<typeof callback>[0]) =>
      callback(mode)
    ipcRenderer.on('assist:mode-sync', listener)
    return () => ipcRenderer.removeListener('assist:mode-sync', listener)
  },
  onSpeechTranscript: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<Parameters<AssistAPI['onSpeechTranscript']>[0]>[0]
    ) => callback(payload)
    ipcRenderer.on('assist:speech-transcript', listener)
    return () => ipcRenderer.removeListener('assist:speech-transcript', listener)
  },
  onSpeechStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: string) => callback(status)
    ipcRenderer.on('assist:speech-status', listener)
    return () => ipcRenderer.removeListener('assist:speech-status', listener)
  },
  onSpeechError: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, error: string) => callback(error)
    ipcRenderer.on('assist:speech-error', listener)
    return () => ipcRenderer.removeListener('assist:speech-error', listener)
  },
  onGeminiKeyUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: Parameters<typeof callback>[0]) =>
      callback(status)
    ipcRenderer.on('assist:gemini-key-updated', listener)
    return () => ipcRenderer.removeListener('assist:gemini-key-updated', listener)
  },
  onAssistantEvent: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      evt: Parameters<Parameters<AssistAPI['onAssistantEvent']>[0]>[0]
    ) => callback(evt)
    ipcRenderer.on('assist:event', listener)
    return () => ipcRenderer.removeListener('assist:event', listener)
  }
}

contextBridge.exposeInMainWorld('assistAPI', assistAPI)
