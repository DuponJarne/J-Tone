"use client";

import { ReactNode, useEffect, useRef } from "react";

interface StrobeProps {
  /** Afwijking in cents, of null als er niets klinkt. */
  cents: number | null;
  tuned: boolean;
  children: ReactNode;
}

/** Straal en aantal blokjes per ring. */
const BANDS = [
  [31, 12],
  [35.2, 18],
  [39.4, 24],
  [43.6, 32],
  [47.6, 40],
] as const;

/**
 * Graden per seconde. Nooit meer dan een half blokje per beeld bij 30 fps, anders
 * lijkt de buitenste ring de verkeerde kant op te draaien.
 */
const speedFor = (cents: number) => Math.sign(cents) * Math.min(128, 8 + Math.abs(cents) * 2.4);

/** Strobe-tuner: linksom is te laag, rechtsom te hoog, stil is zuiver. */
export function Strobe({ cents, tuned, children }: StrobeProps) {
  const discRef = useRef<SVGSVGElement>(null);
  const motion = useRef({ angle: 0, speed: 0 });
  const target = cents === null || tuned ? 0 : speedFor(cents);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const m = motion.current;
    let last = performance.now();
    let raf = requestAnimationFrame(function turn(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // De disc heeft gewicht: hij komt op gang en remt af
      m.speed += (target - m.speed) * (1 - Math.exp(-dt / 0.14));
      if (target === 0 && Math.abs(m.speed) < 0.4) {
        m.speed = 0;
        return;
      }
      m.angle = (m.angle + m.speed * dt) % 360;
      if (discRef.current) discRef.current.style.transform = `rotate(${m.angle}deg)`;
      raf = requestAnimationFrame(turn);
    });
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <div
      className="cd-strobe"
      data-idle={cents === null ? "" : undefined}
      data-tuned={tuned ? "" : undefined}
    >
      <svg ref={discRef} viewBox="0 0 100 100" aria-hidden="true">
        {BANDS.map(([r, n], i) => (
          <circle
            key={r}
            cx="50"
            cy="50"
            r={r}
            pathLength={n * 2}
            strokeDasharray="1 1"
            data-alt={i % 2 ? "" : undefined}
          />
        ))}
      </svg>
      <div className="cd-disc-sheen" aria-hidden="true" />
      <div className="cd-strobe-note">{children}</div>
    </div>
  );
}
