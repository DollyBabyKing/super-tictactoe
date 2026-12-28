import React from 'react';
import type { Player } from '../game/types';

export const XMark: React.FC<{ className?: string; strokeWidth?: number; big?: boolean }> = ({
  className = '',
  strokeWidth = 9,
  big = false,
}) => (
  <svg
    viewBox="0 0 100 100"
    className={className}
    style={{ width: '100%', height: '100%', overflow: 'visible' }}
    aria-label="X"
  >
    <path
      d="M 18 18 Q 48 52 82 82"
      fill="none"
      stroke="var(--ink-x)"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      className={big ? 'draw-stroke-slow' : 'draw-stroke'}
    />
    <path
      d="M 82 18 Q 50 48 18 82"
      fill="none"
      stroke="var(--ink-x)"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      className={big ? 'draw-stroke-slow' : 'draw-stroke'}
      style={{ animationDelay: '0.08s' }}
    />
  </svg>
);

export const OMark: React.FC<{ className?: string; strokeWidth?: number; big?: boolean }> = ({
  className = '',
  strokeWidth = 9,
  big = false,
}) => (
  <svg
    viewBox="0 0 100 100"
    className={className}
    style={{ width: '100%', height: '100%', overflow: 'visible' }}
    aria-label="O"
  >
    <path
      d="M 52 14 C 78 14 88 32 86 52 C 84 74 68 87 48 86 C 26 85 13 69 14 48 C 15 26 30 14 52 14 Z"
      fill="none"
      stroke="var(--ink-o)"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      className={big ? 'draw-stroke-slow' : 'draw-stroke'}
    />
  </svg>
);

function cellCenter(index: number): [number, number] {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return [col * 33.333 + 16.666, row * 33.333 + 16.666];
}

export const StrikeLine: React.FC<{
  line: [number, number, number];
  winner: Player;
  strokeWidth?: number;
}> = ({ line, winner, strokeWidth = 5 }) => {
  const [x1, y1] = cellCenter(line[0]);
  const [x2, y2] = cellCenter(line[2]);
  const color = winner === 'X' ? 'var(--ink-x)' : 'var(--ink-o)';

  return (
    <svg viewBox="0 0 100 100" className="strike-svg" aria-hidden="true">
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className="draw-stroke-slow"
        opacity={0.85}
      />
    </svg>
  );
};
