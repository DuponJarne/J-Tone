/**
 * Browser WebHID + Protobuf protocol client for Fender Mustang LT25.
 *
 * Protocol framing, FenderMessageLT wire schema, and handshake logic adapted
 * from `ltamp-js` (MIT License, Copyright (c) 2026 Branimir Kirilov).
 * Works in Chromium browsers (Chrome, Edge, Brave, Opera) over Micro-USB.
 */

export const FENDER_VENDOR_ID = 0x1ed8;
export const LT25_PRODUCT_ID = 0x0037;

const REPORT_SIZE = 64;
const MAX_CHUNK = 61;
const FrameTag = { Start: 0x33, Continue: 0x34, End: 0x35 } as const;

// Minimal WebHID DOM typings (not always present in default TypeScript lib.dom)
export interface WebHIDDevice extends EventTarget {
  readonly opened: boolean;
  readonly productId: number;
  readonly productName: string;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
}

interface WebHIDInputReportEvent extends Event {
  readonly device: WebHIDDevice;
  readonly reportId: number;
  readonly data: DataView;
}

interface WebHIDConnectionEvent extends Event {
  readonly device: WebHIDDevice;
}

interface WebHIDApi extends EventTarget {
  getDevices(): Promise<WebHIDDevice[]>;
  requestDevice(options: {
    filters: Array<{ vendorId?: number; productId?: number }>;
  }): Promise<WebHIDDevice[]>;
}

function getHidApi(): WebHIDApi | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { hid?: WebHIDApi }).hid;
}

export function isWebHidSupported(): boolean {
  return getHidApi() !== undefined;
}

export async function requestLt25Device(): Promise<WebHIDDevice | undefined> {
  const api = getHidApi();
  if (!api) {
    throw new Error(
      "WebHID is not supported in this browser. Use Chrome or Edge on desktop."
    );
  }
  const devices = await api.requestDevice({
    filters: [{ vendorId: FENDER_VENDOR_ID, productId: LT25_PRODUCT_ID }],
  });
  return devices[0];
}

export async function getGrantedLt25Devices(): Promise<WebHIDDevice[]> {
  const api = getHidApi();
  if (!api) return [];
  const devices = await api.getDevices();
  return devices.filter((d) => d.productId === LT25_PRODUCT_ID);
}

// ---------- 64-byte HID Framing ----------

function framePayload(payload: Uint8Array): Uint8Array[] {
  const chunks = Math.max(1, Math.ceil(payload.length / MAX_CHUNK));
  const reports: Uint8Array[] = [];
  for (let i = 0; i < chunks; i++) {
    const chunk = payload.subarray(i * MAX_CHUNK, (i + 1) * MAX_CHUNK);
    const tag =
      i === chunks - 1
        ? FrameTag.End
        : i === 0
          ? FrameTag.Start
          : FrameTag.Continue;
    const report = new Uint8Array(REPORT_SIZE);
    report[0] = tag;
    report[1] = chunk.length;
    report.set(chunk, 2);
    reports.push(report);
  }
  return reports;
}

class Deframer {
  private buffer: number[] = [];

  push(report: Uint8Array, hasReportId: boolean): Uint8Array | undefined {
    const offset = hasReportId ? 1 : 0;
    const tag = report[offset];
    const length = report[offset + 1];
    if (length === undefined || offset + 2 + length > report.length) {
      return undefined;
    }
    const value = report.subarray(offset + 2, offset + 2 + length);

    switch (tag) {
      case FrameTag.Start:
        this.buffer = [...value];
        return undefined;
      case FrameTag.Continue:
        this.buffer.push(...value);
        return undefined;
      case FrameTag.End: {
        this.buffer.push(...value);
        const message = Uint8Array.from(this.buffer);
        this.buffer = [];
        return message;
      }
      default:
        return undefined;
    }
  }
}

// ---------- Minimal Protobuf Wire Codec ----------

const WireType = { Varint: 0, LengthDelimited: 2 } as const;

class ProtoWriter {
  private bytes: number[] = [];

  varint(value: number | bigint): this {
    let v = BigInt.asUintN(64, BigInt(value));
    const hi = BigInt(0x80);
    const mask = BigInt(0x7f);
    const seven = BigInt(7);
    while (v >= hi) {
      this.bytes.push(Number(v & mask) | 0x80);
      v >>= seven;
    }
    this.bytes.push(Number(v));
    return this;
  }

