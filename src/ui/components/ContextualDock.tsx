import React, { useState } from 'react'
import { getAppProfile } from '@profiles/registry'
import type { ProfileAction } from '@profiles/types'
import type { ProfileId } from '../../core/types'

interface ContextualDockProps {
  profileId: ProfileId
  onRunAction: (action: ProfileAction) => void
  onClose?: () => void
  onInteractiveEnter: () => void
  onInteractiveLeave: () => void
}

const PAGE_SIZE = 8

function renderDockIcon(id: string): React.ReactNode {
  const common = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const
  }

  switch (id) {
    case 'UNDO':
      return (
        <svg {...common}>
          <polyline points="9 14 4 9 9 4" />
          <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
        </svg>
      )
    case 'REDO':
      return (
        <svg {...common}>
          <polyline points="15 14 20 9 15 4" />
          <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
        </svg>
      )
    case 'BOLD':
      return (
        <svg {...common}>
          <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
          <path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
        </svg>
      )
    case 'ITALIC':
      return (
        <svg {...common}>
          <line x1="19" y1="4" x2="10" y2="4" />
          <line x1="14" y1="20" x2="5" y2="20" />
          <line x1="15" y1="4" x2="9" y2="20" />
        </svg>
      )
    case 'UNDERLINE':
      return (
        <svg {...common}>
          <path d="M6 3v7a6 6 0 0 0 6 6 6 6 0 0 0 6-6V3" />
          <line x1="4" y1="21" x2="20" y2="21" />
        </svg>
      )
    case 'SAVE':
    case 'SAVE_AS':
      return (
        <svg {...common}>
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <polyline points="17 21 17 13 7 13 7 21" />
          <polyline points="7 3 7 8 15 8" />
        </svg>
      )
    case 'COPY':
    case 'DUPLICATE_SLIDE':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )
    case 'PASTE':
      return (
        <svg {...common}>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        </svg>
      )
    case 'SELECT_ALL':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2" strokeDasharray="3 3" />
          <rect x="8" y="8" width="8" height="8" rx="1" />
        </svg>
      )
    case 'ENTER':
    case 'ENTER_CELL':
      return (
        <svg {...common}>
          <polyline points="9 10 4 15 9 20" />
          <path d="M20 4v7a4 4 0 0 1-4 4H4" />
        </svg>
      )
    case 'NEXT_CELL':
    case 'NEXT_TAB':
      return (
        <svg {...common}>
          <polyline points="9 18 15 12 9 6" />
          <line x1="19" y1="6" x2="19" y2="18" />
        </svg>
      )
    case 'PREV_TAB':
      return (
        <svg {...common}>
          <polyline points="15 18 9 12 15 6" />
          <line x1="5" y1="6" x2="5" y2="18" />
        </svg>
      )
    case 'BULLET_LIST':
      return (
        <svg {...common}>
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <circle cx="4" cy="6" r="1" fill="currentColor" />
          <circle cx="4" cy="12" r="1" fill="currentColor" />
          <circle cx="4" cy="18" r="1" fill="currentColor" />
        </svg>
      )
    case 'ALIGN_CENTER':
      return (
        <svg {...common}>
          <line x1="18" y1="10" x2="6" y2="10" />
          <line x1="21" y1="6" x2="3" y2="6" />
          <line x1="21" y1="14" x2="3" y2="14" />
          <line x1="18" y1="18" x2="6" y2="18" />
        </svg>
      )
    case 'ALIGN_LEFT':
      return (
        <svg {...common}>
          <line x1="17" y1="10" x2="3" y2="10" />
          <line x1="21" y1="6" x2="3" y2="6" />
          <line x1="21" y1="14" x2="3" y2="14" />
          <line x1="17" y1="18" x2="3" y2="18" />
        </svg>
      )
    case 'SCROLL_DOWN':
      return (
        <svg {...common}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <polyline points="19 12 12 19 5 12" />
        </svg>
      )
    case 'SCROLL_UP':
      return (
        <svg {...common}>
          <line x1="12" y1="19" x2="12" y2="5" />
          <polyline points="5 12 12 5 19 12" />
        </svg>
      )
    case 'NEW_DOCUMENT':
    case 'NEW_WORKBOOK':
    case 'NEW_PRESENTATION':
    case 'NEW_SHEET':
    case 'NEW_SLIDE':
    case 'NEW_TAB':
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="18" x2="12" y2="12" />
          <line x1="9" y1="15" x2="15" y2="15" />
        </svg>
      )
    case 'CLOSE_DOCUMENT':
    case 'EXIT_PRESENTATION':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <line x1="15" y1="9" x2="9" y2="15" />
          <line x1="9" y1="9" x2="15" y2="15" />
        </svg>
      )
    case 'PRINT':
      return (
        <svg {...common}>
          <polyline points="6 9 6 2 18 2 18 9" />
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
          <rect x="6" y="14" width="12" height="8" />
        </svg>
      )
    case 'FIND':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      )
    case 'FILTER_TOGGLE':
      return (
        <svg {...common}>
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
      )
    case 'INSERT_CHART':
      return (
        <svg {...common}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      )
    case 'START_PRESENTATION':
    case 'START_CURRENT_SLIDE':
      return (
        <svg {...common}>
          <polygon points="5 3 19 12 5 21 5 3" />
        </svg>
      )
    case 'NEXT_SLIDE':
    case 'NEXT_SHEET':
    case 'FORWARD':
      return (
        <svg {...common}>
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      )
    case 'PREV_SLIDE':
    case 'PREV_SHEET':
    case 'BACK':
      return (
        <svg {...common}>
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
      )
    case 'PAGE_BREAK':
      return (
        <svg {...common}>
          <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="3 3" />
          <polyline points="8 6 12 2 16 6" />
          <polyline points="8 18 12 22 16 18" />
        </svg>
      )
    case 'FONT_INCREASE':
      return <span className="dock-glyph">A+</span>
    case 'FONT_DECREASE':
      return <span className="dock-glyph">A-</span>
    case 'HEADING_1':
      return <span className="dock-glyph">H1</span>
    case 'HEADING_2':
      return <span className="dock-glyph">H2</span>
    case 'AUTOSUM':
      return <span className="dock-glyph">&Sigma;</span>
    case 'FORMAT_CURRENCY':
      return <span className="dock-glyph">$</span>
    case 'FORMAT_PERCENT':
      return <span className="dock-glyph">%</span>
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
        </svg>
      )
  }
}

