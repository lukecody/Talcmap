// The network side of map tiles: finding the vector tile address from its TileJSON, and fetching
// one tile politely. Requests are plain GETs with no custom headers (the hosts refuse preflight
// requests), no cookies and no referrer.

import { platform } from '../../../platform/index.js';
import type { FetchedTile } from '../../../platform/index.js';
import { OPENFREEMAP_CREDIT, hostOf, vectorSetting } from '../config.js';

/** Where vector tiles come from, resolved from the TileJSON. */
export interface VectorEndpoint {
  /** Tile address with `{z}`, `{x}` and `{y}`. Versioned: resolve it afresh each session. */
  template: string;
  /** Shallowest zoom served. */
  minZoom: number;
  /** Deepest zoom served. */
  maxZoom: number;
  /** Name of the tile set, for the status line. */
  name: string;
  /** Credit line, as plain text. */
  attribution: string;
  /** The tile set's version, read out of the address when it has one. */
  version?: string;
  /** The layers in the tiles, as the TileJSON lists them. */
  vectorLayers?: unknown[];
}

/** Fills in a tile address. */
export function tileUrl(template: string, z: number, x: number, y: number): string {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

/** HTML credit text as plain text. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&copy;/gi, '©')
    .replace(/&amp;/gi, '&')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Reads a TileJSON document. Throws when it has no usable tile address. */
export function endpointFromTileJson(json: unknown, address: string): VectorEndpoint {
  const doc = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const tiles = Array.isArray(doc['tiles']) ? doc['tiles'] : [];
  const first: unknown = tiles[0];
  if (typeof first !== 'string' || !first.includes('{z}')) {
    throw new Error('The TileJSON has no tile address.');
  }
  const template = new URL(first, address).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
  const host = hostOf(address);
  const version = /\/(\d{8}_\d{6}_[a-z]+|\d{8})\//.exec(template)?.[1];
  const credit = typeof doc['attribution'] === 'string' ? plainText(doc['attribution']) : '';
  const endpoint: VectorEndpoint = {
    template,
    minZoom: typeof doc['minzoom'] === 'number' ? doc['minzoom'] : 0,
    maxZoom: typeof doc['maxzoom'] === 'number' ? doc['maxzoom'] : 14,
    name: typeof doc['name'] === 'string' && doc['name'] ? doc['name'] : host,
    attribution: host.endsWith('openfreemap.org') ? OPENFREEMAP_CREDIT : credit,
  };
  if (version) endpoint.version = version;
  if (Array.isArray(doc['vector_layers'])) endpoint.vectorLayers = doc['vector_layers'];
  return endpoint;
}

const resolved = new Map<string, Promise<VectorEndpoint>>();
const known = new Map<string, VectorEndpoint>();

/**
 * The vector tile endpoint for the configured address. A TileJSON address is fetched once per
 * session (its tile addresses are versioned); an address that is itself a `{z}/{x}/{y}` template
 * is used as it is.
 */
export function vectorEndpoint(signal?: AbortSignal): Promise<VectorEndpoint> {
  const address = vectorSetting();
  let pending = resolved.get(address);
  if (!pending) {
    pending = (async () => {
      if (address.includes('{z}')) {
        const host = hostOf(address);
        return { template: address, minZoom: 0, maxZoom: 14, name: host, attribution: host };
      }
      const response = await fetch(address, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        ...(signal ? { signal } : {}),
      });
      if (!response.ok) throw new Error(`The map server answered ${response.status}.`);
      return endpointFromTileJson(await response.json(), address);
    })();
    resolved.set(address, pending);
    pending.then(
      (endpoint) => known.set(address, endpoint),
      () => resolved.delete(address),
    );
  }
  return pending;
}

/** The endpoint if it has already been resolved this session. Never fetches. */
export function knownVectorEndpoint(): VectorEndpoint | null {
  return known.get(vectorSetting()) ?? null;
}

/** Forgets resolved endpoints (tests, and after the setting changes). */
export function resetEndpoints(): void {
  resolved.clear();
  known.clear();
}

/** Runs tasks a few at a time, first come first served. */
export type Gate = <T>(run: () => Promise<T>) => Promise<T>;

/** A gate that lets `slots` tasks run at once and queues the rest. */
export function createGate(slots: number): Gate {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async (run) => {
    if (busy >= slots) await new Promise<void>((resolve) => waiting.push(resolve));
    else busy++;
    try {
      return await run();
    } finally {
      // A waiting task takes the slot over directly; otherwise it is free again.
      const next = waiting.shift();
      if (next) next();
      else busy--;
    }
  };
}

/** Fetches one tile: the platform's native fetch when it has one, the browser's otherwise. */
export async function fetchTile(url: string, signal?: AbortSignal): Promise<FetchedTile> {
  const machine = platform();
  if (machine.fetchTile) return machine.fetchTile(url, signal);
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    ...(signal ? { signal } : {}),
  });
  const bytes =
    response.ok && response.status !== 204
      ? new Uint8Array(await response.arrayBuffer())
      : new Uint8Array(0);
  const out: FetchedTile = { status: response.status, bytes };
  // Content-Length is the size on the wire (compressed), and readable across origins.
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > 0 && length <= Math.max(bytes.length, 1) * 1.01 + 64) {
    out.transferred = length;
  }
  const retry = Number(response.headers.get('retry-after'));
  if (Number.isFinite(retry) && retry > 0) out.retryAfter = retry;
  return out;
}

/** True when the browser says there is no network at all. */
export function deviceOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Options for {@link fetchTileWithRetry}. */
export interface RetryOptions {
  /** Attempts in all. 3 when absent. */
  attempts?: number;
  /** First wait in milliseconds; it doubles each time. 600 when absent. */
  backoff?: number;
  /** Stops the request and any waiting. */
  signal?: AbortSignal;
  /** Called before each attempt after the first, with the wait in milliseconds. */
  onRetry?: (waitMs: number) => void;
  /** Called before every request that goes out, the first and each retry. */
  onRequest?: () => void;
  /** Sleeps; replaceable in tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Fetches; replaceable in tests. */
  fetcher?: (url: string, signal?: AbortSignal) => Promise<FetchedTile>;
}

/** Waits, or rejects as soon as the signal aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    const stop = (): void => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** True for the error an aborted request throws. */
export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/**
 * Fetches a tile, trying again after a pause when the network fails or the server is busy (429
 * or 5xx). The pause doubles each time, has some jitter, and honours `Retry-After`. A 404 or an
 * empty answer is not an error: the tile simply has nothing in it.
 */
export async function fetchTileWithRetry(
  url: string,
  options: RetryOptions = {},
): Promise<FetchedTile> {
  const attempts = options.attempts ?? 3;
  const wait = options.sleep ?? sleep;
  const get = options.fetcher ?? fetchTile;
  let pause = options.backoff ?? 600;
  let last: unknown = new Error('The tile could not be fetched.');
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let retryAfter = 0;
    try {
      options.onRequest?.();
      const tile = await get(url, options.signal);
      if (tile.status !== 429 && tile.status < 500) return tile;
      last = new Error(`The map server answered ${tile.status}.`);
      retryAfter = (tile.retryAfter ?? 0) * 1000;
    } catch (error) {
      if (isAbort(error)) throw error;
      last = error;
    }
    if (attempt === attempts) break;
    const ms = Math.min(30_000, Math.max(retryAfter, pause * (0.75 + Math.random() * 0.5)));
    options.onRetry?.(ms);
    await wait(ms, options.signal);
    pause *= 2;
  }
  throw last instanceof Error ? last : new Error(String(last));
}
