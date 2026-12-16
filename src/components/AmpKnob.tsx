"use client";

import { useRef, useState } from "react";

interface AmpKnobProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

const TICK_STEPS = 19; // 1.0 to 10.0 in 0.5 increments

function snapHalf(v: number): number {
  return Math.round(Math.max(1.0, Math.min(10.0, v)) * 2) / 2;
}

export function AmpKnob({ label, value, onChange }: AmpKnobProps) {
  const clamped = Math.max(1.0, Math.min(10.0, value));
  const norm = (clamped - 1) / 9;
  const angleDeg = -135 + norm * 270;
  const [dragging, setDragging] = useState(false);

  const dragStartRef = useRef<{ y: number; startVal: number } | null>(null);

  const cx = 52;
  const cy = 52;
  const rTickOuter = 44;
  const rTickInnerMajor = 37.5;
  const rTickInnerMinor = 40;
  const rKnob = 28;

  const angleRad = ((angleDeg - 90) * Math.PI) / 180;
  const pxStart = cx + Math.cos(angleRad) * 9;
  const pyStart = cy + Math.sin(angleRad) * 9;
  const pxEnd = cx + Math.cos(angleRad) * (rKnob - 4.5);
  const pyEnd = cy + Math.sin(angleRad) * (rKnob - 4.5);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, startVal: clamped };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const deltaY = start.y - e.clientY;
    const next = snapHalf(start.startVal + deltaY / 18);
    if (next !== clamped) onChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      onChange(snapHalf(clamped + 0.5));
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(snapHalf(clamped - 0.5));
    } else if (e.key === "Home") {
      e.preventDefault();
      onChange(1.0);
    } else if (e.key === "End") {
      e.preventDefault();
      onChange(10.0);
    }
  };

  return (
    <div className="flex flex-col items-center py-2">
      {/* Direct-drag rotary hardware knob */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label} knob`}
        aria-valuemin={1}
        aria-valuemax={10}
        aria-valuenow={clamped}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        title="Drag up/down or use arrow keys to turn"
        className={`relative touch-none select-none rounded-full focus-visible:outline-none ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <svg width="104" height="104" viewBox="0 0 104 104" className="block">
          <defs>
            <radialGradient id={`knob-cap-${label}`} cx="38%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#2e2b27" />
              <stop offset="55%" stopColor="#191714" />
              <stop offset="100%" stopColor="#0d0c0a" />
            </radialGradient>
            <linearGradient id={`knob-rim-${label}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(245,241,234,0.28)" />
              <stop offset="100%" stopColor="rgba(245,241,234,0.04)" />
            </linearGradient>
            <filter id={`knob-shadow-${label}`} x="-20%" y="-20%" width="140%" height="145%">
              <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.7" />
            </filter>
          </defs>

          {/* 19 calibrated dial ticks (1.0 to 10.0) */}
          {Array.from({ length: TICK_STEPS }).map((_, i) => {
            const frac = i / (TICK_STEPS - 1);
            const deg = -135 + frac * 270;
            const rad = ((deg - 90) * Math.PI) / 180;
            const isMajor = i % 2 === 0;
            const isLit = frac <= norm + 0.001;
            const rIn = isMajor ? rTickInnerMajor : rTickInnerMinor;
            const x1 = cx + Math.cos(rad) * rIn;
            const y1 = cy + Math.sin(rad) * rIn;
            const x2 = cx + Math.cos(rad) * rTickOuter;
            const y2 = cy + Math.sin(rad) * rTickOuter;
            return (
              <line
                key={i}
                x1={x1.toFixed(1)}
                y1={y1.toFixed(1)}
                x2={x2.toFixed(1)}
                y2={y2.toFixed(1)}
                stroke={
                  isLit
                    ? isMajor
                      ? "#dc2626"
                      : "rgba(220,38,38,0.68)"
                    : isMajor
                      ? "var(--knob-tick-major)"
                      : "var(--knob-tick-minor)"
                }
                strokeWidth={isMajor ? "1.8" : "1.1"}
                strokeLinecap="round"
              />
            );
          })}

          {/* Min / Max silkscreen scale markers */}
          <text
            x="20"
            y="92"
            textAnchor="middle"
            fill="var(--ink-dim)"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
            fontWeight="700"
          >
            1
          </text>
          <text
            x="84"
            y="92"
            textAnchor="middle"
            fill="var(--ink-dim)"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
            fontWeight="700"
          >
            10
          </text>

          {/* Skirted amplifier knob body */}
          <g filter={`url(#knob-shadow-${label})`}>
            <circle
              cx={cx}
              cy={cy}
              r={rKnob + 3.5}
              fill="#0b0a09"
              stroke="rgba(245,241,234,0.08)"
              strokeWidth="1"
            />
            <circle
              cx={cx}
              cy={cy}
              r={rKnob}
              fill={`url(#knob-cap-${label})`}
              stroke={`url(#knob-rim-${label})`}
              strokeWidth="1.4"
            />
            {/* Inner machined groove */}
            <circle
              cx={cx}
              cy={cy}
              r={rKnob - 6}
              fill="none"
              stroke="rgba(0,0,0,0.45)"
              strokeWidth="1"
            />
          </g>

          {/* Ivory Fender-style pointer line */}
          <line
            x1={pxStart.toFixed(1)}
            y1={pyStart.toFixed(1)}
            x2={pxEnd.toFixed(1)}
            y2={pyEnd.toFixed(1)}
            stroke={dragging ? "#ef4444" : "#f5f1ea"}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx={cx} cy={cy} r="2.6" fill="#2b2824" stroke="rgba(245,241,234,0.2)" strokeWidth="0.8" />
        </svg>
      </div>

      {/* Clean tabular numeric readout */}
      <div className="mt-1 font-mono text-base font-bold text-[#f5f1ea] tabular-nums">
        {clamped.toFixed(1)}
      </div>

      {/* Silkscreened control label */}
      <div className="mt-0.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#9e968c] uppercase">
        {label}
      </div>
    </div>
  );
}
