// The worker that reads a file: post the bytes, get the file back (see open.ts).
import { packFile } from './open.js';

const scope = self as unknown as { onmessage: (e: MessageEvent<Uint8Array>) => void; postMessage(m: unknown, t: ArrayBuffer[]): void };
scope.onmessage = e => { const { msg, transfer } = packFile(e.data); scope.postMessage(msg, transfer); };
