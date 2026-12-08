import type { JsonSchema, Result } from "./foundations.js";
import type { AiMessage, ImageInput } from "./messages.js";
import type { ContextUsage } from "./usage.js";
import type { AiFailure } from "./failures.js";

/**
 * Per-session options. Modalities and tools are in `ModelRequest` instead:
 * they decide which model is loaded, not how one session behaves.
 */
export interface SessionOptions {
  /** A field, not a first history entry, so a misplaced system turn cannot be written. */
  readonly system?: string;
  // A plain array, not a non-empty tuple: an empty history is harmless, while a
  // tuple would reject the `AiMessage[]` that any caller holding React state has.
  readonly history?: readonly AiMessage[];
  /** Aborts the create, including a model download in progress. */
  readonly signal?: AbortSignal;
}

/**
 * What a turn is asked: text alone, or text with images. A plain string needs
 * no wrapper.
 *
 * Images are accepted only by a session whose `ModelRequest.inputs` named
 * `image`; anywhere else the turn fails with `unsupported-input`, as the
 * Prompt API throws for an input type it was not told to expect.
 */
export type PromptInput =
  | string
  | {
      readonly content: string;
      readonly images?: readonly ImageInput[];
    };

/**
 * Per-turn options a backend may support, listed in `ModelBackend.options`.
 * Asking for one it does not list fails the turn with `unsupported-config`
 * naming it: honoured or refused, never ignored, as for `schema`.
 */
export type GenerateOption = "maxTokens" | "reasoning";

export interface GenerateOptions {
  readonly signal?: AbortSignal;
  /**
   * The most tokens the answer may take, reasoning included where the model
   * reasons. A turn that reaches it ends there and its answer is recorded with
   * `truncated: true`. A positive integer; anything else is `invalid-input`.
   *
   * A guard against a model that does not stop, not a length setting: the
   * model is not told about it and does not plan its answer to fit it.
   */
  readonly maxTokens?: number;
  /**
   * Whether a model that can reason before answering should do it this turn.
   * Absent leaves it to the model; for some that means every turn and several
   * times the wait. The reasoning is not part of the answer.
   */
  readonly reasoning?: boolean;
  /**
   * `responseConstraint`: it constrains decoding, so the model cannot emit
   * another shape.
   *
   * Honoured or refused, never ignored. A provider that cannot constrain
   * decoding fails the call: an answer in prose would reach the caller's
   * `JSON.parse`, and nothing in the Result would say the constraint was
   * dropped.
   */
  readonly schema?: JsonSchema;
}

/**
 * One generation at a time: while a `prompt` or a `promptStream` runs, both
 * calls fail with `busy`. A session is one transcript, and two turns mixed
 * into it give a history no caller can repair; the refusal is in
 * `src/helpers/lifetime.ts`. This is a runtime guarantee, as on `close`: a
 * type cannot say "not while that promise is pending".
 *
 * Callbacks are fields, not methods: `strictFunctionTypes` checks argument
 * types strictly only on function-typed properties, while method syntax stays
 * bivariant and would let an implementation narrow an argument.
 */
