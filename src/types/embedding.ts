/**
 * The contract for an embedding model: text in, vectors out, for a retrieval
 * step.
 *
 * Why separate from `AiSession`: an embedder is another model, loaded on its
 * own. It has no transcript, no window that fills turn by turn, and no reason
 * to run one call at a time. It shares with a session the way in (access, a
 * download with progress, open, close) and the failure types.
 *
 * The lifecycle around a backend is `../lifecycle/embedding.ts`.
 */

import type { Fraction, Result } from "./foundations.js";
import type { AiFailure } from "./failures.js";
import type { Availability } from "./backend.js";
import type { ProviderName } from "./provider.js";
import type { DownloadMonitor } from "./session.js";

export interface EmbedOptions {
  readonly signal?: AbortSignal;
}

export interface EmbedderOptions {
  /** Aborts the open, including a model download in progress. */
  readonly signal?: AbortSignal;
}

/**
 * An open embedding model. Calls may overlap: unlike a session, there is no
 * transcript that two calls could leave half-written.
 */
export interface Embedder {
  /**
   * One vector per text, in the order given, all of one length. The lifecycle
   * checks both and fails the call rather than return a list a caller would
   * pair with the wrong texts.
   *
   * The vectors are as the model gives them. Most servers return unit length,
   * but the contract does not promise it: a caller that ranks by dot product
   * normalizes them itself.
   *
   * An empty list answers an empty list without reaching the model.
   */
  readonly embed: (
    texts: readonly string[],
    options?: EmbedOptions,
  ) => Promise<Result<readonly Float32Array[], AiFailure>>;
  /** In-flight and later calls fail with `aborted`. Closing twice is a no-op. */
  readonly close: () => void;
}

type OpenEmbedder = (
  options?: EmbedderOptions,
) => Promise<Result<Embedder, AiFailure>>;

/** `ModelAccess` for an embedder: `open` exists only where opening can work. */
export type EmbeddingAccess =
  | { readonly kind: "unavailable"; readonly reason: AiFailure }
  | { readonly kind: "ready"; readonly open: OpenEmbedder }
  | {
      readonly kind: "needs-download";
      readonly started: boolean;
      /** The monitor first, as on `ModelAccess`. */
      readonly open: (
        monitor: (monitor: DownloadMonitor) => void,
        options?: EmbedderOptions,
      ) => Promise<Result<Embedder, AiFailure>>;
    };

export interface EmbeddingProvider {
  readonly name: ProviderName;
  readonly access: () => Promise<EmbeddingAccess>;
}

// --- For a backend author ---

export interface EmbeddingConnectOptions {
  /** Already subscribed to when `connect` runs; a no-op on the `ready` branch. */
  readonly reportProgress: (progress: Fraction) => void;
  readonly signal?: AbortSignal;
}

/** One open connection to an embedding model. The lifecycle checks close, abort and the answer's shape around it. */
export interface EmbeddingConnection {
  /**
   * Never called with an empty list. Plain number arrays are accepted, since
   * that is what JSON gives; the lifecycle copies them into `Float32Array`.
   */
  readonly embed: (
    texts: readonly string[],
    signal: AbortSignal,
  ) => Promise<Result<readonly (readonly number[])[], AiFailure>>;
  /** Called once, from `close`. */
  readonly dispose: () => void;
}

export interface EmbeddingBackend {
  readonly name: ProviderName;
  readonly availability: () => Availability | Promise<Availability>;
  /** Downloads if it must, reporting through `reportProgress`, then connects. */
  readonly connect: (
    options: EmbeddingConnectOptions,
  ) => Promise<Result<EmbeddingConnection, AiFailure>>;
}
