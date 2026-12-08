/**
 * A session is idle, generating, or closed: one value, not three flags.
 *
 * Why: separate flags (a `running` name, an `aborted` signal, a `disposed`
 * boolean) let every mix compile — closed but busy, a turn with no signal to
 * end it, an `end()` from an old turn freeing the one that runs now. Here the
 * phase is a union, and the running phase carries the signal that ends it. The
 * turn is its own token: `end` compares identity, so an old hook frees nothing.
 *
 * Shared, not written per provider: the contract suite would see each one
 * refuse and would not notice that they refuse different things.
 */

import { err, ok, type Result } from "../types/foundations.js";
import type { AiFailure } from "../types/failures.js";
import { abortFailure, linkSignals } from "./abort.js";

/** The two contract calls that generate; `usage` and `close` never conflict. */
export type GeneratingCall = "prompt" | "promptStream";

/** Proof that the door was open: the only way to hold one is `begin` agreeing. */
export interface RunningTurn {
  readonly callName: GeneratingCall;
  /** The session's own abort linked with the caller's; hand this to the backend. */
  readonly signal: AbortSignal;
}

type Phase =
  | { readonly kind: "idle" }
  | {
      readonly kind: "generating";
      readonly turn: RunningTurn;
      /** Aborted by `close`, by nothing else. */
      readonly abortController: AbortController;
    }
  | { readonly kind: "closed" };

export interface SessionLifetime {
  /** A running turn, or what this call owes the caller: `busy` while another runs, `aborted` once closed. */
  readonly begin: (
    callName: GeneratingCall,
    signal?: AbortSignal,
  ) => Result<RunningTurn, AiFailure>;
  /** Ignored unless `turn` is the one running, which is what keeps an abandoned turn from freeing its successor. */
  readonly end: (turn: RunningTurn) => void;
  /** `closed-now` once per session; the caller releases the model on that one. */
  readonly close: () => "closed-now" | "already-closed";
}

/** No signal to read a reason from: closing is not an abort with a cause, it is the end of the session. */
const CLOSED_FAILURE: AiFailure = {
  kind: "aborted",
  reason: "the session is closed",
};

const busyFailure = (callName: GeneratingCall): AiFailure => ({
  kind: "busy",
  detail: `${callName} is already running on this session`,
});

export function createSessionLifetime(): SessionLifetime {
  let phase: Phase = { kind: "idle" };

  return {
    begin: (callName, signal) => {
      switch (phase.kind) {
        case "closed":
          return err(CLOSED_FAILURE);
        case "generating":
          return err(busyFailure(phase.turn.callName));
        case "idle": {
          // The caller's own signal, not the linked one: its reason is the one
          // to report, and linking an aborted signal only to read it back is
          // wasted work.
          if (signal?.aborted === true) return err(abortFailure(signal));
          const abortController = new AbortController();
          const turn = {
            callName,
            signal: linkSignals(abortController.signal, signal),
          };
          phase = { kind: "generating", turn, abortController };
          return ok(turn);
        }
      }
    },

    end: (turn) => {
      if (phase.kind !== "generating") return;
      if (phase.turn !== turn) return;
      phase = { kind: "idle" };
    },

    close: () => {
      if (phase.kind === "closed") return "already-closed";
      // Set before the abort: listeners run synchronously, and one that calls
      // back into the session must find it closed.
      const previousPhase = phase;
      phase = { kind: "closed" };
      if (previousPhase.kind === "generating")
        previousPhase.abortController.abort();
      return "closed-now";
    },
  };
}
