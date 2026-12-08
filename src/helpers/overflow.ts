/**
 * The `contextoverflow` event: tells the app that the conversation no longer
 * fits the model's context window.
 *
 * Why one object for every provider: the contract suite would see each
 * provider fire and would not notice different math behind it. The rule — a
 * session used more of the window than the window holds — lives only here.
 *
 * How: a session is built as an object of closures, not as an `EventTarget`.
 * So the closures are assigned onto an instance of this class, the way
 * `ProgressMonitor` carries `downloadprogress`.
 */

import type { AiSession } from "../types/session.js";
import type { ContextUsage } from "../types/usage.js";

export const CONTEXT_OVERFLOW = "contextoverflow";

export class ContextEvents extends EventTarget {
  #handler: ((event: Event) => void) | null = null;
  #fired = false;

  /** See `ProgressMonitor.ondownloadprogress`: the only registration that carries the event's type. */
  get oncontextoverflow(): ((event: Event) => void) | null {
    return this.#handler;
  }

  set oncontextoverflow(handler: ((event: Event) => void) | null) {
    if (this.#handler !== null) {
      this.removeEventListener(CONTEXT_OVERFLOW, this.#handler);
    }
    this.#handler = handler;
    if (handler !== null) this.addEventListener(CONTEXT_OVERFLOW, handler);
  }

  /**
   * Called with what the session now holds, after a turn has been charged.
   *
   * Fires at most once. The window does not go back: the backend has already
   * dropped the oldest turns to fit the last one, and every later turn is over
   * the same line. A listener needs to hear once that the conversation started
   * to lose its beginning.
   *
   * `unbounded` and `unknown` never fire — there is no line to cross.
   */
  report(usage: ContextUsage): void {
    if (this.#fired || usage.kind !== "bounded") return;
    // Strictly greater: a transcript that exactly fills the window still fits.
    if (usage.used <= usage.total) return;
    this.announce();
  }

  /**
   * For a backend that decides this itself. The browser fires its own
   * `contextoverflow`; passing it on is more correct than counting again —
   * after the trim the dropped turns are gone, and `used` can be under the
   * window again.
   */
  announce(): void {
    if (this.#fired) return;
    this.#fired = true;
    this.dispatchEvent(new Event(CONTEXT_OVERFLOW));
  }
}

/**
 * A session's closures on top of an event target: the one way to build an
 * `AiSession`, because the contract extends `EventTarget` and an object literal
 * is not one.
 */
export function withEvents(
  events: ContextEvents,
  session: Omit<AiSession, keyof EventTarget | "oncontextoverflow">,
): AiSession {
  return Object.assign(events, session);
}
