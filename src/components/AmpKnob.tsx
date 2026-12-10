"use client";

interface AmpKnobProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

export function AmpKnob({ label, value, onChange }: AmpKnobProps) {
  const clamped = Math.max(1.0, Math.min(10.0, value));
  const angleDeg = -135 + ((clamped - 1) / 9) * 270;
  const angleRad = ((angleDeg - 90) * Math.PI) / 180;

  const cx = 44;
  const cy = 44;
  const rOuter = 34;
  const rInner = 23;

  const pxStart = cx + Math.cos(angleRad) * 8;
  const pyStart = cy + Math.sin(angleRad) * 8;
  const pxEnd = cx + Math.cos(angleRad) * (rInner - 4);
  const pyEnd = cy + Math.sin(angleRad) * (rInner - 4);

  const circumference = 2 * Math.PI * rOuter;
  const arcTotal = circumference * (270 / 360);
  const arcFill = arcTotal * ((clamped - 1) / 9);
  const gap = circumference - arcFill;

  return (
    <div className="flex flex-col items-center rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-4 transition-colors duration-150 hover:border-white/[0.14]">
      <svg width="88" height="88" viewBox="0 0 88 88" className="select-none">
        <circle
          cx={cx}
          cy={cy}
          r={rOuter}
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="4.5"
          strokeDasharray={`${arcTotal.toFixed(1)} ${circumference.toFixed(1)}`}
          strokeLinecap="round"
          transform={`rotate(135 ${cx} ${cy})`}
        />
        <circle
          cx={cx}
          cy={cy}
          r={rOuter}
          fill="none"
          stroke="#dc2626"
          strokeWidth="4.5"
          strokeDasharray={`${arcFill.toFixed(1)} ${gap.toFixed(1)}`}
          strokeLinecap="round"
          transform={`rotate(135 ${cx} ${cy})`}
        />
        <circle
          cx={cx}
          cy={cy}
          r={rInner}
          fill="#0d1016"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.5"
        />
        <line
          x1={pxStart.toFixed(1)}
          y1={pyStart.toFixed(1)}
          x2={pxEnd.toFixed(1)}
          y2={pyEnd.toFixed(1)}
          stroke="#ef4444"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="2.8" fill="rgba(255,255,255,0.45)" />
      </svg>

      <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
        {clamped.toFixed(1)}
      </div>
      <div className="text-[11px] font-medium tracking-[0.14em] text-slate-400 uppercase">
        {label}
      </div>

      <input
        type="range"
        min={1}
        max={10}
        step={0.5}
        value={clamped}
        aria-label={`${label} setting`}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="mt-3 h-1 w-full cursor-pointer"
      />
    </div>
  );
}