  tag(field: number, wireType: number): this {
    return this.varint((field << 3) | wireType);
  }

  bytesField(field: number, data: Uint8Array): this {
    this.tag(field, WireType.LengthDelimited).varint(data.length);
    for (let i = 0; i < data.length; i++) {
      this.bytes.push(data[i]);
    }
    return this;
  }

  finish(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

interface RawField {
  field: number;
  wireType: number;
  int?: bigint;
  bytes?: Uint8Array;
}

function readVarint(buf: Uint8Array, pos: number): [bigint, number] {
  let result = BigInt(0);
  let shift = BigInt(0);
  const seven = BigInt(7);
  const maxShift = BigInt(63);
  for (;;) {
    if (pos >= buf.length) throw new Error("Truncated varint");
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) return [result, pos];
    shift += seven;
    if (shift > maxShift) throw new Error("Varint too long");
  }
}

function readFields(buf: Uint8Array): RawField[] {
  const out: RawField[] = [];
  let pos = 0;
  const three = BigInt(3);
  const sevenMask = BigInt(7);
  while (pos < buf.length) {
    const [key, p1] = readVarint(buf, pos);
    pos = p1;
    const field = Number(key >> three);
    const wireType = Number(key & sevenMask);
    switch (wireType) {
      case WireType.Varint: {
        const [int, p2] = readVarint(buf, pos);
        pos = p2;
        out.push({ field, wireType, int });
        break;
      }
      case WireType.LengthDelimited: {
        const [len, p2] = readVarint(buf, pos);
        const end = p2 + Number(len);
        if (end > buf.length) throw new Error("Truncated length-delimited field");
        out.push({ field, wireType, bytes: buf.subarray(p2, end) });
        pos = end;
        break;
      }
      case 1:
        pos += 8;
        break;
      case 5:
        pos += 4;
        break;
      default:
        throw new Error(`Unsupported protobuf wire type ${wireType}`);
    }
  }
  return out;
}

// ---------- FenderMessageLT Schema ----------

type Scalar = "bool" | "int32" | "string" | "enum";
type Shape = Record<string, readonly [field: number, type: Scalar]>;

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

const ResponseType = { UNSOLICITED: 0, NOT_LAST_ACK: 1, IS_LAST_ACK: 2 } as const;

const ModalContext = {
  SYNC_BEGIN: 0,
  SYNC_END: 1,
} as const;

const ModalState = { OK: 0, FAIL: 1 } as const;

const UnsupportedStatusNames: Record<number, string> = {
  0: "UNSUPPORTED",
  1: "FAILED",
  2: "INVALID_PARAM",
  3: "INVALID_NODE_ID",
  4: "PARAM_OUT_OF_BOUNDS",
  5: "FACTORY_RESTORE_IN_PROGRESS",
};

const requestShape = { request: [1, "bool"] } as const;

const Payloads = {
  presetJSONMessage: [31, { data: [1, "string"], slotIndex: [2, "int32"] }],
  currentPresetStatus: [
    32,
    {
      currentPresetData: [1, "string"],
      currentSlotIndex: [2, "int32"],
      currentPresetDirtyStatus: [3, "bool"],
    },
  ],
  loadPreset: [33, { presetIndex: [1, "int32"] }],
  currentLoadedPresetIndexStatus: [37, { currentLoadedPresetIndex: [1, "int32"] }],
  presetSavedStatus: [50, { name: [1, "string"], slot: [2, "int32"] }],
  savePresetAs: [
    55,
    { presetData: [1, "string"], isLoadPreset: [2, "bool"], presetSlot: [3, "int32"] },
  ],
  newPresetSavedStatus: [56, { presetData: [1, "string"], presetSlot: [2, "int32"] }],
  auditionPreset: [58, { presetData: [1, "string"] }],
  auditionPresetStatus: [59, { presetData: [1, "string"] }],
  exitAuditionPreset: [60, { exit: [1, "bool"] }],
  exitAuditionPresetStatus: [61, { isSuccess: [1, "bool"] }],
  auditionStateRequest: [62, requestShape],
  auditionStateStatus: [63, { isAuditioning: [1, "bool"] }],
  productIdentificationStatus: [100, { id: [1, "string"] }],
  productIdentificationRequest: [101, requestShape],
  firmwareVersionRequest: [102, requestShape],
  firmwareVersionStatus: [103, { version: [1, "string"] }],
  currentPresetRequest: [104, requestShape],
  retrievePreset: [105, { slot: [1, "int32"] }],
  modalStatusMessage: [113, { context: [1, "enum"], state: [2, "enum"] }],
  unsupportedMessageStatus: [200, { status: [1, "enum"] }],
  heartbeat: [201, { dummyField: [1, "bool"] }],
} as const satisfies Record<string, readonly [number, Shape]>;

type PayloadName = keyof typeof Payloads;

type ScalarValue<T extends Scalar> = T extends "string"
  ? string
  : T extends "bool"
    ? boolean
    : number;

type PayloadOf<N extends PayloadName> = {
  [K in keyof (typeof Payloads)[N][1]]: (typeof Payloads)[N][1][K] extends readonly [
    number,
    infer T extends Scalar,
  ]
    ? ScalarValue<T>
    : never;
};

interface DecodedMessage<N extends PayloadName = PayloadName> {
  responseType: number;
  name: N;
  payload: Partial<PayloadOf<N>>;
}

const byFieldNumber = new Map<number, PayloadName>(
  Object.entries(Payloads).map(([name, [num]]) => [num, name as PayloadName])
);

function encodeMessage<N extends PayloadName>(
  name: N,
  payload: Partial<PayloadOf<N>>,
  responseType: number = ResponseType.UNSOLICITED
): Uint8Array {
  const [fieldNumber, shape] = Payloads[name] as readonly [number, Shape];
  const inner = new ProtoWriter();
  for (const [key, [field, type]] of Object.entries(shape)) {
    const value = (payload as Record<string, unknown>)[key];
    if (value === undefined) continue;
    if (type === "string") {
      inner.bytesField(field, textEncoder.encode(value as string));
    } else {
      inner
        .tag(field, WireType.Varint)
        .varint(type === "bool" ? (value ? 1 : 0) : (value as number));
    }
  }
  return new ProtoWriter()
    .tag(1, WireType.Varint)
    .varint(responseType)
    .bytesField(fieldNumber, inner.finish())
    .finish();
}

function decodePayload(shape: Shape, fields: RawField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, [field, type]] of Object.entries(shape)) {
    let raw: RawField | undefined;
    for (let i = fields.length - 1; i >= 0; i--) {
      if (fields[i].field === field) {
        raw = fields[i];
        break;
      }
    }
    if (!raw) continue;
    if (type === "string") out[key] = raw.bytes ? textDecoder.decode(raw.bytes) : "";
    else if (type === "bool") out[key] = raw.int !== BigInt(0);
    else out[key] = Number(BigInt.asIntN(32, raw.int ?? BigInt(0)));
  }
  return out;
}

