import React, { useEffect, useState } from 'react'

interface GeminiSetupModalProps {
  mode: 'onboarding' | 'settings'
  configured: boolean
  maskedKey: string | null
  standalone?: boolean
  onSaveKey: (apiKey: string) => Promise<{ ok: boolean; error?: string }>
  onSkip: () => Promise<void>
  onClose: () => void
}

export const GeminiSetupModal: React.FC<GeminiSetupModalProps> = ({
  mode,
  configured,
  maskedKey,
  standalone = false,
  onSaveKey,
  onSkip,
  onClose
}) => {
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setApiKey('')
    setError(null)
  }, [mode])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = apiKey.trim()
    if (!trimmed) {
      setError('Paste a key first')
      return
    }
    setSaving(true)
    setError(null)
    const res = await onSaveKey(trimmed)
    setSaving(false)
    if (!res.ok) {
      setError(res.error ?? 'Could not save key')
    }
  }

  const handleClear = async () => {
    setSaving(true)
    setError(null)
    const res = await onSaveKey('')
    setSaving(false)
    if (!res.ok) {
      setError(res.error ?? 'Could not remove key')
    }
  }

  const card = (
    <form
      className={`gemini-setup-card ${standalone ? 'gemini-setup-card-standalone' : ''}`}
      onSubmit={(e) => void handleSubmit(e)}
    >
      <div className="gemini-setup-header">
        <div className="gemini-setup-title-wrap">
          <span className="ap-sparkle" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
            </svg>
          </span>
          <span className="gemini-setup-title">
            {mode === 'onboarding' ? 'Welcome to JARVIS' : 'Gemini Key'}
          </span>
        </div>
        <button
          type="button"
          className="ap-icon-btn gemini-no-drag"
          onClick={mode === 'onboarding' ? () => void onSkip() : onClose}
          aria-label="Close"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <p className="gemini-setup-desc">
        {mode === 'onboarding'
          ? 'Add your Gemini key for smart voice commands. You can skip and add it later in Settings.'
          : 'Add or change your Gemini key.'}
      </p>

      <div className="gemini-status-row">
        <span className={`gemini-status-pill ${configured ? 'gemini-status-ok' : 'gemini-status-missing'}`}>
          {configured ? `Ready${maskedKey ? ` · ${maskedKey}` : ''}` : 'Not added'}
        </span>
        <a
          className="gemini-link"
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
        >
          Get free key ↗
        </a>
      </div>

      <div className="gemini-input-wrap">
        <input
          type={showKey ? 'text' : 'password'}
          className="gemini-input"
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value)
            if (error) setError(null)
          }}
          placeholder={configured ? 'Paste new key to update' : 'Paste your Gemini key'}
          autoFocus
          spellCheck={false}
          autoComplete="off"
        />
        <button
          type="button"
          className="gemini-eye-btn"
          onClick={() => setShowKey((s) => !s)}
          aria-label={showKey ? 'Hide key' : 'Show key'}
          title={showKey ? 'Hide key' : 'Show key'}
        >
          {showKey ? 'Hide' : 'Show'}
        </button>
      </div>

      {error && <div className="gemini-error">{error}</div>}

      <div className="gemini-actions">
        {mode === 'onboarding' ? (
          <button
            type="button"
            className="obsidian-btn"
            disabled={saving}
            onClick={() => void onSkip()}
          >
            Skip
          </button>
        ) : (
          configured && (
            <button
              type="button"
              className="obsidian-btn obsidian-btn-danger"
              disabled={saving}
              onClick={() => void handleClear()}
            >
              Remove
            </button>
          )
        )}

        <div className="gemini-actions-right">
          {mode === 'settings' && (
            <button type="button" className="obsidian-btn" disabled={saving} onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="obsidian-btn obsidian-btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </form>
  )

  if (standalone) {
    return <div className="gemini-setup-standalone">{card}</div>
  }

  return (
    <div className="gemini-setup-backdrop" role="dialog" aria-modal="true" aria-label="Gemini Key">
      {card}
    </div>
  )
}

export const GeminiSetupWindow: React.FC<{ mode: 'onboarding' | 'settings' }> = ({ mode }) => {
  const [configured, setConfigured] = useState(false)
  const [maskedKey, setMaskedKey] = useState<string | null>(null)

  useEffect(() => {
    void window.assistAPI.getGeminiKeyStatus().then((status) => {
      setConfigured(status.configured)
      setMaskedKey(status.maskedKey)
    })
  }, [])

  const handleSaveKey = async (apiKey: string) => {
    const res = await window.assistAPI.setGeminiKey(apiKey)
    setConfigured(res.configured)
    setMaskedKey(res.maskedKey)
    return { ok: res.ok, error: res.error }
  }

  const handleSkip = async () => {
    await window.assistAPI.skipGeminiSetup()
  }

  return (
    <GeminiSetupModal
      mode={mode}
      configured={configured}
      maskedKey={maskedKey}
      standalone
      onSaveKey={handleSaveKey}
      onSkip={handleSkip}
      onClose={() => window.assistAPI.closeGeminiSetup()}
    />
  )
}
