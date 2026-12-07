/**
 * Text in, vectors out: the second thing a local model server is asked for,
 * and the thing a retrieval step is built on.
 *
 * A contract of its own rather than a method on `AiSession`. An embedder is
 * another model, loaded on its own and asked something else; it has no
 * transcript, no window that fills turn by turn and no reason to be one call
 * at a time. What it shares with a session is the way in — access, a
 * download that reports progress, open, close — and the failure vocabulary,
 * and those are the same types here.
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
 * An open embedding model.
 *
 * Calls may overlap: nothing is recorded between them, so two at once cannot
 * leave anything half-written, which is what makes a session one-at-a-time.
 */
export interface Embedder {
  /**
   * One vector per text, in the order given, all of one length. The lifecycle
   * checks both and fails the call rather than hand back a list a caller
   * would zip against the wrong texts.
   *
   * The vectors are as the model gives them. Most servers return them at unit
   * length, but the contract does not promise it: a caller that ranks by dot
   * product normalizes once on its side.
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
      /** The monitor first, for the reason it is first on `ModelAccess`: a silent download reads as a hang. */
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

/** One open connection to an embedding model. Close, abort and the shape of the answer are checked around it. */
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