function decodeMessage(buf: Uint8Array): DecodedMessage | undefined {
  let responseType: number = ResponseType.UNSOLICITED;
  let result: DecodedMessage | undefined;
  for (const f of readFields(buf)) {
    if (f.field === 1 && f.wireType === WireType.Varint) {
      responseType = Number(f.int);
      continue;
    }
    const name = byFieldNumber.get(f.field);
    if (!name || !f.bytes) continue;
    const shape = Payloads[name][1] as Shape;
    result = {
      responseType,
      name,
      payload: decodePayload(shape, readFields(f.bytes)) as never,
    };
  }
  if (result) result.responseType = responseType;
  return result;
}

// ---------- High-level LT25 WebHID Session ----------

export interface AmpSlotSummary {
  slot: number;
  name: string;
  isEmpty: boolean;
  rawJson: string;
}

interface PendingRequest {
  expect: readonly PayloadName[];
  resolve: (msg: DecodedMessage) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const SILENCE_LIMIT_MS = 8000;
const REQUEST_TIMEOUT_MS = 2500;
const HEARTBEAT_INTERVAL_MS = 1000;

function assertSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 1 || slot > 60) {
    throw new RangeError(`Preset slot must be 1–60, got ${slot}`);
  }
}

export function isPresetJsonBlank(json: string): boolean {
  try {
    const parsed = JSON.parse(json) as {
      info?: { displayName?: string };
      audioGraph?: {
        nodes?: Array<{
          nodeId?: string;
          FenderId?: string;
          dspUnitParameters?: Record<string, unknown>;
        }>;
      };
    };
    const nodes = parsed.audioGraph?.nodes ?? [];
    if (nodes.length !== 5) return false;
    return nodes.every((n) => {
      if (n.nodeId !== "amp") return n.FenderId === "DUBS_Passthru";
      if (n.FenderId !== "DUBS_LinearGain") return false;
      const p = n.dspUnitParameters ?? {};
      return (
        p.cabsimType === "none" &&
        p.gain === 0.5 &&
        p.treb === 0.5 &&
        p.mid === 0.5 &&
        p.bass === 0.5 &&
        p.volume === 0
      );
    });
  } catch {
    return false;
  }
}

