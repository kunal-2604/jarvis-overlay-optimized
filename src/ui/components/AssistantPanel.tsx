import React from 'react'
import type { ExecutionPlan, IntentPayload, PlannedStep } from '../../core/events'

export interface PendingConfirmationState {
  planId: string
  step: PlannedStep
  prompt: string
}

export interface TranscriptFeedItem {
  id: number
  text: string
  isFinal: boolean
  language: string
  kind: 'user' | 'assistant'
}

interface AssistantPanelProps {
  visible: boolean
  intent: IntentPayload | null
  plan: ExecutionPlan | null
  pendingConfirmation: PendingConfirmationState | null
  feed: TranscriptFeedItem[]
  onConfirm: (planId: string, approved: boolean) => void
  onUndoLast: () => void
  onClose: () => void
  onInteractiveEnter: () => void
  onInteractiveLeave: () => void
}

const TOOL_LABELS: Record<string, string> = {
  open_application: 'Open application',
  close_application: 'Close application',
  office_action: 'Apply Office 365 formatting or command',
  excel_cell: 'Update Excel cell',
  create_folder: 'Create folder',
  create_document: 'Create document',
  read_document: 'Read document',
  edit_document: 'Update document',
  open_file: 'Open file',
  search_files: 'Search files',
  list_directory: 'List folder contents',
  move_file: 'Move file',
  copy_file: 'Copy file',
  rename_file: 'Rename file',
  delete_file: 'Move file to Recycle Bin',
  keyboard_shortcut: 'Execute keyboard shortcut',
  open_url: 'Open web URL',
  get_active_window: 'Inspect active window'
}

function formatStepDescription(step: PlannedStep): string {
  if (step.expectedResult && !step.expectedResult.startsWith('Run ')) {
    return step.expectedResult
  }
  const base = TOOL_LABELS[step.toolName] ?? step.toolName.replace(/_/g, ' ')
  const app = step.args.appName ? ` ${String(step.args.appName)}` : ''
  const cell = step.args.cellRef ? ` ${String(step.args.cellRef)}` : ''
  return `${base}${app}${cell}`
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  visible,
  plan,
  pendingConfirmation,
  feed,
  onConfirm,
  onUndoLast,
  onClose,
  onInteractiveEnter,
  onInteractiveLeave
}) => {
  if (!visible && !pendingConfirmation) return null

  const steps = plan?.steps ?? []
  const completedSteps = steps.filter((s) => s.status === 'completed').length
  const runningIdx = steps.findIndex((s) => s.status === 'running')
  const highlightedIndex =
    runningIdx >= 0
      ? runningIdx
      : steps.findIndex((s) => s.status === 'awaiting_confirmation' || s.status === 'failed')

  const activeStepNumber =
    steps.length === 0
      ? 0
      : runningIdx >= 0
        ? runningIdx + 1
        : Math.max(1, Math.min(steps.length, completedSteps))

  const hasRunning = steps.some((s) => s.status === 'running')
  const hasFailed = steps.some((s) => s.status === 'failed')
  const allCompleted = steps.length > 0 && completedSteps === steps.length

  const footerStatusText = pendingConfirmation
    ? 'Awaiting confirmation...'
    : hasRunning
      ? 'Executing...'
      : hasFailed
        ? 'Needs attention'
        : allCompleted
          ? 'Completed'
          : 'Ready for command'

  return (
    <aside
      className="assistant-panel"
      onMouseEnter={onInteractiveEnter}
      onMouseLeave={onInteractiveLeave}
      aria-label="JARVIS Agent Plan"
    >
      {/* Clean Header matching Obsidian Theme 1 */}
      <div className="ap-header">
        <div className="ap-title-group">
          <span className="ap-sparkle" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
            </svg>
          </span>
          <span className="ap-title">Agent Plan</span>
        </div>

        <div className="ap-header-actions">
          {steps.length > 0 && (
            <span className="ap-counter-pill">
              {activeStepNumber} / {steps.length}
            </span>
          )}
          <button
            type="button"
            className="ap-icon-btn"
            title="Undo last reversible action"
            aria-label="Undo last action"
            onClick={onUndoLast}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 14 4 9 9 4" />
              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
            </svg>
          </button>
          {!pendingConfirmation && (
            <button
              type="button"
              className="ap-icon-btn"
              title="Close Agent Plan"
              aria-label="Close Agent Plan"
              onClick={onClose}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Level-4 Confirmation Prompt */}
      {pendingConfirmation && (
        <div className="ap-confirm-box" role="alertdialog" aria-label="Confirm High-Impact Action">
          <div className="ap-confirm-title">Confirmation Required</div>
          <div className="ap-confirm-text">{pendingConfirmation.prompt}</div>
          <div className="ap-confirm-hint">Say &ldquo;Confirm&rdquo; or &ldquo;Cancel&rdquo;</div>
          <div className="ap-confirm-actions">
            <button
              type="button"
              className="ap-btn-approve"
              onClick={() => onConfirm(pendingConfirmation.planId, true)}
            >
              Confirm
            </button>
            <button
              type="button"
              className="ap-btn-cancel"
              onClick={() => onConfirm(pendingConfirmation.planId, false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Numbered Step Timeline - active step highlighted inside frosted box */}
      {steps.length > 0 ? (
        <div className="ap-steps">
          {steps.map((s, index) => {
            const isHighlighted = index === highlightedIndex
            return (
              <div
                key={s.actionId}
                className={`ap-step ap-step-${s.status} ${isHighlighted ? 'ap-step-card' : ''}`}
              >
                <span className="ap-step-num" aria-hidden="true">
                  {index + 1}
                </span>

                <div className="ap-step-body">
                  <div className="ap-step-text">{formatStepDescription(s)}</div>
                </div>

                <span className="ap-step-indicator" aria-label={s.status}>
                  {s.status === 'running' && <span className="ap-spinner" />}
                  {s.status === 'completed' && (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                  {s.status === 'failed' && (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        feed.length > 0 && (
          <div className="ap-feed">
            {feed.slice(-3).map((item) => (
              <div
                key={item.id}
                className={`ap-feed-item ${item.isFinal ? 'ap-final' : 'ap-partial'} ap-${item.kind}`}
              >
                <span className="ap-feed-role">{item.kind === 'user' ? 'You' : 'JARVIS'}</span>
                <span className="ap-feed-msg">{item.text}</span>
              </div>
            ))}
          </div>
        )
      )}

      {/* Minimal Footer matching Obsidian Reference */}
      <div className="ap-footer">
        <span className="ap-bolt" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
        </span>
        <span className="ap-footer-text">{footerStatusText}</span>
      </div>
    </aside>
  )
}
