import { PACKET, RATE, Unpacker } from "./opus";
import { type Recording, STEMS, type Stem } from "./store";

export type GuitarStereoMode = "full" | "sides" | "center" | "left" | "right";

const STEREO_MATRIX: Record<
  GuitarStereoMode,
  { ll: number; rl: number; lr: number; rr: number }
> = {
  full: { ll: 1, rl: 0, lr: 0, rr: 1 },
  // Side = (L - R): cancels center-panned lead/solo while keeping wide L/R rhythm guitars
  sides: { ll: 0.78, rl: -0.78, lr: -0.78, rr: 0.78 },
  // Mid = (L + R): isolates center-panned lead guitar
  center: { ll: 0.55, rl: 0.55, lr: 0.55, rr: 0.55 },
  // Left guitar only (centered so it plays evenly out of both speakers / amp)
  left: { ll: 0.9, rl: 0, lr: 0.9, rr: 0 },
  // Right guitar only (centered)
  right: { ll: 0, rl: 0.9, lr: 0, rr: 0.9 },
};

/** Stukjes van een halve seconde: groot genoeg voor de planning, klein genoeg om snel te starten. */
const BLOCK_PACKETS = 25;
const BLOCK = BLOCK_PACKETS * PACKET;
const AHEAD = 3;

type Block = { buffer: AudioBuffer; filled: number };

/** Speelt de sporen van een opname gelijk af, elk met een eigen volume. */
export class StemPlayer {
  onEnd: (() => void) | null = null;
  playing = false;
  private ctx: AudioContext | null = null;
  private gains = {} as Record<Stem, GainNode>;
  private inputs = {} as Record<Stem, AudioNode>;
  private guitarMatrix: { ll: GainNode; rl: GainNode; lr: GainNode; rr: GainNode } | null = null;
  private stereoMode: GuitarStereoMode = "full";
  private levels = {} as Record<Stem, number>;
  private bytes: Partial<Record<Stem, Uint8Array>> = {};
  private unpackers: Unpacker[] = [];
  private blocks = new Map<string, Block>();
  private sources = new Set<AudioBufferSourceNode>();
  private timer = 0;
  private from = 0;
  private startedAt = 0;
  private next = 0;
  /** Loopt op bij elke start of stop, zodat late stukjes van daarvoor wegvallen */
  private run = 0;

  constructor(private recording: Recording) {}

  get time() {
    if (!this.playing || !this.ctx) return this.from;
    const played = Math.max(0, this.ctx.currentTime - this.startedAt);
    return Math.min(this.recording.duration, this.from + played);
  }

  level(stem: Stem, value: number) {
    this.levels[stem] = value;
    // Ons oor hoort volume niet lineair
    if (this.ctx) this.gains[stem].gain.setTargetAtTime(value ** 2, this.ctx.currentTime, 0.02);
  }

  guitarStereo(mode: GuitarStereoMode) {
    this.stereoMode = mode;
    if (!this.ctx || !this.guitarMatrix) return;
    const m = STEREO_MATRIX[mode];
    const now = this.ctx.currentTime;
    this.guitarMatrix.ll.gain.setTargetAtTime(m.ll, now, 0.02);
    this.guitarMatrix.rl.gain.setTargetAtTime(m.rl, now, 0.02);
    this.guitarMatrix.lr.gain.setTargetAtTime(m.lr, now, 0.02);
    this.guitarMatrix.rr.gain.setTargetAtTime(m.rr, now, 0.02);
  }

  private async wake() {
    if (!this.ctx) {
      const ctx = new AudioContext({ sampleRate: RATE });
      this.ctx = ctx;
      for (const stem of STEMS) {
        const gain = ctx.createGain();
        gain.gain.value = (this.levels[stem] ?? 1) ** 2;
        gain.connect(ctx.destination);
        this.gains[stem] = gain;

        if (stem === "guitar") {
          const splitter = ctx.createChannelSplitter(2);
          const merger = ctx.createChannelMerger(2);
          const m = STEREO_MATRIX[this.stereoMode];
          const ll = ctx.createGain();
          const rl = ctx.createGain();
          const lr = ctx.createGain();
          const rr = ctx.createGain();
          ll.gain.value = m.ll;
          rl.gain.value = m.rl;
          lr.gain.value = m.lr;
          rr.gain.value = m.rr;

          splitter.connect(ll, 0);
          splitter.connect(lr, 0);
          splitter.connect(rl, 1);
          splitter.connect(rr, 1);

          ll.connect(merger, 0, 0);
          rl.connect(merger, 0, 0);
          lr.connect(merger, 0, 1);
          rr.connect(merger, 0, 1);

          merger.connect(gain);
          this.guitarMatrix = { ll, rl, lr, rr };
          this.inputs[stem] = splitter;
        } else {
          this.inputs[stem] = gain;
        }
      }
    }
    await Promise.all([
      this.ctx.resume(),
      ...STEMS.map(async (stem) => {
        this.bytes[stem] ??= new Uint8Array(await this.recording.stems[stem].data.arrayBuffer());
      }),
    ]);
    return this.ctx;
  }