export function extractPresetDisplayName(json: string): string {
  try {
    const parsed = JSON.parse(json) as { info?: { displayName?: string } };
    return (parsed.info?.displayName ?? "").trim() || "UNNAMED";
  } catch {
    return "UNKNOWN";
  }
}

export class Lt25Session {
  private readonly deframer = new Deframer();
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private pending?: PendingRequest;
  private queue: Promise<unknown> = Promise.resolve();
  private writing: Promise<void> = Promise.resolve();
  private closed = false;
  private lastWrite = 0;
  private stale = false;
  private disconnectListeners = new Set<() => void>();

  private readonly onInputReport = (event: Event) => {
    const { device, data } = event as WebHIDInputReportEvent;
    if (device !== this.device) return;
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    // On Windows, WebHID reports from the LT25 often include a leading 0x00 report ID.
    const msgBytes = this.deframer.push(bytes, bytes[0] === 0x00);
    if (msgBytes) this.dispatch(msgBytes);
  };

  private readonly onDeviceDisconnect = (event: Event) => {
    if ((event as WebHIDConnectionEvent).device === this.device) {
      this.handleFatalError(new Error("Mustang LT25 was disconnected."));
      for (const fn of this.disconnectListeners) fn();
    }
  };

  private constructor(public readonly device: WebHIDDevice) {
    device.addEventListener("inputreport", this.onInputReport);
    getHidApi()?.addEventListener("disconnect", this.onDeviceDisconnect);
  }

