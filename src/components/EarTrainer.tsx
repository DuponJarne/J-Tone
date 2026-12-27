"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { Guitar, Hand, RotateCcw, SkipForward, Square } from "lucide-react";
import { Soundfont } from "smplr";
import {
  type EarScale,
  LEVELS,
  type Riff,
  TO_LEVEL_UP,
  degreeOf,
  describeLevel,
  makeRiff,
  missedBy,
  notesInPlay,
  onNeck,
  rootMidi,
} from "@/lib/earRiffs";
import { playPluckedMidi } from "@/lib/fretboardData";
import { CHANGED, EAR_STORE as STORE, SYNCED } from "@/lib/syncKeys";
import { useGuitarNotes } from "@/lib/useGuitarNotes";
import "./cd/fifths.css";
import "./cd/ear.css";

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const WITH_FLATS: Record<EarScale, number[]> = {
  major: [5, 10, 3, 8, 1],
  minor: [2, 7, 0, 5, 10, 3],
};

const SIZE = 480;
const MID = SIZE / 2;
/** Laagste en hoogste noot op de disc; ertussenin de baan waar nog niets gevonden is. */
const LANES = [118, 212] as const;
const TRACK = (LANES[0] + LANES[1]) / 2;
/** De riff vult de disc op een klein stukje na, zodat je ziet waar hij begint. */
const ARC = 336;
const PIT = 32;

