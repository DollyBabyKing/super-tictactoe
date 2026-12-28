import React from 'react';

export interface ProbPoint {
  x: number;
  o: number;
}

interface WinChartProps {
  points: ProbPoint[];
  title: string;
}

export const WinChart: React.FC<WinChartProps> = ({ points, title }) => {
  const latest = points[points.length - 1] ?? { x: 50, o: 50 };
  const width = 260;
  const height = 110;
  const padX = 8;
  const padY = 10;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toCoords = (vals: number[]) => {
    if (vals.length === 1) {
      const y = padY + (1 - vals[0] / 100) * innerH;
      return `${padX},${y} ${padX + innerW},${y}`;
    }
    return vals
      .map((v, i) => {
        const x = padX + (i / (vals.length - 1)) * innerW;
        const y = padY + (1 - v / 100) * innerH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const xLine = toCoords(points.map((p) => p.x));
  const oLine = toCoords(points.map((p) => p.o));
  const midY = padY + innerH / 2;

  return (
    <div className="panel">
      <h2 className="panel-title">{title}</h2>

      <div className="prob-header">
        <span className="prob-val x">X {latest.x}%</span>
        <span className="prob-val o">O {latest.o}%</span>
      </div>

      <div className="prob-bar" aria-label={`${title}: X ${latest.x}%, O ${latest.o}%`}>
        <div className="prob-fill-x" style={{ width: `${latest.x}%` }} />
        <div className="prob-fill-o" style={{ width: `${latest.o}%` }} />
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="win-chart-svg"
        role="img"
        aria-label={title}
      >
        {/* 50% equilibrium line */}
        <line
          x1={padX}
          y1={midY}
          x2={padX + innerW}
          y2={midY}
          stroke="var(--pencil-soft)"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />

        {/* O probability line */}
        <polyline
          fill="none"
          stroke="var(--ink-o)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={oLine}
          opacity="0.88"
        />

        {/* X probability line */}
        <polyline
          fill="none"
          stroke="var(--ink-x)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={xLine}
        />

        {/* Latest point dots */}
        {(() => {
          const lastX = points.length === 1 ? padX + innerW : padX + innerW;
          const cyX = padY + (1 - latest.x / 100) * innerH;
          const cyO = padY + (1 - latest.o / 100) * innerH;
          return (
            <>
              <circle cx={lastX} cy={cyO} r="3.5" fill="var(--ink-o)" />
              <circle cx={lastX} cy={cyX} r="3.5" fill="var(--ink-x)" />
            </>
          );
        })()}
      </svg>
    </div>
  );
};
