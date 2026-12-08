/**
 * Download progress for a provider without a browser: an `EventTarget` that
 * fires `downloadprogress`, like the Prompt API's `CreateMonitor`.
 *
 * Why: an app listens to the same kind of object whether the model comes from
 * the browser or not. Both satisfy `DownloadMonitor` (`../types/session.ts`);
 * `src/types.test-d.ts` checks the ambient declaration against it.
 *
 * Node 22 has no global `ProgressEvent` (`Event`, `EventTarget` and
 * `CustomEvent` exist), and the vitest suites run in node. So the event is an
 * `Event` subclass with the `ProgressEvent` fields a listener reads.
 * `CustomEvent` would put the numbers under `detail`, where code written
 * against the spec does not look.
 */

import type { Fraction } from "../types/foundations.js";
import type { DownloadMonitor } from "../types/session.js";

/** Progress for the `ready` branch, where there is nothing to download. */
export const ignoreProgress = (): void => undefined;

export const DOWNLOAD_PROGRESS = "downloadprogress";

/**
 * `total` is 1 and `loaded` is the ratio, so `e.loaded / e.total` and a bare
 * `e.loaded` give the same number — the Prompt API docs use both. MDN gives
 * this normalization on `ProgressEvent`: "if using 1 as a total, then loaded
 * would be a decimal value between 0 and 1".
 */
export class DownloadProgressEvent extends Event {
  readonly lengthComputable = true;
  readonly total = 1;

  constructor(readonly loaded: Fraction) {
    super(DOWNLOAD_PROGRESS);
  }
}

/**
 * Our `CreateMonitor`. `report` is not in `DownloadMonitor`: code that holds
 * the contract type can listen but cannot fake progress
 * (`src/types.test-d.ts` checks this).
 */
export class ProgressMonitor extends EventTarget implements DownloadMonitor {
  #handler: ((event: ProgressEvent) => void) | null = null;
  #loaded: Fraction | null = null;

  /**
   * `EventTarget` gives no `onevent` property: only platform interfaces have
   * one. It is a listener registration behind an accessor — a second
   * assignment replaces, null unsubscribes. It also carries the event's type,
   * which `addEventListener` cannot: see `DownloadMonitor`.
   */
  get ondownloadprogress(): ((event: ProgressEvent) => void) | null {
    return this.#handler;
  }

  set ondownloadprogress(handler: ((event: ProgressEvent) => void) | null) {
    if (this.#handler !== null) {
      this.removeEventListener(
        DOWNLOAD_PROGRESS,
        this.#handler as EventListener,
      );
    }
    this.#handler = handler;
    if (handler !== null) {
      this.addEventListener(DOWNLOAD_PROGRESS, handler as EventListener);
    }
  }

  /** Progress that does not move forward is dropped: the contract promises non-decreasing values. */
  report(loaded: Fraction): void {
    if (this.#loaded !== null && loaded <= this.#loaded) return;
    this.#loaded = loaded;
    this.dispatchEvent(new DownloadProgressEvent(loaded));
  }
}

/**
 * Gives the caller a new monitor and returns the function that reports into it.
 * Call it before the first `await`: a subscription after the promise settles
 * comes after the download.
 */
export const subscribeProgress = (
  subscribe: (monitor: DownloadMonitor) => void,
): ((loaded: Fraction) => void) => {
  const monitor = new ProgressMonitor();
  subscribe(monitor);
  return (loaded) => monitor.report(loaded);
};
