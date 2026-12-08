/**
 * The abort mechanics every provider shares: one session-wide signal mixed
 * into every generation, so a close ends the in-flight calls and the later
 * ones alike.
 */

import type { AiFailure } from "../types/failures.js";

/** Read through a call: to the checker `signal.aborted` is a constant across an `await`, and it is not. */
export const isAborted = (signal: AbortSignal): boolean => signal.aborted;

export function abortFailure(signal: AbortSignal): AiFailure {
  const reason: unknown = signal.reason;
  return {
    kind: "aborted",
    reason: reason instanceof Error ? reason.message : String(reason),
    cause: reason,
  };
}

/**
 * Skips `AbortSignal.any` when there is nothing to link: `any([s])` allocates
 * a fresh signal and a listener on the original, for nothing. The `reason`
 * survives either way — it propagates by identity, not by copy.
 */
export const linkSignals = (
  sessionSignal: AbortSignal,
  callerSignal?: AbortSignal,
): AbortSignal =>
  callerSignal === undefined
    ? sessionSignal
    : AbortSignal.any([sessionSignal, callerSignal]);
