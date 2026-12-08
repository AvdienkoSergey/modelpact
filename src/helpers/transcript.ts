/**
 * The conversation as the session really had it: the history given at open,
 * then every completed turn, in order.
 *
 * Completed turns only. An aborted, cancelled or failed turn adds nothing, and
 * the same step that appends also charges usage (`04_generate.ts`), so usage
 * and the record always agree. It also keeps the prefix that a stateless
 * backend resends the same from turn to turn — a server's KV cache matches on
 * it, and any edit before the end invalidates everything after it.
 *
 * Never trimmed: what to drop on overflow is a choice about the conversation,
 * and only the app knows what it can lose. The lifecycle reports the overflow
 * and keeps the whole record.
 */

import type {
  AiAssistantMessage,
  AiMessage,
  AiUserMessage,
} from "../types/messages.js";

export interface Transcript {
  /** Stable once read: a later `append` builds a new array and does not change this one. */
  readonly entries: () => readonly AiMessage[];
  readonly append: (
    question: AiUserMessage,
    answer: AiAssistantMessage,
  ) => void;
}

export function createTranscript(seed: readonly AiMessage[] = []): Transcript {
  let entries: readonly AiMessage[] = [...seed];
  return {
    entries: () => entries,
    append: (question, answer) => {
      entries = [...entries, question, answer];
    },
  };
}
