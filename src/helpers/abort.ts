/**
 * Abort helpers for the lifecycle: a failure from an aborted signal, and one
 * signal made from the session's and the caller's.
 *
 * Why: a close must end the running call and refuse the later ones. So the
 * session's own signal goes into every call, linked with the caller's.
 */

import type { AiFailure } from "../types/failures.js";

/** A call, not a property read: across an `await` the type checker treats `signal.aborted` as a constant, and it is not. */
export const isAborted = (signal: AbortSignal): boolean => signal.aborted;

/** The signal's reason as an `aborted` failure; `cause` keeps the original value. */
export function abortFailure(signal: AbortSignal): AiFailure {
  const reason: unknown = signal.reason;
  return {
    kind: "aborted",
    reason: reason instanceof Error ? reason.message : String(reason),
    cause: reason,
  };
}

/**
 * One signal that fires when either fires.
 *
 * Without a caller signal it returns the session's own: `any([s])` makes a new
 * signal and a listener on the old one for nothing. The `reason` is the same
 * object either way — passed by identity, not copied.
 */
export const linkSignals = (
  sessionSignal: AbortSignal,
  callerSignal?: AbortSignal,
): AbortSignal =>
  callerSignal === undefined
    ? sessionSignal
    : AbortSignal.any([sessionSignal, callerSignal]);
