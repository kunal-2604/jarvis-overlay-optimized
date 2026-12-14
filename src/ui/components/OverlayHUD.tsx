import React from 'react'
import type { ActiveAppContext, Mode, ProfileId } from '../../core/types'

interface OverlayHUDProps {
  mode: Mode
  commandArmed: boolean
  eyeScrollActive: boolean
  micListening: boolean
  handTrackingOn: boolean
  handSensitivityLabel: string
  eyeScrollSpeedLabel: string
  handStyle: 'trackpad' | 'direct'
  dwellEnabled: boolean
  dockVisible: boolean
  language: 'en' | 'hi' | 'hinglish'
  planOpen: boolean
  settingsOpen: boolean
  geminiConfigured: boolean
  activeApp: ActiveAppContext | null
  caption: string | null
  captionVisible: boolean
  onInteractiveEnter: () => void
  onInteractiveLeave: () => void
  onEmergencyStop: () => void
  onToggleMode: () => void
  onToggleEyeScroll: () => void
  onToggleMic: () => void
  onToggleHand: () => void
  onCycleHandSensitivity: () => void
  onCycleEyeScrollSpeed: () => void
  onToggleHandStyle: () => void
  onToggleDwell: () => void
  onToggleDock: () => void
  onCycleLanguage: () => void
  onTogglePlanPanel: () => void
  onToggleSettings: () => void
  onOpenGeminiSettings: () => void
  onCalibrateGaze: () => void
  onQuit: () => void
}

function getAppBadgeMeta(activeApp: ActiveAppContext | null): {
  label: string
  short: string
  toneClass: string
} {
  if (!activeApp || activeApp.isSelfOverlay) {
    return { label: 'Desktop', short: 'D', toneClass: 'app-badge-desktop' }
  }
  const map: Record<ProfileId, { label: string; short: string; toneClass: string }> = {
    word: { label: 'Word', short: 'W', toneClass: 'app-badge-word' },
    word_web: { label: 'Word Web', short: 'W', toneClass: 'app-badge-word' },
    excel: { label: 'Excel', short: 'X', toneClass: 'app-badge-excel' },
    powerpoint: { label: 'PowerPoint', short: 'P', toneClass: 'app-badge-ppt' },
    gdocs: { label: 'Docs', short: 'G', toneClass: 'app-badge-docs' },
    browser: {
      label: activeApp.appName.replace(/\.exe$/i, '') || 'Browser',
      short: 'B',
      toneClass: 'app-badge-browser'
    },
    generic: {
      label: activeApp.appName.replace(/\.exe$/i, '') || 'Desktop',
      short: 'A',
      toneClass: 'app-badge-desktop'
    }
  }
  return map[activeApp.profileId] ?? map.generic
}

