"use client";

import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Play, Square } from "lucide-react";
import {
  type FifthsChord,
  MAJORS,
  MINORS,
  type Mode,
  PROGRESSIONS,
  changedNote,
  chordsOf,
  nameOf,
  rootOf,
  scaleOf,
  signature,
  wrap,
} from "@/lib/fifths";
import { playPluckedMidi } from "@/lib/fretboardData";
import "./cd/fifths.css";

interface FifthsWheelProps {
  onOpenScale: (root: number, scaleId: string) => void;
  onJam: (root: number, mode: Mode) => void;
}

const SIZE = 480;
const MID = SIZE / 2;
const RINGS = { major: [152, 232], minor: [92, 150] } as const;
const BEAT = 1.15;

const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(MID + Math.cos(a) * r).toFixed(2)} ${(MID + Math.sin(a) * r).toFixed(2)}`;
};
const wedge = (from: number, to: number, r0: number, r1: number) =>
  `M${point(from, r0)}L${point(from, r1)}A${r1} ${r1} 0 0 1 ${point(to, r1)}L${point(to, r0)}A${r0} ${r0} 0 0 0 ${point(from, r0)}Z`;

const INTERVALS = { maj: [0, 7, 12, 16, 19], min: [0, 7, 12, 15, 19], dim: [0, 6, 12, 15, 18] };

export function FifthsWheel({ onOpenScale, onJam }: FifthsWheelProps) {
  const [pos, setPos] = useState(1);
  const [mode, setMode] = useState<Mode>("major");
  // Loopt door boven 360, zodat hij altijd de kortste kant op draait
  const [turn, setTurn] = useState(-30);
  const [dragging, setDragging] = useState(false);
  const [sounding, setSounding] = useState<number | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const drag = useRef<{ start: number; turn: number; moved: boolean } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const bus = useRef<GainNode | null>(null);
  const timers = useRef<number[]>([]);

  const chords = useMemo(() => chordsOf(pos, mode), [pos, mode]);
  const scale = scaleOf(pos, mode);
  const { sharp, notes } = signature(pos);
  const key = nameOf(pos, mode);

  function stop() {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    // De noten die al klaarstaan ook stil
    bus.current?.disconnect();
    bus.current = null;
    setPlaying(null);
    setSounding(null);
  }

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      void audio.current?.close().catch(() => {});
      audio.current = null;
    },
    []
  );

  function ready() {
    if (!audio.current || audio.current.state === "closed") audio.current = new AudioContext();
    void audio.current.resume().catch(() => {});
    return audio.current;
  }

  function strum(ctx: AudioContext, chord: FifthsChord, time: number, length: number) {
    if (!bus.current) {
      bus.current = ctx.createGain();
      bus.current.connect(ctx.destination);
    }
    // Grondtoon tussen E2 en D#3, zoals op een gitaar
    const low = 40 + wrap(chord.root - 4);
    INTERVALS[chord.quality].forEach((step, i) =>
      playPluckedMidi(ctx, low + step, time + i * 0.018, length, 0.12, bus.current!)
    );
  }

  function play(chord: FifthsChord, index: number) {
    stop();
    const ctx = ready();
    strum(ctx, chord, ctx.currentTime + 0.02, 1.8);
    setSounding(index);
    timers.current = [window.setTimeout(() => setSounding(null), 1100)];
  }

  function playAll(steps: number[], id: number) {
    const again = playing === id;
    stop();
    if (again) return;
    const ctx = ready();
    const start = ctx.currentTime + 0.06;
    setPlaying(id);
    steps.forEach((step, i) => {
      strum(ctx, chords[step], start + i * BEAT, BEAT * 1.25);
      timers.current.push(window.setTimeout(() => setSounding(step), 60 + i * BEAT * 1000));
    });
    timers.current.push(
      window.setTimeout(() => {
        setPlaying(null);
        setSounding(null);
      }, steps.length * BEAT * 1000 + 200)
    );
  }

  function go(next: number, nextMode: Mode = mode, from = turn) {
    const p = wrap(next);
    if (p !== pos || nextMode !== mode) stop();
    setPos(p);
    setMode(nextMode);
    setTurn(from + ((((-30 * p - from) % 360) + 540) % 360) - 180);
  }

  const angleOf = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return (
      (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) /
      Math.PI
    );
  };

  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: angleOf(e), turn, moved: false };
  }
  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d) return;
    const by = ((((angleOf(e) - d.start) % 360) + 540) % 360) - 180;
    if (!d.moved && Math.abs(by) < 4) return;
    d.moved = true;
    d.start += by;
    d.turn += by;
    setDragging(true);
    setTurn(d.turn);
  }
  function onPointerUp(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d) return;
    if (d.moved) return go(Math.round(-d.turn / 30), mode, d.turn);
    // Een tik: welk vakje ligt hier?
    const box = e.currentTarget.getBoundingClientRect();
    const r =
      (Math.hypot(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2) /
        box.width) *
      SIZE;
    const ring = r > RINGS.major[0] && r < RINGS.major[1] ? "major" : r > RINGS.minor[0] ? "minor" : null;
    if (!ring || r > RINGS.major[1]) return;
    go(Math.round((angleOf(e) + 90 - turn) / 30), ring);
  }

  const spin = { transform: `rotate(${turn}deg)` };
  const upright = { transform: `rotate(${-turn}deg)` };
  const neighbours = [
    { pos: wrap(pos - 1), mode },
    { pos: wrap(pos + 1), mode },
  ];
  const twin: Mode = mode === "major" ? "minor" : "major";

  return (
    <div className="fifths">
      <div>
        <div className="fifths-disc" data-dragging={dragging ? "" : undefined}>
          <svg
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            aria-hidden="true"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              // De vinger scrolt de pagina: dat is geen tik
              const d = drag.current;
              drag.current = null;
              setDragging(false);
              if (d?.moved) go(Math.round(-d.turn / 30), mode, d.turn);
            }}
          >
            <circle cx={MID} cy={MID} r={236} className="fifths-edge" />
            <g className="fifths-spin" style={spin}>
              {(["major", "minor"] as const).flatMap((ring) =>
                MAJORS.map((_, i) => {
                  const step = wrap(i - pos);
                  const chord = chords.find((c) => c.spot?.ring === ring && wrap(c.spot.step) === step);
                  const index = chord ? chords.indexOf(chord) : -1;
                  const [r0, r1] = RINGS[ring];
                  const deg = i * 30;
                  const [x, y] = point(deg, (r0 + r1) / 2 + (chord ? 9 : 0)).split(" ");
                  return (
                    <g
                      key={`${ring}-${i}`}
                      className="fifths-key"
                      data-in={chord ? "" : undefined}
                      data-home={index === 0 ? "" : undefined}
                      data-on={index >= 0 && index === sounding ? "" : undefined}
                    >
                      <path d={wedge(deg - 14.4, deg + 14.4, r0 + 1.5, r1 - 1.5)} />
                      <g style={{ transform: `translate(${x}px, ${y}px)` }}>
                        <text className="fifths-spin" style={upright} fontSize={ring === "major" ? 27 : 20}>
                          {chord?.name ?? (ring === "major" ? MAJORS : MINORS)[i]}
                        </text>
                      </g>
                    </g>
                  );
                })
              )}
            </g>
            {/* Staat stil: de cijfers van de akkoorden die onder het venster draaien */}
            <path className="fifths-window" d={wedge(-45, 45, RINGS.minor[0] - 1, RINGS.major[1] + 3)} />
            {!dragging &&
              chords.map((c, i) => {
                if (!c.spot) return null;
                const [r0, r1] = RINGS[c.spot.ring];
                const [x, y] = point(c.spot.step * 30, (r0 + r1) / 2 - 15).split(" ");
                return (
                  <text key={c.roman} x={x} y={y} className="fifths-roman" data-home={i === 0 ? "" : undefined}>
                    {c.roman}
                  </text>
                );
              })}
            <circle cx={MID} cy={MID} r={84} className="fifths-hole" />
            <text x={MID} y={MID - 6} className="fifths-name">
              {key}
            </text>
            <text x={MID} y={MID + 32} className="fifths-mode">
              {mode}
            </text>
          </svg>
          <div className="cd-disc-sheen" aria-hidden="true" />
        </div>

        <div className="fifths-pick">
          <button type="button" aria-label="One step left on the circle" onClick={() => go(pos - 1)}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <label>
            <span className="sr-only">Key</span>
            <select
              className="jt-input h-11 rounded-lg px-3 text-base font-semibold"
              value={`${mode}-${pos}`}
              onChange={(e) => {
                const [m, p] = e.target.value.split("-");
                go(Number(p), m as Mode);
              }}
            >
              {(["major", "minor"] as const).map((m) => (
                <optgroup key={m} label={m === "major" ? "Major" : "Minor"}>
                  {MAJORS.map((_, p) => (
                    <option key={p} value={`${m}-${p}`}>
                      {nameOf(p, m)} {m}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" aria-label="One step right on the circle" onClick={() => go(pos + 1)}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-3 text-center text-sm text-ink-muted">
          Drag the disc or tap a key. The chords in the window belong together.
        </p>
      </div>

      <div className="fifths-info">
        <section aria-live="polite">
          <h2>
            {key} {mode}
          </h2>
          <p className="fifths-notes">
            {scale.map((n) => (
              <span key={n.name}>{n.name}</span>
            ))}
          </p>
          <p className="text-sm text-ink-muted">
            {notes.length === 0
              ? "No sharps or flats."
              : `${notes.length} ${sharp ? "sharp" : "flat"}${notes.length > 1 ? "s" : ""}: ${notes.join(", ")}.`}
          </p>
        </section>

        <section>
          <h3>Chords in this key</h3>
          <div className="fifths-chords">
            {chords.map((c, i) => (
              <button
                key={c.roman}
                type="button"
                data-on={sounding === i ? "" : undefined}
                aria-label={`Play ${c.name}`}
                onClick={() => play(c, i)}
              >
                <b>{c.name}</b>
                <span>{c.roman}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Progressions that always work</h3>
          <ul className="fifths-runs">
            {PROGRESSIONS[mode].map((p, id) => (
              <li key={p.label}>
                <button
                  type="button"
                  aria-label={playing === id ? `Stop ${p.label}` : `Play ${p.label}`}
                  onClick={() => playAll(p.steps, id)}
                >
                  {playing === id ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                </button>
                <span>{p.label}</span>
                <b>
                  {p.steps.map((s, i) => (
                    <i key={i} data-on={playing === id && sounding === s ? "" : undefined}>
                      {chords[s].name}
                    </i>
                  ))}
                </b>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3>Keys close by</h3>
          <ul className="fifths-near">
            {neighbours.map((n) => {
              const change = changedNote(pos, n.pos);
              return (
                <li key={n.pos}>
                  <button type="button" onClick={() => go(n.pos, n.mode)}>
                    {nameOf(n.pos, n.mode)} {n.mode}
                  </button>
                  {change && (
                    <span>
                      one note changes: {change.old} to {change.next}
                    </span>
                  )}
                </li>
              );
            })}
            <li>
              <button type="button" onClick={() => go(pos, twin)}>
                {nameOf(pos, twin)} {twin}
              </button>
              <span>the same seven notes, a different home</span>
            </li>
          </ul>
        </section>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="jt-btn-primary jt-btn-press inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-4 text-sm font-semibold"
            onClick={() => onJam(rootOf(pos, mode), mode)}
          >
            Jam in {key} {mode}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="jt-btn-press inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-ink/20 px-4 text-sm font-semibold text-ink hover:border-ink/40"
            onClick={() => onOpenScale(rootOf(pos, mode), mode === "major" ? "major" : "natural-minor")}
          >
            Show the scale on the neck
          </button>
        </div>
      </div>
    </div>
  );
}
