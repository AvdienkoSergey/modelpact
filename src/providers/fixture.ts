/**
 * What the mocks share: a clock, a branch for `access`, and a download that
 * only reports. Each mock supplies the model; this file supplies the staging.
 */

import { fraction, type Fraction } from "../types/foundations.js";
import type { Availability } from "../types/backend.js";

/** Which branch a mock's `access` takes. */
export type MockAccess = "ready" | "unavailable" | "needs-download";

/** Rejects with the signal's reason on abort, so a mock can be interrupted mid-wait. */
export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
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

export const toAvailability = (
  access: MockAccess | undefined,
): Availability => {
  if (access === "unavailable")
    return { kind: "unavailable", reason: { kind: "unsupported" } };
  if (access === "needs-download")
    return { kind: "needs-download", started: false };
  return { kind: "ready" };
};

/** One step per `delayMs`; a step outside 0..1 is skipped, as junk from a real backend would be. */
export const reportDownload = async (
  steps: readonly number[],
  delayMs: number,
  reportProgress: (loaded: Fraction) => void,
): Promise<void> => {
  for (const step of steps) {
    await sleep(delayMs);
    const progress = fraction(step);
    if (progress !== null) reportProgress(progress);
  }
};
