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

import { abortFailure, isAborted, linkSignals } from "../helpers/abort.js";
import { ignoreProgress, subscribeProgress } from "../helpers/monitor.js";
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

/** What is wrong with one row against the length of the first, or null. */
const findRowFault = (
  row: readonly number[],
  length: number,
): string | null => {
  if (row.length !== length)
    return `vectors of different lengths: ${length} and ${row.length}`;
  if (!row.every(Number.isFinite)) return "a vector holds a non-number";
  return null;
};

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
  for (const row of rows) {
    const fault = findRowFault(row, length);
    if (fault !== null) return err({ kind: "failed", detail: fault });
  }
  const vectors = rows.map((row) => Float32Array.from(row));
  return ok(vectors);
};

/** The backend's `embed`, with a throw turned into a failure. */
const callEmbed = async (
  connection: EmbeddingConnection,
  texts: readonly string[],
  signal: AbortSignal,
): Promise<Result<readonly (readonly number[])[], AiFailure>> => {
  try {
    return await connection.embed([...texts], signal);
  } catch (error) {
    return err(failureFromError(error));
  }
};

/** The backend's `connect`, with a throw turned into a failure. */
const callConnect = async (
  backend: EmbeddingBackend,
  options: EmbedderOptions | undefined,
  reportProgress: (progress: Fraction) => void,
): Promise<Result<EmbeddingConnection, AiFailure>> => {
  try {
    return await backend.connect({
      reportProgress,
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
  } catch (error) {
    return err(failureFromError(error));
  }
};

const embedWith = async (
  connection: EmbeddingConnection,
  closeSignal: AbortSignal,
  texts: readonly string[],
  options?: EmbedOptions,
): Promise<Result<readonly Float32Array[], AiFailure>> => {
  if (isAborted(closeSignal)) return err(CLOSED_FAILURE);
  if (options?.signal?.aborted === true)
    return err(abortFailure(options.signal));
  if (texts.length === 0) return ok([]);
  const signal = linkSignals(closeSignal, options?.signal);
  const rowsResult = await callEmbed(connection, texts, signal);
  // An abort wins over whatever the backend made of it: the caller asked for
  // nothing more, and a late answer is not one to hand over.
  if (isAborted(closeSignal)) return err(CLOSED_FAILURE);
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
  const connectionResult = await callConnect(backend, options, reportProgress);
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
          const reportProgress = subscribeProgress(subscribe);
          return openEmbedder(backend, options, reportProgress);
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
