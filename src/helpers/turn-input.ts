/**
 * What a turn was asked, checked before the session is held: the input and
 * its images, and the per-turn options.
 *
 * Shared rather than left to each backend for the reason `lifetime.ts` is: a
 * backend that forgot to refuse an option it cannot honour would ignore it,
 * and nothing in the answer would say so. Here the refusal is one rule, and a
 * backend written before an option existed refuses it without knowing.
 */

import { err, ok, type Result } from "../types/foundations.js";
import type { AiFailure } from "../types/failures.js";
import type {
  AiMessage,
  AiUserMessage,
  ImageInput,
  ModelRequest,
} from "../types/messages.js";
import type {
  GenerateOption,
  GenerateOptions,
  PromptInput,
} from "../types/session.js";

/** What a session accepts beyond text, fixed at `access` and `open`. */
export interface TurnAcceptance {
  /** The session's `ModelRequest.inputs` named `image`. */
  readonly images: boolean;
  /** The backend's `options`. */
  readonly options: readonly GenerateOption[];
}

/** The checked turn: the user message as the transcript will hold it, and the options that pass to the backend. */
export interface CheckedTurn {
  readonly question: AiUserMessage;
  readonly maxTokens?: number;
  readonly reasoning?: boolean;
}

export const acceptsImages = (request: ModelRequest): boolean =>
  (request.inputs ?? []).some((expectation) => expectation.type === "image");

const IMAGES_NOT_EXPECTED: AiFailure = {
  kind: "unsupported-input",
  detail:
    "images were sent to a session whose request did not name the image input",
};

/** Empty fields are a caller's mistake that a transport would report as something stranger. */
const findMalformedImage = (
  images: readonly ImageInput[],
): ImageInput | undefined =>
  images.find(
    (image) =>
      typeof image.mimeType !== "string" ||
      image.mimeType === "" ||
      typeof image.base64 !== "string" ||
      image.base64 === "",
  );

const checkImages = (
  images: readonly ImageInput[],
  acceptance: TurnAcceptance,
): Result<null, AiFailure> => {
  if (images.length === 0) return ok(null);
  if (!acceptance.images) return err(IMAGES_NOT_EXPECTED);
  if (findMalformedImage(images) !== undefined)
    return err({
      kind: "invalid-input",
      detail: "an image needs a mimeType and base64 data",
    });
  return ok(null);
};

const toQuestion = (input: PromptInput): AiUserMessage => {
  if (typeof input === "string") return { role: "user", content: input };
  const images = input.images ?? [];
  // No empty `images` in the transcript: a turn with none is a text turn,
  // whichever spelling the caller used for it.
  return images.length === 0
    ? { role: "user", content: input.content }
    : { role: "user", content: input.content, images: [...images] };
};

const askedOptions = (
  options: GenerateOptions | undefined,
): GenerateOption[] => {
  const asked: GenerateOption[] = [];
  if (options?.maxTokens !== undefined) asked.push("maxTokens");
  if (options?.reasoning !== undefined) asked.push("reasoning");
  return asked;
};

/** Refuses the options this backend does not list, all of them in one failure. */
const checkOptions = (
  options: GenerateOptions | undefined,
  acceptance: TurnAcceptance,
): Result<null, AiFailure> => {
  const refusedOptions = askedOptions(options).filter(
    (option) => !acceptance.options.includes(option),
  );
  if (refusedOptions.length === 0) return ok(null);
  return err({
    kind: "unsupported-config",
    languages: [],
    options: refusedOptions,
  });
};

const checkMaxTokens = (
  maxTokens: number | undefined,
): Result<null, AiFailure> => {
  if (maxTokens === undefined) return ok(null);
  if (Number.isInteger(maxTokens) && maxTokens > 0) return ok(null);
  return err({
    kind: "invalid-input",
    detail: `maxTokens must be a positive integer, got ${String(maxTokens)}`,
  });
};

export const checkTurn = (
  input: PromptInput,
  options: GenerateOptions | undefined,
  acceptance: TurnAcceptance,
): Result<CheckedTurn, AiFailure> => {
  const question = toQuestion(input);
  const imagesResult = checkImages(question.images ?? [], acceptance);
  if (!imagesResult.ok) return imagesResult;
  const optionsResult = checkOptions(options, acceptance);
  if (!optionsResult.ok) return optionsResult;
  const maxTokens = options?.maxTokens;
  const maxTokensResult = checkMaxTokens(maxTokens);
  if (!maxTokensResult.ok) return maxTokensResult;
  const reasoning = options?.reasoning;
  return ok({
    question,
    ...(maxTokens === undefined ? {} : { maxTokens }),
    ...(reasoning === undefined ? {} : { reasoning }),
  });
};

/**
 * A transcript handed to `open` with images in it needs a session that takes
 * images, or a stateless backend would send the text and drop the pictures
 * without a word.
 */
export const checkHistory = (
  history: readonly AiMessage[],
  acceptance: TurnAcceptance,
): Result<null, AiFailure> => {
  for (const message of history) {
    if (message.role !== "user") continue;
    const imagesResult = checkImages(message.images ?? [], acceptance);
    if (!imagesResult.ok) return imagesResult;
  }
  return ok(null);
};