const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(MID + Math.cos(a) * r).toFixed(2)} ${(MID + Math.sin(a) * r).toFixed(2)}`;
};
const pit = (from: number, to: number, r: number) =>
  `M${point(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, r)}`;

type Phase = "idle" | "listen" | "answer" | "done";
interface Saved {
  level: number;
  root: number;
  scale: EarScale;
  streak: number;
  clean: number;
}
const FRESH: Saved = { level: 0, root: 9, scale: "minor", streak: 0, clean: 0 };

function load(): Saved {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE) || "{}") as Partial<Saved>;
    const whole = (v: unknown, max: number, or: number) =>
      Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : or;
    return {
      level: whole(raw.level, LEVELS.length - 1, FRESH.level),
      root: whole(raw.root, 11, FRESH.root),
      scale: raw.scale === "major" ? "major" : "minor",
      streak: whole(raw.streak, TO_LEVEL_UP - 1, 0),
      clean: whole(raw.clean, 1e6, 0),
    };
  } catch {
    return FRESH;
  }
}

export function EarTrainer() {
  const [saved, setSaved] = useState<Saved>(FRESH);
  const [phase, setPhase] = useState<Phase>("idle");
  const [byHand, setByHand] = useState(false);
  const [starting, setStarting] = useState(false);
  const [riff, setRiff] = useState<Riff | null>(null);
  const [at, setAt] = useState(0);
  const [shift, setShift] = useState(0);
  const [clean, setClean] = useState(true);
  const [misses, setMisses] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [levelUp, setLevelUp] = useState(false);
  const [sounding, setSounding] = useState(-1);
  const [spin, setSpin] = useState<{ turn: number; seconds: number }>({ turn: 0, seconds: 0 });
  const audio = useRef<AudioContext | null>(null);
  const guitarSound = useRef<ReturnType<typeof Soundfont> | null>(null);
  const loaded = useRef(false);
  const bus = useRef<GainNode | null>(null);
  const timers = useRef<number[]>([]);
  const laps = useRef(0);

  const { level, root, scale } = saved;
  const names = WITH_FLATS[scale].includes(root) ? FLATS : SHARPS;
  const nameOf = (midi: number) => names[midi % 12];
  const deg = (beat: number) => (beat / (riff?.beats ?? 1)) * ARC;

  // Verder waar je op een ander toestel gebleven was, maar nooit midden in een riff
  useEffect(() => {
    if (phase !== "idle") return;
    const refresh = () => setSaved(load());
    refresh();
    window.addEventListener(SYNCED, refresh);
    return () => window.removeEventListener(SYNCED, refresh);
  }, [phase]);
  const save = useCallback((next: Saved) => {
    setSaved(next);
    window.localStorage.setItem(STORE, JSON.stringify({ ...next, at: Date.now() }));
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  const guitar = useGuitarNotes((midi) => judge(midi));

  function hush() {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    guitarSound.current?.stop();
    // Ook wat nog klaarstond
    bus.current?.disconnect();
    bus.current = null;
    setSounding(-1);
  }
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      void audio.current?.close().catch(() => {});
      audio.current = null;
    },
    []
  );

  function ready() {
    if (!audio.current || audio.current.state === "closed") {
      const ctx = new AudioContext();
      audio.current = ctx;
      loaded.current = false;
      const sound = Soundfont(ctx, { instrument: "electric_guitar_clean", volume: 110 });
      guitarSound.current = sound;
      // Lukt het laden niet, dan blijft de eigen snaarklank spelen
      void sound.load.then(() => (loaded.current = true)).catch(() => {});
    }
    void audio.current.resume().catch(() => {});
    return audio.current;
  }

  function sound(ctx: AudioContext, midi: number, time: number, length: number, soft = false) {
    if (loaded.current && guitarSound.current) {
      guitarSound.current.start({ note: midi, time, duration: length, velocity: soft ? 46 : 104 });
      return;
    }
    if (!bus.current) {
      bus.current = ctx.createGain();
      bus.current.connect(ctx.destination);
    }
    playPluckedMidi(ctx, midi, time, length, soft ? 0.06 : 0.24, bus.current);
  }

  /** Eerst het akkoord, zodat je hoort waar "thuis" is; daarna de riff erover. */
  function play(r: Riff, from = 0) {
    hush();
    const ctx = ready();
    guitar.deaf.current = true;
    const beat = 60 / LEVELS[level].bpm;
    const lead = beat * 2;
    const start = ctx.currentTime + 0.08;
    const low = r.root - 12;
    [0, 7, 12, 12 + (r.scale === "minor" ? 3 : 4)].forEach((step, i) =>
      sound(ctx, low + step, start + i * 0.03, lead + r.beats * beat, true)
    );
    setPhase("listen");
    setHint(null);
    laps.current -= 360;
    const lap = laps.current;
    setSpin({ turn: lap, seconds: lead * 0.8 });
    r.notes.forEach((n, i) => {
      sound(ctx, n.midi, start + lead + n.start * beat, n.length * beat * 0.96);
      later((0.08 + lead + n.start * beat) * 1000, () => setSounding(i));
    });
    later((0.08 + lead) * 1000, () => setSpin({ turn: lap - ARC, seconds: r.beats * beat }));
    later((0.08 + lead + r.beats * beat) * 1000 + 260, () => {
      setSounding(-1);
      setPhase("answer");
      aim(r, from);
      guitar.deaf.current = false;
    });
  }

  /** De eerstvolgende noot onder de laser draaien. */
  function aim(r: Riff, index: number) {
    const n = r.notes[index];
    if (n) setSpin({ turn: laps.current - 360 - ((n.start + n.length / 2) / r.beats) * ARC, seconds: 0.5 });
  }

  function fresh(s: Saved = saved) {
    const r = makeRiff(s.level, s.scale, rootMidi(s.root), riff);
    setRiff(r);
    setAt(0);
    setShift(0);
    setClean(true);
    setMisses(0);
    setLevelUp(false);
    return r;
  }

  function judge(midi: number) {
    if (phase !== "answer" || !riff) return;
    const target = riff.notes[at].midi;
    // De eerste noot bepaalt in welk octaaf je speelt
    const octave = at === 0 ? Math.round((midi - target) / 12) * 12 : shift;
    const off = missedBy(midi, target, octave);
    if (off === 0) {
      setShift(midi - target);
      setHint(null);
      setMisses(0);
      setAt(at + 1);
      if (at + 1 < riff.notes.length) aim(riff, at + 1);
      else finish();
      return;
    }
    // De vorige noot klinkt nog na, of je slaat hem nog eens aan om hem te horen
    const before = riff.notes[at - 1];
    if (before && (midi - before.midi) % 12 === 0) return;
    setClean(false);
    const far = Math.abs(off);
    const amount = far === 1 ? "One fret" : far <= 3 ? "A bit" : "Way";
    setHint(`${amount} too ${off > 0 ? "high" : "low"}`);
    if ((misses + 1) % 4 === 0) {
      // Vier keer mis: niet blijven raden, maar nog eens luisteren
      setMisses(0);
      guitar.deaf.current = true;
      later(900, () => play(riff, at));
    } else setMisses(misses + 1);
  }

  function finish() {
    guitar.deaf.current = true;
    setPhase("done");
    const streak = clean ? saved.streak + 1 : 0;
    const up = streak >= TO_LEVEL_UP && level < LEVELS.length - 1;
    const next: Saved = {
      ...saved,
      level: up ? level + 1 : level,
      // Op het hoogste niveau begint de reeks gewoon opnieuw
      streak: streak >= TO_LEVEL_UP ? 0 : streak,
      clean: saved.clean + (clean ? 1 : 0),
    };
    setLevelUp(up);
    save(next);
    setSpin({ turn: laps.current - 720, seconds: 1.4 });
    laps.current -= 720;
    // Vanzelf verder, want je hebt je handen vol
    later(up ? 3000 : 2300, () => nextRef.current());
  }
  // Loopt pas na een nieuwe render af, dus altijd met het niveau van dan
  const nextRef = useRef(() => {});
  nextRef.current = () => play(fresh());

  async function begin(hand: boolean) {
    const ctx = ready();
    if (!hand) {
      setStarting(true);
      const ok = await guitar.start(ctx, guitar.device);
      setStarting(false);
      if (!ok) return;
    } else guitar.stop();
    setByHand(hand);
    play(phase === "idle" || !riff ? fresh() : riff, phase === "done" ? 0 : at);
    if (phase === "done") setAt(0);
  }

  function quit() {
    hush();
    guitar.deaf.current = true;
    guitar.stop();
    setPhase("idle");
    setRiff(null);
    setAt(0);
    setHint(null);
    setSpin({ turn: laps.current, seconds: 0.5 });
  }

  function change(part: Partial<Saved>) {
    const next = { ...saved, ...part, streak: 0 };
    save(next);
    if (phase === "idle") return;
    hush();
    guitar.deaf.current = true;
    later(350, () => nextRef.current());
  }

  function show() {
    if (!riff || phase !== "answer") return;
    const { string, fret } = onNeck(riff.notes[at].midi, riff.root);
    setClean(false);
    setHint(`${string} string, ${fret === 0 ? "open" : `fret ${fret}`}`);
  }

  const running = phase !== "idle";
  const pool = notesInPlay(level, scale, rootMidi(root));
  const lane = (midi: number) => {
    const all = riff ? notesInPlay(level, riff.scale, riff.root) : pool;
    const [lo, hi] = [all[0], all[all.length - 1]];
    const part = Math.min(1, Math.max(0, (midi - lo) / (hi - lo)));
    return LANES[0] + part * (LANES[1] - LANES[0]);
  };
  const headline =
    phase === "idle"
      ? "Hear it, play it"
      : phase === "listen"
        ? "Listen"
        : phase === "done"
          ? levelUp
            ? `Up to level ${level + 1}`
            : clean
              ? "Spot on"
              : "Got it"
          : (hint ?? (at === 0 ? "Your turn" : "Yes, next one"));
  const under =
    phase === "idle"
      ? "You hear a short riff over a chord. Play it back on your guitar, in any octave, and the disc fills in the notes you find."
      : phase === "listen"
        ? `The chord is ${nameOf(root)} ${scale}. The riff comes right after it.`
        : phase === "done"
          ? clean
            ? "No wrong notes. The next riff is on its way."
            : "Play one without a wrong note to work towards the next level."
          : at === 0 && LEVELS[level].fromRoot
            ? `It starts on ${nameOf(root)}. Take your time.`
            : `Note ${at + 1} of ${riff?.notes.length}. Take your time.`;

  return (
    <div className="fifths ear">
      <div>
        <div className="fifths-disc" data-phase={phase}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
            <circle cx={MID} cy={MID} r={236} className="fifths-edge" />
            {[LANES[0], TRACK, LANES[1]].map((r) => (
              <circle key={r} cx={MID} cy={MID} r={r} className="ear-groove" />
            ))}
            <g
              className="ear-spin"
              style={{
                transform: `rotate(${spin.turn}deg)`,
                transitionDuration: `${spin.seconds}s`,
                transitionTimingFunction: phase === "listen" && spin.seconds > 0 ? "linear" : undefined,
              }}
            >
              {riff?.notes.map((n, i) => {
                const found = i < at;
                const from = deg(n.start) + 5;
                const to = deg(n.start + n.length) - 5;
                const mid = (from + to) / 2;
                // Schaal vanuit het midden schuift een putje naar zijn eigen baan
                const r = found ? lane(n.midi) : TRACK;
                return (
                  <g
                    key={i}
                    className="ear-pit"
                    data-found={found ? "" : undefined}
                    data-next={phase === "answer" && i === at ? "" : undefined}
                    data-on={sounding === i ? "" : undefined}
                  >
                    <path d={pit(from, to, TRACK)} strokeWidth={PIT} style={{ "--k": r / TRACK } as CSSProperties} />
                    {found && (
                      <text transform={`rotate(${mid} ${MID} ${MID}) translate(${MID} ${MID - r})`}>
                        {nameOf(n.midi)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
            <circle cx={MID} cy={MID} r={76} className="fifths-hole" />
            <text x={MID} y={MID - 14} className="ear-count">
              {phase === "idle" ? level + 1 : `${at}/${riff?.notes.length ?? 0}`}
            </text>
            <text x={MID} y={MID + 28} className="fifths-mode">
              {phase === "idle" ? "level" : "found"}
            </text>
            {/* De laser: staat stil, de disc draait eronderdoor */}
            <path className="ear-laser" d={`M${MID} 1V${MID - 80}`} data-live={phase === "listen" ? "" : undefined} />
            <path className="ear-tip" d={`M${MID - 9} 0h18l-9 14z`} />
          </svg>
          <div className="cd-disc-sheen" aria-hidden="true" />
        </div>
        <p className="mt-4 text-center text-sm text-ink-muted">
          The higher the note, the closer to the edge.
        </p>
      </div>

      <div className="fifths-info">
        <section className="ear-say">
          <h2 aria-live="polite">{headline}</h2>
          <p>{under}</p>
          {(phase === "listen" || phase === "answer") && !byHand && guitar.listening && (
            <p className="ear-heard">
              <Guitar className="h-4 w-4" aria-hidden="true" />
              {phase !== "answer"
                ? "Your guitar is muted while the riff plays"
                : guitar.heard === null
                  ? "Waiting for your guitar"
                  : `I hear ${nameOf(guitar.heard)}`}
            </p>
          )}
          {guitar.error && (
            <p role="alert" className="ear-error">
              {guitar.error}
            </p>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          {!running ? (
            <>
              <button
                type="button"
                disabled={starting}
                className="jt-btn-primary jt-btn-press inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-lg px-5 text-base font-semibold disabled:opacity-60"
                onClick={() => void begin(false)}
              >
                <Guitar className="h-5 w-5" aria-hidden="true" />
                {starting ? "Waiting for permission" : "Play with my guitar"}
              </button>
              <button type="button" className="ear-btn" disabled={starting} onClick={() => void begin(true)}>
                <Hand className="h-4 w-4" aria-hidden="true" />
                Answer on screen
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="ear-btn"
                disabled={phase === "listen" || phase === "done"}
                onClick={() => riff && play(riff, at)}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Hear it again
              </button>
              <button type="button" className="ear-btn" disabled={phase !== "answer"} onClick={show}>
                Show me this note
              </button>
              <button type="button" className="ear-btn" onClick={() => play(fresh())}>
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                {phase === "done" ? "Next riff" : "Skip"}
              </button>
              <button
                type="button"
                className="ear-btn"
                disabled={starting}
                onClick={() => void begin(!byHand)}
              >
                {byHand ? <Guitar className="h-4 w-4" aria-hidden="true" /> : <Hand className="h-4 w-4" aria-hidden="true" />}
                {byHand ? "Use my guitar" : "Answer on screen"}
              </button>
              <button type="button" className="ear-btn" onClick={quit}>
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Stop
              </button>
            </>
          )}
        </div>

        {running && byHand && (
          <section>
            <h3>Low to high</h3>
            <div className="ear-pads">
              {pool.map((midi) => (
                <button
                  key={midi}
                  type="button"
                  disabled={phase !== "answer"}
                  onClick={() => {
                    const ctx = ready();
                    sound(ctx, midi, ctx.currentTime + 0.01, 0.9);
                    judge(midi);
                  }}
                >
                  <b>{nameOf(midi)}</b>
                </button>
              ))}
            </div>
          </section>
        )}

        {phase === "done" && riff && (
          <section>
            <h3>What you played</h3>
            <ol className="ear-line">
              {riff.notes.map((n, i) => (
                <li key={i}>
                  <b>{nameOf(n.midi)}</b>
                  <span>{degreeOf(n.midi, riff.root)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section>
          <div className="ear-level">
            <h3>Level {level + 1}</h3>
            <span
              className="ear-streak"
              role="img"
              aria-label={`${saved.streak} of ${TO_LEVEL_UP} clean riffs in a row`}
            >
              {Array.from({ length: TO_LEVEL_UP }, (_, i) => (
                <i key={i} data-on={i < saved.streak ? "" : undefined} />
              ))}
            </span>
          </div>
          <p className="text-sm text-ink-muted">
            {describeLevel(level, nameOf(root))}.{" "}
            {level < LEVELS.length - 1
              ? `${TO_LEVEL_UP} clean riffs in a row take you to level ${level + 2}.`
              : "This is the top level."}
            {saved.clean > 0 && ` ${saved.clean} clean so far.`}
          </p>
          <div className="ear-set">
            <label>
              <span>Level</span>
              <select
                className="jt-input"
                value={level}
                onChange={(e) => change({ level: Number(e.target.value) })}
              >
                {LEVELS.map((_, i) => (
                  <option key={i} value={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Key</span>
              <select
                className="jt-input"
                value={root}
                onChange={(e) => change({ root: Number(e.target.value) })}
              >
                {names.map((n, i) => (
                  <option key={i} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sound</span>
              <select
                className="jt-input"
                value={scale}
                onChange={(e) => change({ scale: e.target.value as EarScale })}
              >
                <option value="minor">Minor</option>
                <option value="major">Major</option>
              </select>
            </label>
            {guitar.listening && guitar.devices.length > 1 && (
              <label>
                <span>Input</span>
                <select
                  className="jt-input"
                  value={guitar.device}
                  onChange={(e) => {
                    guitar.choose(e.target.value);
                    void guitar.start(ready(), e.target.value);
                  }}
                >
                  <option value="default">Default</option>
                  {guitar.devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
