/**
 * Stage four, once per turn: refuse at the door, hold the session, guard the
 * stream, record the turn, free the session.
 *
 * `prompt` is `promptStream` drained, unless the backend has a whole-answer
 * call. Either way a turn cannot leave the session held: every exit from the
 * guarded stream — done, error, abort, reader cancel — ends it.
 */

import { abortFailure } from "../helpers/abort.js";
import type { GeneratingCall, RunningTurn } from "../helpers/lifetime.js";
import { err, ok, type Result } from "../types/foundations.js";
import {
  AiError,
  failureFromError,
  type AiFailure,
} from "../types/failures.js";
import { checkTurn, type CheckedTurn } from "../helpers/turn-input.js";
import type { AiAssistantMessage } from "../types/messages.js";
import type { GenerateOptions, PromptInput } from "../types/session.js";
import type { GenerateRequest, ModelConnection } from "../types/backend.js";
import type { SessionState } from "./03_open.js";

interface StartedTurn {
  readonly turn: RunningTurn;
  readonly request: GenerateRequest;
  readonly checked: CheckedTurn;
  /** Whether the backend said the answer was cut; read once the turn completes. */
  readonly isTruncated: () => boolean;
}

interface TurnHooks {
  /** The source ran to its end; `answer` is every delta joined. */
  readonly finish: (answer: string) => void;
  /** The source was left before its end: error, abort or cancel. */
  readonly abandon: () => void;
}

/**
 * The one place a turn counts: the record and the meter move together, so a
 * turn that reached here is in both and one that did not is in neither.
 */
const completeTurn = (
  state: SessionState,
  started: StartedTurn,
  answer: string,
): void => {
  const reply: AiAssistantMessage = started.isTruncated()
    ? { role: "assistant", content: answer, truncated: true }
    : { role: "assistant", content: answer };
  state.transcript.append(started.checked.question, reply);
  const usage = state.model.usage();
  state.events.report(usage);
};

const toGenerateRequest = (
  state: SessionState,
  signal: AbortSignal,
  checked: CheckedTurn,
  reportTruncated: () => void,
  options?: GenerateOptions,
): GenerateRequest => {
  const history = state.transcript.entries();
  const images = checked.question.images;
  return {
    signal,
    history,
    reportTruncated,
    ...(options?.schema === undefined ? {} : { schema: options.schema }),
    ...(images === undefined ? {} : { images }),
    ...(checked.maxTokens === undefined
      ? {}
      : { maxTokens: checked.maxTokens }),
    ...(checked.reasoning === undefined
      ? {}
      : { reasoning: checked.reasoning }),
  };
};

const toFailure = (error: unknown): AiFailure =>
  error instanceof AiError ? error.failure : failureFromError(error);

const toAiError = (error: unknown): AiError =>
  error instanceof AiError ? error : new AiError(failureFromError(error));

/**
 * Every refusal a generating call owes is made here: what the turn asks for
 * first — a call that can never succeed is refused whatever the session is
 * doing — then `begin`'s. Past it, the session is held.
 */
const startTurn = (
  state: SessionState,
  callName: GeneratingCall,
  input: PromptInput,
  options?: GenerateOptions,
): Result<StartedTurn, AiFailure> => {
  const checkedResult = checkTurn(input, options, state.acceptance);
  if (!checkedResult.ok) return checkedResult;
  const checked = checkedResult.value;
  const turnResult = state.lifetime.begin(callName, options?.signal);
  if (!turnResult.ok) return turnResult;
  const turn = turnResult.value;
  // Per turn, so a cut reported by an abandoned turn cannot mark the next one.
  let truncated = false;
  const reportTruncated = (): void => {
    truncated = true;
  };
  const request = toGenerateRequest(
    state,
    turn.signal,
    checked,
    reportTruncated,
    options,
  );
  return ok({ turn, request, checked, isTruncated: () => truncated });
};

/** `cancel` on a source that already errored rejects, and there is nothing to do about that. */
const releaseReader = (reader: ReadableStreamDefaultReader<string>): void => {
  reader.cancel().catch(() => undefined);
};

