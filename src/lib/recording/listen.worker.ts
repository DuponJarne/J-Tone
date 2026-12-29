import { type Heard, type Listening, listen } from "./listen";

self.onmessage = (e: MessageEvent<Listening & { hint?: Heard["meter"] }>) =>
  self.postMessage(listen(e.data, e.data.hint));
