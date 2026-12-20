// Formulas worked out in the worker that read the file: the page asks, draws when the answer is in.
import { Ctx, DateTime, DaxError, type Engine } from 'daxlang';

/** Thrown while drawing when an answer is not in yet; the visual is drawn again once it is. */
export class Need extends Error { constructor(readonly wait: Promise<unknown>) { super('waiting'); } }

/** Values made plain for postMessage: dates and filter contexts lose their class on the way. */
export function toPlain(x: unknown, e: Engine): unknown {
  if (x === null || typeof x !== 'object') return x;
  if (x instanceof DateTime) return { __dt: x.v };
  if (x instanceof Ctx) return { __ctx: e.pack(x) };
  if (ArrayBuffer.isView(x)) return x;
  if (Array.isArray(x)) return x.map(v => toPlain(v, e));
  if (x instanceof Map) return new Map([...x].map(([k, v]) => [k, toPlain(v, e)]));
  if (x instanceof Set) return x;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) o[k] = toPlain(v, e);
  return o;
}

export function fromPlain(x: unknown, e: Engine): unknown {
  if (x === null || typeof x !== 'object') return x;
  if (ArrayBuffer.isView(x)) return x;
  if (Array.isArray(x)) return x.map(v => fromPlain(v, e));
  if (x instanceof Map) return new Map([...x].map(([k, v]) => [k, fromPlain(v, e)]));
  if (x instanceof Set) return x;
  const o = x as Record<string, unknown>;
  if (typeof o.__dt === 'number') return new DateTime(o.__dt);
  if (o.__ctx) return e.unpack(o.__ctx as Parameters<Engine['unpack']>[0]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = fromPlain(v, e);
  return out;
}

function hash(a: ArrayBufferView): string {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < b.length; i++) { h1 = Math.imul(h1 ^ b[i]!, 16777619); h2 = (h2 + b[i]! * (i + 1)) | 0; }
  return `#${b.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}
const keyOf = (x: unknown) => JSON.stringify(x, (_, v) => (ArrayBuffer.isView(v) ? hash(v) : v instanceof Map ? { m: [...v] } : v instanceof Set ? { s: [...v] } : v));

interface Failure { failed: string; dax: boolean }
const CACHE = 600;

/** The page's side: answers by question, kept while the file is open. */
export class Remote {
  /** Set while a visual is drawn: only then are questions sent away. */
  drawing = false;
  gen = 0;
  private cache = new Map<string, unknown>();
  private once = new Map<string, unknown>();
  private pending = new Map<string, Promise<unknown>>();
  private waiting = new Map<number, { key: string; done: (v: unknown) => void; fail: (e: unknown) => void }>();
  private next = 0;
  constructor(private readonly w: Worker, private readonly engine: () => Engine) {
    w.onmessage = (ev: MessageEvent<{ id: number; value?: unknown; failed?: string; dax?: boolean; cancelled?: boolean }>) => {
      const m = ev.data, p = this.waiting.get(m.id);
      if (!p) return;
      this.waiting.delete(m.id);
      if (this.pending.get(p.key)) this.pending.delete(p.key);
      if (m.cancelled) { p.fail(new Error('cancelled')); return; }
      // Big answers (a whole table as CSV) are handed over once, not kept.
      if (m.failed === undefined && (p.key.startsWith('csv') || (p.key.startsWith('data') && ((m.value as { rows?: unknown[] })?.rows?.length ?? 0) > 4000))) this.once.set(p.key, m.value); else this.keep(p.key, m.failed !== undefined ? { failed: m.failed, dax: !!m.dax } : m.value);
      p.done(undefined);
    };
  }

  private keep(key: string, v: unknown) {
    this.cache.set(key, v);
    if (this.cache.size > CACHE) this.cache.delete(this.cache.keys().next().value!);
  }

  /** The answer when it is known, the local result when not drawing; otherwise asks and throws Need. */
  run<T>(op: string, args: unknown[], local: () => T): T {
    if (!this.drawing) return local();
    const e = this.engine(), plain = toPlain(args, e), key = `${op}\u0001${keyOf(plain)}`;
    if (this.once.has(key)) { const v = this.once.get(key); this.once.delete(key); return fromPlain(v, e) as T; }
    if (this.cache.has(key)) {
      const v = this.cache.get(key);
      // Seen recently: move it to the end.
      this.cache.delete(key); this.cache.set(key, v);
      const f = v as Failure | undefined;
      if (f && typeof f === 'object' && 'failed' in f) throw f.dax ? new DaxError(f.failed) : new Error(f.failed);
      return fromPlain(v, e) as T;
    }
    let p = this.pending.get(key);
    if (!p) {
      const id = this.next++;
      p = new Promise((done, fail) => this.waiting.set(id, { key, done, fail }));
      p.catch(() => undefined);
      this.pending.set(key, p);
      this.w.postMessage({ call: id, gen: this.gen, op, args: plain });
    }
    throw new Need(p);
  }

  /** Drop the questions of a page no longer shown. */
  cancel() {
    this.gen++;
    this.pending.clear();
    this.w.postMessage({ cancel: this.gen });
  }

  /** The data seen changed (a role): nothing known so far holds. */
  reset(message: unknown) {
    this.cancel();
    this.cache.clear(); this.once.clear();
    this.w.postMessage(message);
  }

  destroy() { this.w.terminate(); for (const p of this.waiting.values()) p.fail(new Error('closed')); this.waiting.clear(); }
}