  static async open(device: WebHIDDevice): Promise<Lt25Session> {
    if (!device.opened) {
      try {
        await device.open();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Could not open Mustang LT25 (${msg}). Close Fender Tone Desktop or any other tab using the amp, then try again.`
        );
      }
    }
    const session = new Lt25Session(device);
    try {
      await session.connect();
      return session;
    } catch (err) {
      await session.close().catch(() => {});
      throw err;
    }
  }

  onDisconnect(cb: () => void): () => void {
    this.disconnectListeners.add(cb);
    return () => this.disconnectListeners.delete(cb);
  }

  private async connect(): Promise<void> {
    await this.enqueue(() => this.sync());
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (this.closed) return;
      if (this.stale || Date.now() - this.lastWrite > SILENCE_LIMIT_MS) {
        this.enqueue(() => this.resyncIfStale()).catch(() => {});
      } else {
        this.send("heartbeat", { dummyField: true }).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeatTimer);
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new Error("Connection closed"));
      this.pending = undefined;
    }
    this.device.removeEventListener("inputreport", this.onInputReport);
    getHidApi()?.removeEventListener("disconnect", this.onDeviceDisconnect);
    await this.queue.catch(() => {});
    if (this.device.opened) {
      await this.device.close();
    }
  }

  async firmwareVersion(): Promise<string> {
    const reply = await this.request(
      "firmwareVersionRequest",
      { request: true },
      ["firmwareVersionStatus"]
    );
    return reply.payload.version ?? "";
  }

  async currentPreset(): Promise<{ slot: number; json: string; dirty: boolean }> {
    const reply = await this.request(
      "currentPresetRequest",
      { request: true },
      ["currentPresetStatus"]
    );
    return {
      slot: reply.payload.currentSlotIndex ?? 1,
      json: reply.payload.currentPresetData ?? "",
      dirty: reply.payload.currentPresetDirtyStatus ?? false,
    };
  }

  async getPreset(slot: number): Promise<{ slot: number; json: string }> {
    assertSlot(slot);
    const reply = await this.request("retrievePreset", { slot }, [
      "presetJSONMessage",
    ]);
    return {
      slot: reply.payload.slotIndex ?? slot,
      json: reply.payload.data ?? "",
    };
  }

  async scanAllSlots(
    onProgress?: (loaded: number, total: number) => void
  ): Promise<AmpSlotSummary[]> {
    const results: AmpSlotSummary[] = [];
    for (let slot = 1; slot <= 60; slot++) {
      if (this.closed) break;
      const { json } = await this.getPreset(slot);
      results.push({
        slot,
        name: extractPresetDisplayName(json),
        isEmpty: isPresetJsonBlank(json),
        rawJson: json,
      });
      onProgress?.(slot, 60);
    }
    return results;
  }

  async audition(presetJson: string): Promise<void> {
    await this.request("auditionPreset", { presetData: presetJson }, [
      "auditionPresetStatus",
    ]);
  }

  async exitAudition(): Promise<void> {
    await this.request("exitAuditionPreset", { exit: true }, [
      "exitAuditionPresetStatus",
    ]);
  }

  async savePreset(
    slot: number,
    presetJson: string,
    loadAfterSave = true
  ): Promise<void> {
    assertSlot(slot);
    await this.request(
      "savePresetAs",
      {
        presetData: presetJson,
        isLoadPreset: loadAfterSave,
        presetSlot: slot,
      },
      ["newPresetSavedStatus", "presetSavedStatus"]
    );
  }

  async loadPreset(slot: number): Promise<number> {
    assertSlot(slot);
    const reply = await this.request("loadPreset", { presetIndex: slot }, [
      "currentLoadedPresetIndexStatus",
      "currentPresetStatus",
    ]);
    const p = reply.payload as Record<string, number | undefined>;
    return p.currentLoadedPresetIndex ?? p.currentSlotIndex ?? slot;
  }

  private async writeReport(report: Uint8Array): Promise<void> {
    const data = new Uint8Array(REPORT_SIZE);
    data.set(report.subarray(0, REPORT_SIZE));
    await this.device.sendReport(0, data);
  }

  private send<N extends PayloadName>(
    name: N,
    payload: Partial<PayloadOf<N>>
  ): Promise<void> {
    if (this.closed) {
      return Promise.reject(new Error("Amp connection is closed."));
    }
    const reports = framePayload(encodeMessage(name, payload));
    const write = async () => {
      for (const report of reports) {
        await this.writeReport(report);
      }
      this.lastWrite = Date.now();
    };
    const result = this.writing.then(write, write);
    this.writing = result.catch(() => {});
    return result;
  }

  private request<N extends PayloadName, R extends PayloadName>(
    name: N,
    payload: Partial<PayloadOf<N>>,
    expect: readonly R[]
  ): Promise<DecodedMessage<R>> {
    return this.enqueue(async () => {
      await this.resyncIfStale();
      return this.exchange(name, payload, expect);
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => {});
    return result;
  }

  private async sync(): Promise<void> {
    for (const context of [ModalContext.SYNC_BEGIN, ModalContext.SYNC_END]) {
      await this.exchange(
        "modalStatusMessage",
        { context, state: ModalState.OK },
        ["modalStatusMessage"]
      );
    }
    this.stale = false;
  }

  private async resyncIfStale(): Promise<void> {
    if (this.stale || Date.now() - this.lastWrite > SILENCE_LIMIT_MS) {
      await this.sync();
    }
  }

  private exchange<N extends PayloadName, R extends PayloadName>(
    name: N,
    payload: Partial<PayloadOf<N>>,
    expect: readonly R[]
  ): Promise<DecodedMessage<R>> {
    return new Promise<DecodedMessage<R>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = undefined;
        this.stale = true;
        reject(new Error(`Amp did not respond to ${name}. Check USB cable.`));
      }, REQUEST_TIMEOUT_MS);
      this.pending = {
        expect,
        resolve: resolve as (m: DecodedMessage) => void,
        reject,
        timer,
      };
      this.send(name, payload).catch((err) => {
        clearTimeout(timer);
        this.pending = undefined;
        reject(err);
      });
    });
  }

  private handleFatalError(err: Error): void {
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(err);
      this.pending = undefined;
    }
    clearInterval(this.heartbeatTimer);
    this.closed = true;
  }

  private dispatch(bytes: Uint8Array): void {
    let message: DecodedMessage | undefined;
    try {
      message = decodeMessage(bytes);
    } catch {
      return;
    }
    if (!message || !this.pending) return;

    const pending = this.pending;
    if (pending.expect.includes(message.name)) {
      clearTimeout(pending.timer);
      this.pending = undefined;
      pending.resolve(message);
    } else if (message.name === "unsupportedMessageStatus") {
      clearTimeout(pending.timer);
      this.pending = undefined;
      const code = (message.payload as { status?: number }).status ?? 0;
      const reason = UnsupportedStatusNames[code] ?? `CODE_${code}`;
      pending.reject(new Error(`Mustang LT25 rejected the request (${reason}).`));
    }
  }
}
