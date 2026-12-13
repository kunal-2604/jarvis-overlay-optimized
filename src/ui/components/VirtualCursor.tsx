import React from 'react'
import type { HandGesture } from '../../vision/handProcessor'

interface VirtualCursorProps {
  visible: boolean
  x: number
  y: number
  gesture: HandGesture
  isDragging: boolean
  dwellProgress: number
  holdProgress: number
}

const SIZE = 20
const HALF = SIZE / 2
const RADIUS = 7
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export const VirtualCursor: React.FC<VirtualCursorProps> = ({
  visible,
  x,
  y,
  gesture,
  isDragging,
  dwellProgress,
  holdProgress
}) => {
  if (!visible) return null

  const progress = isDragging ? 1 : Math.max(dwellProgress, holdProgress)
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress)

  const stateClass = isDragging
    ? 'vc-dragging'
    : gesture === 'PINCH'
      ? 'vc-pinch'
      : gesture === 'OPEN_PALM'
        ? 'vc-palm'
        : 'vc-point'

  return (
    <div
      className={`virtual-cursor ${stateClass}`}
      style={{
        transform: `translate3d(${x - HALF}px, ${y - HALF}px, 0)`
      }}
      aria-hidden="true"
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <circle className="vc-track" cx={HALF} cy={HALF} r={RADIUS} />
        {progress > 0.04 && (
          <circle
            className="vc-progress"
            cx={HALF}
            cy={HALF}
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
          />
        )}
        <circle className="vc-dot" cx={HALF} cy={HALF} r={isDragging ? 3 : 2.2} />
      </svg>
    </div>
  )
}