export interface AiSession extends EventTarget {
  /**
   * The transcript has outgrown the window, and the backend drops the oldest
   * turns to fit the newest, without a word. Fires once: the window does not
   * go back under, and every later turn is over the same line.
   *
   * An `onevent` property, not a typed `addEventListener`: see
   * `DownloadMonitor`. The event carries nothing; read `usage()`, which is
   * current when this fires.
   */
  oncontextoverflow: ((event: Event) => void) | null;
  readonly prompt: (
    input: PromptInput,
    options?: GenerateOptions,
  ) => Promise<Result<string, AiFailure>>;
  /**
   * A `ReadableStream`, not a bare async iterable, so the caller keeps `tee()`,
   * `pipeThrough()` and `cancel()`.
   *
   * Read it with a reader loop: Safari has no async iteration of a stream,
   * and `dom.asynciterable` is left out of `lib` so the compiler rejects
   * `for await` here. That loop also has a trap: `break` cancels generation
   * unless you iterate `stream.values({ preventCancel: true })`.
   *
   * Only a failure to start is in the Result. A failure after the first
   * chunk is a stream error holding an `AiError`: a reader has nowhere to put
   * a Result, so this is the one place a failure is thrown.
   */
  readonly promptStream: (
    input: PromptInput,
    options?: GenerateOptions,
  ) => Promise<Result<ReadableStream<string>, AiFailure>>;
  readonly usage: () => ContextUsage;
  /**
   * The conversation so far: what was handed at open, then every completed
   * turn. An aborted or cancelled turn adds nothing, and nothing is ever
   * dropped (`src/helpers/transcript.ts`). An answer cut short says so with
   * `truncated: true`.
   *
   * It lives as long as the session, which is one tab. To survive a reload,
   * the app stores it and hands it back to `open`. Each call is a snapshot:
   * later turns do not write into an array already handed out.
   */
  readonly history: () => readonly AiMessage[];
  /**
   * In-flight and later calls fail with `aborted`, matching `destroy()`.
   *
   * A runtime guarantee only: TypeScript cannot mark a value as spent, so the
   * old reference still type-checks.
   */
  readonly close: () => void;
}

type OpenSession = (
  options?: SessionOptions,
) => Promise<Result<AiSession, AiFailure>>;

/**
 * The download monitor, shaped after the spec's `CreateMonitor`: an
 * `EventTarget` firing `downloadprogress` with a `ProgressEvent`. The
 * browser's own monitor fits too, so a Prompt API provider passes it through
 * (`src/types.test-d.ts` checks this). `src/helpers/monitor.ts` is the
 * implementation for a provider with no browser behind it.
 *
 * `ondownloadprogress` is the whole surface because it is the only typed way
 * in. An `addEventListener` overload narrowed to `downloadprogress` breaks
 * when extending `EventTarget`: the inherited parameter is `EventListener`, a
 * listener taking a `ProgressEvent` is not one, and then neither the
 * implementations nor the ambient `CreateMonitor` fit (TS2420 and TS2322,
 * measured). For several listeners, use `addEventListener` and cast the event.
 *
 * A provider owes a listener: `loaded` is 0..1 and never decreases, `total`
 * is 1. See `DownloadProgressEvent` for why, and `Fraction` for the type.
 */
export interface DownloadMonitor extends EventTarget {
  ondownloadprogress: ((event: ProgressEvent) => void) | null;
}

/**
 * Availability and session creation as one value, not two calls: `open`
 * exists only where opening can work, so opening an unavailable model cannot
 * be written.
 */
export type ModelAccess =
  // A full AiFailure, not a string: the reasons are the same ones any other
  // call fails with.
  | { readonly kind: "unavailable"; readonly reason: AiFailure }
  | { readonly kind: "ready"; readonly open: OpenSession }
  | {
      readonly kind: "needs-download";
      /** True when another caller already started the fetch (`downloading` in the spec). */
      readonly started: boolean;
      /**
       * The monitor is the first argument and required: on this branch the
       * weights are surely being fetched, and a silent download of hundreds
       * of megabytes looks like a frozen UI.
       *
       * A callback that gets the monitor, not a monitor handed back, and it
       * runs before `open` awaits anything: subscribing after the promise
       * settles is subscribing after the download. The spec's `monitor`
       * option works the same way.
       */
      readonly open: (
        monitor: (monitor: DownloadMonitor) => void,
        options?: SessionOptions,
      ) => Promise<Result<AiSession, AiFailure>>;
    };

/**
 * The access kinds under a name, for a `Record` keyed by them or a signature
 * that takes the kind without the payload. Derived, so a new variant cannot
 * be forgotten here.
 *
 * A type, not an enum: a caller's own `"ready"` still passes, needs no import
 * and adds nothing to the bundle. An enum is a nominal value, and a plain
 * `"ready"` would stop being assignable. `FailureKind` and `UsageKind` follow
 * the same rule.
 */
export type AccessKind = ModelAccess["kind"];
