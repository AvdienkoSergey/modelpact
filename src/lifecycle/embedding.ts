/**
 * The embedder's lifecycle, all of it: access, download, open, embed, close.
 * Small enough for one file, where a session's took five, because there is no
 * turn to hold and no transcript to keep.
 *
 * What it guarantees around a backend: a closed embedder refuses, an abort
 * fails the call, an empty list never reaches the model, and an answer with
 * the wrong number of vectors or vectors of different lengths is a failure
 * rather than a list the caller would pair with the wrong texts.
 */

import { abortFailure, linkSignals } from "../helpers/abort.js";
import { ProgressMonitor } from "../helpers/monitor.js";
import { err, ok, type Fraction, type Result } from "../types/foundations.js";
import { failureFromError, type AiFailure } from "../types/failures.js";
import type {
  Embedder,
  EmbedderOptions,
  EmbeddingAccess,
  EmbeddingBackend,
  EmbeddingConnection,
  EmbeddingProvider,
  EmbedOptions,
} from "../types/embedding.js";

const CLOSED_FAILURE: AiFailure = {
  kind: "aborted",
  reason: "the embedder is closed",
};

const ignoreProgress = (): void => undefined;

/** A function and not a property read: the compiler narrows `aborted` across an `await` it cannot see through. */
const isClosed = (closeSignal: AbortSignal): boolean => closeSignal.aborted;

/** The backend's numbers as the caller gets them, or what is wrong with them. */
const toVectors = (
  texts: readonly string[],
  rows: readonly (readonly number[])[],
): Result<readonly Float32Array[], AiFailure> => {
  if (rows.length !== texts.length)
    return err({
      kind: "failed",
      detail: `asked for ${texts.length} vectors, got ${rows.length}`,
    });
  const length = rows[0]?.length ?? 0;
  if (length === 0)
    return err({ kind: "failed", detail: "the model returned empty vectors" });
  const vectors: Float32Array[] = [];
  for (const row of rows) {
    if (row.length !== length)
      return err({
        kind: "failed",
        detail: `vectors of different lengths: ${length} and ${row.length}`,
      });
    if (!row.every(Number.isFinite))
      return err({ kind: "failed", detail: "a vector holds a non-number" });
    vectors.push(Float32Array.from(row));
  }
  return ok(vectors);
};

const embedWith = async (
  connection: EmbeddingConnection,
  closeSignal: AbortSignal,
  texts: readonly string[],
  options?: EmbedOptions,
): Promise<Result<readonly Float32Array[], AiFailure>> => {
  if (isClosed(closeSignal)) return err(CLOSED_FAILURE);
  if (options?.signal?.aborted === true)
    return err(abortFailure(options.signal));
  if (texts.length === 0) return ok([]);
  const signal = linkSignals(closeSignal, options?.signal);
  let rowsResult: Result<readonly (readonly number[])[], AiFailure>;
  try {
    rowsResult = await connection.embed([...texts], signal);
  } catch (error) {
    rowsResult = err(failureFromError(error));
  }
  // An abort wins over whatever the backend made of it: the caller asked for
  // nothing more, and a late answer is not one to hand over.
  if (isClosed(closeSignal)) return err(CLOSED_FAILURE);
  if (signal.aborted) return err(abortFailure(signal));
  if (!rowsResult.ok) return rowsResult;
  return toVectors(texts, rowsResult.value);
};

const openEmbedder = async (
  backend: EmbeddingBackend,
  options: EmbedderOptions | undefined,
  reportProgress: (progress: Fraction) => void,
): Promise<Result<Embedder, AiFailure>> => {
  if (options?.signal?.aborted === true)
    return err(abortFailure(options.signal));
  let connectionResult: Result<EmbeddingConnection, AiFailure>;
  try {
    connectionResult = await backend.connect({
      reportProgress,
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
  } catch (error) {
    return err(failureFromError(error));
  }
  if (!connectionResult.ok) return connectionResult;
  const connection = connectionResult.value;
  const closeController = new AbortController();
  return ok({
    embed: (texts, embedOptions) =>
      embedWith(connection, closeController.signal, texts, embedOptions),
    close: () => {
      if (closeController.signal.aborted) return;
      closeController.abort(new Error(CLOSED_FAILURE.reason));
      connection.dispose();
    },
  });
};

const checkEmbeddingAccess = async (
  backend: EmbeddingBackend,
): Promise<EmbeddingAccess> => {
  const availability = await backend.availability();
  switch (availability.kind) {
    case "unavailable":
      return availability;
    case "ready":
      return {
        kind: "ready",
        open: (options) => openEmbedder(backend, options, ignoreProgress),
      };
    case "needs-download":
      return {
        kind: "needs-download",
        started: availability.started,
        open: (subscribe, options) => {
          const monitor = new ProgressMonitor();
          // Before the first await, as for a session.
          subscribe(monitor);
          return openEmbedder(backend, options, (loaded) =>
            monitor.report(loaded),
          );
        },
      };
  }
};

/** The entry: an embedding backend behind the lifecycle is an `EmbeddingProvider`. */
export const createEmbeddingProvider = (
  backend: EmbeddingBackend,
): EmbeddingProvider => ({
  name: backend.name,
  access: () => checkEmbeddingAccess(backend),
});
