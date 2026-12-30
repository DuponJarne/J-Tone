/*
 * Een nummer van acht minuten is vijf sporen lang bijna een halve gigabyte. Als Opus is dat een
 * tiende, en de speler pakt telkens maar een paar seconden uit.
 */

export const RATE = 48000;
/** Een pakje is altijd 20 ms */
export const PACKET = 960;
const CONFIG = { codec: "opus", sampleRate: RATE, numberOfChannels: 2 };

export interface Packed {
  data: Blob;
  /** Waar elk pakje begint, met het einde erachter */
  offsets: Uint32Array;
}

export const canPack = async () =>
  typeof AudioEncoder !== "undefined" &&
  !!(await AudioEncoder.isConfigSupported({ ...CONFIG, bitrate: 160_000 }).catch(() => null))?.supported;

export async function pack(buffer: AudioBuffer): Promise<Packed> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let failed: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      chunks.push(bytes);
    },
    error: (err) => (failed = err),
  });
  encoder.configure({ ...CONFIG, bitrate: 160_000 });
  const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const size = PACKET * 25;
  for (let at = 0; at < buffer.length && !failed; at += size) {
    const n = Math.min(size, buffer.length - at);
    const data = new Float32Array(n * 2);
    data.set(left.subarray(at, at + n));
    data.set(right.subarray(at, at + n), n);
    const audio = new AudioData({
      format: "f32-planar",
      sampleRate: RATE,
      numberOfFrames: n,
      numberOfChannels: 2,
      timestamp: Math.round((at / RATE) * 1e6),
      data,
    });
    encoder.encode(audio);
    audio.close();
    while (encoder.encodeQueueSize > 40 && !failed) await new Promise((r) => setTimeout(r, 4));
  }
  if (!failed) await encoder.flush();
  if (failed) throw failed;
  encoder.close();
  const offsets = new Uint32Array(chunks.length + 1);
  chunks.forEach((c, i) => (offsets[i + 1] = offsets[i] + c.length));
  return { data: new Blob(chunks), offsets };
}

/** Pakt vanaf een pakje op volgorde uit en legt alles op zijn plaats in de tijd. */
export class Unpacker {
  private decoder: AudioDecoder;
  private next: number;

  constructor(
    private bytes: Uint8Array,
    private offsets: Uint32Array,
    from: number,
    /** Stereo f32, eerst links dan rechts; `at` is in samples vanaf het begin */
    onAudio: (at: number, left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>) => void,
    onError: (err: unknown) => void
  ) {
    // Opus heeft een aanloopje van 80 ms nodig
    this.next = Math.max(0, from - 4);
    this.decoder = new AudioDecoder({
      output: (audio) => {
        const n = audio.numberOfFrames;
        const [left, right] = [new Float32Array(n), new Float32Array(n)];
        audio.copyTo(left, { planeIndex: 0, format: "f32-planar" });
        audio.copyTo(right, { planeIndex: Math.min(1, audio.numberOfChannels - 1), format: "f32-planar" });
        onAudio(Math.round((audio.timestamp * RATE) / 1e6), left, right);
        audio.close();
      },
      error: onError,
    });
    this.decoder.configure(CONFIG);
  }

  /** Laat uitpakken tot en met dit pakje. */
  until(packet: number) {
    const end = this.offsets.length - 1;
    if (this.decoder.state !== "configured") return;
    for (; this.next <= packet && this.next < end; this.next++) {
      this.decoder.decode(
        new EncodedAudioChunk({
          type: "key",
          timestamp: (this.next * PACKET * 1e6) / RATE,
          data: this.bytes.subarray(this.offsets[this.next], this.offsets[this.next + 1]),
        })
      );
      if (this.next === end - 1) this.decoder.flush().catch(() => {});
    }
  }

  get queueSize() {
    return this.decoder.decodeQueueSize;
  }

  async flush() {
    if (this.decoder.state === "configured") {
      await this.decoder.flush();
    }
  }

  close() {
    if (this.decoder.state !== "closed") this.decoder.close();
  }
}