  async play(from = this.from) {
    this.halt();
    this.from = from >= this.recording.duration - 0.3 ? 0 : Math.max(0, from);
    const run = ++this.run;
    this.playing = true;
    const ctx = await this.wake();
    if (run !== this.run) return;
    this.next = Math.floor((this.from * RATE) / BLOCK);
    this.startedAt = Infinity;
    this.unpackers = STEMS.map(
      (stem) =>
        new Unpacker(
          this.bytes[stem]!,
          this.recording.stems[stem].offsets,
          this.next * BLOCK_PACKETS,
          (at, left, right) => run === this.run && this.fill(ctx, stem, at, left, right),
          () => run === this.run && this.stop()
        )
    );
    this.pump();
    this.timer = window.setInterval(() => this.pump(), 60);
  }

  /** Legt uitgepakte samples in hun blok; een pakje kan over een grens vallen. */
  private fill(ctx: AudioContext, stem: Stem, at: number, left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>) {
    for (let done = Math.max(0, this.next * BLOCK - at); done < left.length; ) {
      const n = Math.floor((at + done) / BLOCK);
      const inside = at + done - n * BLOCK;
      const size = Math.min(BLOCK - inside, left.length - done);
      const id = `${stem}${n}`;
      const block = this.blocks.get(id) ?? { buffer: ctx.createBuffer(2, BLOCK, RATE), filled: 0 };
      this.blocks.set(id, block);
      block.buffer.copyToChannel(left.subarray(done, done + size), 0, inside);
      block.buffer.copyToChannel(right.subarray(done, done + size), 1, inside);
      block.filled += size;
      done += size;
    }
  }

  private pump() {
    const ctx = this.ctx!;
    const end = Math.ceil((this.recording.duration * RATE) / BLOCK);
    const wanted = Math.floor(((this.time + AHEAD) * RATE) / BLOCK);
    this.unpackers.forEach((u) => u.until((wanted + 1) * BLOCK_PACKETS));
    while (this.next < end && this.next <= wanted) {
      const blocks = STEMS.map((stem) => this.blocks.get(`${stem}${this.next}`));
      const last = this.next === end - 1;
      // Pas starten als alle sporen dit stukje klaar hebben, anders lopen ze uiteen
      if (blocks.some((b) => !b || (!last && b.filled < BLOCK))) break;
      if (this.startedAt === Infinity) this.startedAt = ctx.currentTime + 0.06;
      const at = this.startedAt + (this.next * BLOCK) / RATE - this.from;
      const late = Math.max(0, ctx.currentTime - at);
      blocks.forEach((block, i) => {
        if (late >= BLOCK / RATE) return;
        const source = ctx.createBufferSource();
        source.buffer = block!.buffer;
        source.connect(this.inputs[STEMS[i]]);
        // Het eerste blok begint meestal halverwege
        const skip = Math.max(late, this.startedAt - at);
        source.start(at + skip, skip);
        source.onended = () => this.sources.delete(source);
        this.sources.add(source);
      });
      STEMS.forEach((stem) => this.blocks.delete(`${stem}${this.next}`));
      this.next++;
    }
    if (this.time >= this.recording.duration - 0.02) {
      this.stop();
      this.from = 0;
      this.onEnd?.();
    }
  }

  private halt() {
    this.run++;
    window.clearInterval(this.timer);
    this.unpackers.forEach((u) => u.close());
    this.unpackers = [];
    this.sources.forEach((s) => s.stop());
    this.sources.clear();
    this.blocks.clear();
  }

  /** Stopt en onthoudt waar je was. */
  stop() {
    this.from = this.time;
    this.playing = false;
    this.halt();
  }

  seek(to: number) {
    const at = Math.min(Math.max(0, to), this.recording.duration - 0.5);
    if (this.playing) return void this.play(at);
    this.from = at;
  }

  dispose() {
    this.stop();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