export const OverlayHUD: React.FC<OverlayHUDProps> = ({
  mode,
  commandArmed,
  eyeScrollActive,
  micListening,
  handTrackingOn,
  handSensitivityLabel,
  eyeScrollSpeedLabel,
  handStyle,
  dwellEnabled,
  dockVisible,
  language,
  planOpen,
  settingsOpen,
  geminiConfigured,
  activeApp,
  caption,
  captionVisible,
  onInteractiveEnter,
  onInteractiveLeave,
  onEmergencyStop,
  onToggleMode,
  onToggleEyeScroll,
  onToggleMic,
  onToggleHand,
  onCycleHandSensitivity,
  onCycleEyeScrollSpeed,
  onToggleHandStyle,
  onToggleDwell,
  onToggleDock,
  onCycleLanguage,
  onTogglePlanPanel,
  onToggleSettings,
  onOpenGeminiSettings,
  onCalibrateGaze,
  onQuit
}) => {
  const modeLabel =
    mode === 'DICTATION'
      ? 'Typing...'
      : mode === 'POINTER'
        ? 'Cursor...'
        : micListening
          ? 'Listening...'
          : 'Paused'

  const modeToneClass =
    mode === 'DICTATION'
      ? 'mode-typing'
      : mode === 'POINTER'
        ? 'mode-cursor'
        : micListening
          ? 'mode-listening'
          : 'mode-paused'

  const appMeta = getAppBadgeMeta(activeApp)

  return (
    <div
      className="hud-wrapper"
      onMouseEnter={onInteractiveEnter}
      onMouseLeave={onInteractiveLeave}
    >
      {/* Theme 1 Obsidian Glass Top Pill */}
      <div className="hud-bar hud-minimal" role="toolbar" aria-label="JARVIS Status Bar">
        <button
          type="button"
          className={`hud-status-pill ${modeToneClass}`}
          title="Click to cycle mode (or use voice)"
          onClick={onToggleMode}
        >
          <span className="hud-waveform" aria-hidden="true">
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
            <span className="hud-wave-bar" />
          </span>
          <span className="hud-mode-text">{modeLabel}</span>
          {eyeScrollActive && <span className="hud-tag">EYE</span>}
        </button>

        {commandArmed && <div className="hud-pill hud-pill-armed">COMMAND</div>}

        <span className="hud-divider" aria-hidden="true" />

        <div className="hud-app-pill" title={activeApp?.windowTitle || appMeta.label}>
          <span className={`hud-app-icon ${appMeta.toneClass}`} aria-hidden="true">
            {appMeta.short}
          </span>
          <span className="hud-app-name">{appMeta.label}</span>
        </div>

        <span className="hud-divider" aria-hidden="true" />

        <button
          type="button"
          className={`hud-icon-btn ${settingsOpen ? 'hud-icon-btn-active' : ''}`}
          title="Settings & Controls"
          aria-label="Settings & Controls"
          aria-expanded={settingsOpen}
          onClick={onToggleSettings}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {/* Detached Micro Caption Toast */}
      {caption && captionVisible && (
        <div className="hud-banner">
          <span className="hud-banner-orb" aria-hidden="true" />
          <span className="hud-banner-text">{caption}</span>
        </div>
      )}

      {/* Obsidian Control Center Settings Card (Icon-Driven) */}
      {settingsOpen && (
        <div className="hud-drawer" role="region" aria-label="JARVIS Control Center">
          {/* Quick Hardware & Session Bar (mirrors bottom action dock in Obsidian reference) */}
          <div className="hud-quick-dock">
            <button
              type="button"
              className={`hud-orb-btn ${micListening ? 'hud-orb-blue' : ''}`}
              title={`Microphone: ${micListening ? 'ON' : 'OFF'}`}
              aria-label={`Microphone ${micListening ? 'ON' : 'OFF'}`}
              onClick={onToggleMic}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            </button>

            <button
              type="button"
              className={`hud-orb-btn ${handTrackingOn ? 'hud-orb-cyan' : ''}`}
              title={`Camera Hand Tracking: ${handTrackingOn ? 'ON' : 'OFF'}`}
              aria-label={`Camera ${handTrackingOn ? 'ON' : 'OFF'}`}
              onClick={onToggleHand}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 7l-7 5 7 5V7z" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </button>

            <button
              type="button"
              className={`hud-orb-btn ${eyeScrollActive ? 'hud-orb-cyan' : ''}`}
              title={`Eye Scroll: ${eyeScrollActive ? 'ON' : 'OFF'}`}
              aria-label={`Eye Scroll ${eyeScrollActive ? 'ON' : 'OFF'}`}
              onClick={onToggleEyeScroll}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>

            <span className="hud-divider" aria-hidden="true" />

            <button
              type="button"
              className="hud-orb-btn"
              title="Pause typing & eye scroll (Ctrl+Shift+Space)"
              aria-label="Pause assistant"
              onClick={onEmergencyStop}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2.5" />
              </svg>
            </button>

            <button
              type="button"
              className="hud-orb-btn hud-orb-danger"
              title="Quit JARVIS"
              aria-label="Quit JARVIS"
              onClick={onQuit}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                <line x1="12" y1="2" x2="12" y2="12" />
              </svg>
            </button>
          </div>

          {/* 2-Column Icon Settings Tiles */}
          <div className="hud-tile-grid">
            <button
              type="button"
              className={`hud-tile ${dwellEnabled ? 'hud-tile-active' : ''}`}
              onClick={onToggleDwell}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Dwell Click</span>
                <span className="hud-tile-value">{dwellEnabled ? 'On' : 'Off'}</span>
              </span>
            </button>

            <button
              type="button"
              className="hud-tile"
              onClick={onCycleHandSensitivity}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 14l4-4" />
                  <path d="M3.34 19a10 10 0 1 1 17.32 0" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Sensitivity</span>
                <span className="hud-tile-value">{handSensitivityLabel}</span>
              </span>
            </button>

            <button
              type="button"
              className="hud-tile"
              onClick={onToggleHandStyle}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4l7.07 17 2.51-7.39L21 11.07z" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Pointer</span>
                <span className="hud-tile-value">
                  {handStyle === 'trackpad' ? 'Trackpad' : 'Direct'}
                </span>
              </span>
            </button>

            <button
              type="button"
              className="hud-tile"
              onClick={onCycleLanguage}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Language</span>
                <span className="hud-tile-value">
                  {language === 'en' ? 'English' : language === 'hinglish' ? 'Hinglish' : 'Hindi'}
                </span>
              </span>
            </button>

            <button
              type="button"
              className={`hud-tile ${dockVisible ? 'hud-tile-active' : ''}`}
              onClick={onToggleDock}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Quick Tools</span>
                <span className="hud-tile-value">{dockVisible ? 'Shown' : 'Hidden'}</span>
              </span>
            </button>

            <button
              type="button"
              className={`hud-tile ${planOpen ? 'hud-tile-active' : ''}`}
              onClick={onTogglePlanPanel}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Agent Plan</span>
                <span className="hud-tile-value">{planOpen ? 'Shown' : 'Hidden'}</span>
              </span>
            </button>

            <button
              type="button"
              className="hud-tile"
              onClick={onCycleEyeScrollSpeed}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 5v14" />
                  <path d="M19 12l-7 7-7-7" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Eye Speed</span>
                <span className="hud-tile-value">{eyeScrollSpeedLabel}</span>
              </span>
            </button>

            <button
              type="button"
              className="hud-tile"
              onClick={onCalibrateGaze}
            >
              <span className="hud-tile-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </span>
              <span className="hud-tile-copy">
                <span className="hud-tile-label">Eye Setup</span>
                <span className="hud-tile-value">3-dot setup</span>
              </span>
            </button>
          </div>

          <button
            type="button"
            className={`hud-tile hud-tile-wide ${geminiConfigured ? 'hud-tile-active' : ''}`}
            onClick={onOpenGeminiSettings}
          >
            <span className="hud-tile-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
              </svg>
            </span>
            <span className="hud-tile-copy">
              <span className="hud-tile-label">Gemini Key</span>
              <span className="hud-tile-value">
                {geminiConfigured ? 'Saved' : 'Add key'}
              </span>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