export const ContextualDock: React.FC<ContextualDockProps> = ({
  profileId,
  onRunAction,
  onClose,
  onInteractiveEnter,
  onInteractiveLeave
}) => {
  const [page, setPage] = useState(0)
  const profile = getAppProfile(profileId)
  const totalPages = Math.max(1, Math.ceil(profile.actions.length / PAGE_SIZE))
  const safePage = page >= totalPages ? 0 : page
  const visibleActions = profile.actions.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  return (
    <aside
      className="dock-wrapper"
      onMouseEnter={onInteractiveEnter}
      onMouseLeave={onInteractiveLeave}
      role="region"
      aria-label={`${profile.displayName} Quick Access`}
    >
      {/* Obsidian Header */}
      <div className="dock-header">
        <div className="dock-title-group">
          <span className="dock-title-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
            </svg>
          </span>
          <span className="dock-title">{profile.displayName}</span>
        </div>

        <div className="dock-header-actions">
          {totalPages > 1 && (
            <div className="dock-pager">
              <button
                type="button"
                className="dock-icon-btn"
                aria-label="Previous page"
                onClick={() => setPage((p) => (p - 1 + totalPages) % totalPages)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <span className="dock-counter-pill">
                {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="dock-icon-btn"
                aria-label="Next page"
                onClick={() => setPage((p) => (p + 1) % totalPages)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          )}
          {onClose && (
            <button
              type="button"
              className="dock-icon-btn"
              title="Hide Quick Access"
              aria-label="Hide Quick Access"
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

      {/* Frosted 2-Column Icon Action Tiles */}
      <div className="dock-grid">
        {visibleActions.map((item) => (
          <button
            key={item.id}
            type="button"
            className="dock-btn"
            title={item.description}
            onClick={() => onRunAction(item)}
          >
            <span className="dock-btn-icon" aria-hidden="true">
              {renderDockIcon(item.id)}
            </span>
            <span className="dock-btn-label">{item.label}</span>
          </button>
        ))}
      </div>

      {/* Matching Minimal Footer */}
      <div className="dock-footer">
        <span className="dock-footer-dot" aria-hidden="true" />
        <span>Quick Access</span>
      </div>
    </aside>
  )
}