/**
 * The backend's stream under the lifecycle's rules. An abort errors it with an
 * `AiError` — a reader has nowhere to put a Result — and so does anything the
 * source throws, mapped through `failureFromError`.
 */
const guardStream = (
  sourceStream: ReadableStream<string>,
  signal: AbortSignal,
  hooks: TurnHooks,
): ReadableStream<string> => {
  const reader = sourceStream.getReader();
  const answerParts: string[] = [];
  return new ReadableStream<string>({
    pull: async (controller) => {
      try {
        const chunk = await reader.read();
        if (signal.aborted) throw new AiError(abortFailure(signal));
        if (chunk.done) {
          hooks.finish(answerParts.join(""));
          controller.close();
          return;
        }
        answerParts.push(chunk.value);
        controller.enqueue(chunk.value);
      } catch (error) {
        hooks.abandon();
        releaseReader(reader);
        throw toAiError(error);
      }
    },
    cancel: (reason) => {
      hooks.abandon();
      return reader.cancel(reason);
    },
  });
};

const callGenerate = async (
  model: ModelConnection,
  input: string,
  request: GenerateRequest,
): Promise<Result<ReadableStream<string>, AiFailure>> => {
  try {
    return await model.generateStream(input, request);
  } catch (error) {
    return err(toFailure(error));
  }
};

const startStream = async (
  state: SessionState,
  callName: GeneratingCall,
  input: PromptInput,
  options?: GenerateOptions,
): Promise<Result<ReadableStream<string>, AiFailure>> => {
  const startedTurnResult = startTurn(state, callName, input, options);
  if (!startedTurnResult.ok) return startedTurnResult;
  const started = startedTurnResult.value;
  const { turn, request, checked } = started;
  const streamResult = await callGenerate(
    state.model,
    checked.question.content,
    request,
  );
  if (!streamResult.ok) {
    state.lifetime.end(turn);
    return streamResult;
  }
  // The token travels into the hooks, so a stream abandoned long ago cannot
  // end the turn running when its `cancel` finally arrives.
  const guardedStream = guardStream(streamResult.value, turn.signal, {
    finish: (answer) => {
      completeTurn(state, started, answer);
      state.lifetime.end(turn);
    },
    abandon: () => {
      state.lifetime.end(turn);
    },
  });
  return ok(guardedStream);
};

const drainStream = async (
  stream: ReadableStream<string>,
): Promise<Result<string, AiFailure>> => {
  const reader = stream.getReader();
  const answerParts: string[] = [];
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return ok(answerParts.join(""));
      answerParts.push(chunk.value);
    }
  } catch (error) {
    return err(toFailure(error));
  }
};

const promptWhole = async (
  state: SessionState,
  generateWhole: NonNullable<ModelConnection["generateWhole"]>,
  input: PromptInput,
  options?: GenerateOptions,
): Promise<Result<string, AiFailure>> => {
  const startedTurnResult = startTurn(state, "prompt", input, options);
  if (!startedTurnResult.ok) return startedTurnResult;
  const started = startedTurnResult.value;
  const { turn, request, checked } = started;
  try {
    const answerResult = await generateWhole(checked.question.content, request);
    if (!answerResult.ok) return answerResult;
    if (turn.signal.aborted) return err(abortFailure(turn.signal));
    completeTurn(state, started, answerResult.value);
    return answerResult;
  } catch (error) {
    return err(toFailure(error));
  } finally {
    state.lifetime.end(turn);
  }
};

export const prompt = async (
  state: SessionState,
  input: PromptInput,
  options?: GenerateOptions,
): Promise<Result<string, AiFailure>> => {
  const generateWhole = state.model.generateWhole;
  if (generateWhole !== undefined)
    return promptWhole(state, generateWhole, input, options);
  const streamResult = await startStream(state, "prompt", input, options);
  if (!streamResult.ok) return streamResult;
  const answerResult = await drainStream(streamResult.value);
  return answerResult;
};

export const promptStream = (
  state: SessionState,
  input: PromptInput,
  options?: GenerateOptions,
): Promise<Result<ReadableStream<string>, AiFailure>> =>
  startStream(state, "promptStream", input, options);
