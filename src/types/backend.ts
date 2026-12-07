/**
 * What a backend supplies; `../lifecycle` turns it into an `AiProvider`.
 *
 * The contract's runtime guarantees — one generation at a time, an abort that
 * leaves the session open, a close that refuses everything after it, an
 * overflow that fires once — are implemented once, in `../lifecycle/01_access.ts`
 * through `05_close.ts`. A backend never sees them: it says what the model is
 * and how to talk to it, and the order of calls is the lifecycle's business.
 */

import type { Fraction, JsonSchema, Result } from "./foundations.js";
import type { AiFailure } from "./failures.js";
import type {
  AiMessage,
  ImageInput,
  Modality,
  ModelRequest,
} from "./messages.js";
import type { ProviderName } from "./provider.js";
import type { GenerateOption, SessionOptions } from "./session.js";
import type { ContextUsage } from "./usage.js";

/** `ModelAccess` without `open`; the lifecycle attaches that. */
export type Availability =
  | { readonly kind: "unavailable"; readonly reason: AiFailure }
  | { readonly kind: "ready" }
  | { readonly kind: "needs-download"; readonly started: boolean };

export interface ConnectOptions {
  /** The request `access` was asked with; the Prompt API wants it again as `expectedInputs`. */
  readonly request: ModelRequest;
  readonly session: SessionOptions;
  /** Already subscribed to when `connect` runs; a no-op on the `ready` branch. */
  readonly reportProgress: (progress: Fraction) => void;
  /** For a backend that hears its own overflow event. Idempotent. */
  readonly reportOverflow: () => void;
}

export interface GenerateRequest {
  /** The session's lifetime linked with the call's own; pass it on wherever the backend can be interrupted. */
  readonly signal: AbortSignal;
  readonly schema?: JsonSchema;
  /**
   * Every completed turn before this one, starting from what `connect` was
   * handed; `input` is not in it. A backend that keeps its own record, as the
   * Prompt API does, ignores this — a stateless one sends it whole.
   */
  readonly history: readonly AiMessage[];
  /**
   * The images that came with `input`. Present only when the session asked
   * for the `image` modality at `access` and the call sent some; the
   * lifecycle refuses the rest before the backend is called.
   */
  readonly images?: readonly ImageInput[];
  /** Present only for a backend that lists `maxTokens` in `options`; already checked to be a positive integer. */
  readonly maxTokens?: number;
  /** Present only for a backend that lists `reasoning` in `options`. */
  readonly reasoning?: boolean;
  /**
   * Say that the answer stopped for want of tokens rather than because the
   * model ended it. Idempotent; a turn of several rounds that is cut in any of
   * them is cut. The lifecycle records it on the answer when the turn
   * completes, and forgets it when the turn does not.
   */
  readonly reportTruncated: () => void;
}

/** One open connection to a model. Busy, abort and usage are checked around these calls, not inside them. */
export interface ModelConnection {
  readonly generateStream: (
    input: string,
    request: GenerateRequest,
  ) => Promise<Result<ReadableStream<string>, AiFailure>>;
  /** Absent, `prompt` drains `generateStream`; present for a backend with a cheaper whole-answer call. */
  readonly generateWhole?: (
    input: string,
    request: GenerateRequest,
  ) => Promise<Result<string, AiFailure>>;
  readonly usage: () => ContextUsage;
  /** Called once, from `close`. */
  readonly dispose: () => void;
}

export interface ModelBackend {
  readonly name: ProviderName;
  /** What the model can be asked for; a request outside it is refused before `availability` runs. */
  readonly modalities: readonly Modality[];
  /**
   * True for a backend whose transport executes tools, itself or through the
   * platform. Absent or false, a request carrying tools is refused before
   * `availability` runs, the way an unserved modality is.
   */
  readonly tools?: boolean;
  /**
   * The per-turn options this backend honours. One a call asks for and this
   * does not list fails the turn with `unsupported-config` before the backend
   * sees it, so a backend written before an option existed refuses it rather
   * than ignoring it.
   */
  readonly options?: readonly GenerateOption[];
  readonly availability: (
    request: ModelRequest,
  ) => Availability | Promise<Availability>;
  /** Downloads if it must, reporting through `reportProgress`, then connects. */
  readonly connect: (
    options: ConnectOptions,
  ) => Promise<Result<ModelConnection, AiFailure>>;
}
