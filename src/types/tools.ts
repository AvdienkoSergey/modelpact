import type { JsonSchema } from "./foundations.js";

/**
 * A function the model may call during a turn. Passed in `ModelRequest`, so
 * it takes part in choosing the model and is loaded into the window at open,
 * as in the Prompt API spec.
 *
 * `execute` runs in the browser when the platform takes tools at `create`, or
 * in the backend when the transport returns calls to answer. The signal is
 * the turn's and comes from the backend (the browser passes only the
 * arguments), so a tool that listens to it stops on abort. A throw or a
 * rejection ends the turn with `failed` naming the tool; to let the model see
 * the problem and recover, return it as text.
 */
export interface Tool {
  readonly name: string;
  readonly description: string;
  /** The argument shape, shown to the model; a `JsonSchema` so a `Date` or a class cannot reach the platform. */
  readonly inputSchema: JsonSchema;
  readonly execute: (
    input: Record<string, unknown>,
    signal: AbortSignal,
  ) => Promise<string> | string;
}
