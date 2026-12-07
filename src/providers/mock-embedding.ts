/**
 * An embedder with nothing behind it, for the reason `./mock.ts` exists: to
 * hold the embedding contract still on every commit.
 *
 * The vectors are a bag of hashed words, so texts that share words point the
 * same way and a test can rank by them — enough to stage a retrieval step
 * without a model, and nothing like what a model would return.
 */

import { fraction, ok, type Result } from "../types/foundations.js";
import type { AiFailure } from "../types/failures.js";
import type {
  EmbeddingBackend,
  EmbeddingConnectOptions,
  EmbeddingConnection,
  EmbeddingProvider,
} from "../types/embedding.js";
import type { Availability } from "../types/backend.js";
import { createEmbeddingProvider } from "../lifecycle/embedding.js";

export interface MockEmbeddingConfig {
  /** Length of every vector. */
  readonly dimensions?: number;
  /** Which branch `access` takes; `ready` unless said otherwise. */
  readonly access?: "ready" | "unavailable" | "needs-download";
  /** Progress to report before opening on the `needs-download` branch. */
  readonly downloadSteps?: readonly number[];
  /** Milliseconds per call, and per download step; what makes "in flight" reachable. */
  readonly delayMs?: number;
}

const DEFAULTS = {
  dimensions: 16,
  downloadSteps: [0, 0.5, 1] as readonly number[],
  delayMs: 1,
};

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });

/** FNV-1a: a stable bucket for a word, the same in every runtime. */
const hashWord = (word: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    hash ^= word.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

const embedText = (text: string, dimensions: number): number[] => {
  const vector = new Array<number>(dimensions).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const word of words) {
    const bucket = hashWord(word) % dimensions;
    vector[bucket] = (vector[bucket] ?? 0) + 1;
  }
  // An empty text still gets a direction, so no vector is all zeros.
  if (words.length === 0) vector[0] = 1;
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
};

const getAvailability = (config: MockEmbeddingConfig): Availability => {
  if (config.access === "unavailable")
    return { kind: "unavailable", reason: { kind: "unsupported" } };
  if (config.access === "needs-download")
    return { kind: "needs-download", started: false };
  return { kind: "ready" };
};

const connectMock = async (
  config: MockEmbeddingConfig,
  options: EmbeddingConnectOptions,
): Promise<Result<EmbeddingConnection, AiFailure>> => {
  const delayMs = config.delayMs ?? DEFAULTS.delayMs;
  if (config.access === "needs-download") {
    for (const step of config.downloadSteps ?? DEFAULTS.downloadSteps) {
      await sleep(delayMs);
      const progress = fraction(step);
      if (progress !== null) options.reportProgress(progress);
    }
  }
  const dimensions = config.dimensions ?? DEFAULTS.dimensions;
  return ok({
    embed: async (texts, signal) => {
      await sleep(delayMs, signal);
      return ok(texts.map((text) => embedText(text, dimensions)));
    },
    dispose: () => undefined,
  });
};

export function makeMockEmbeddingProvider(
  config: MockEmbeddingConfig = {},
): EmbeddingProvider {
  const backend: EmbeddingBackend = {
    name: "mock",
    availability: () => getAvailability(config),
    connect: (options) => connectMock(config, options),
  };
  return createEmbeddingProvider(backend);
}
