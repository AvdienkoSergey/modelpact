/**
 * Checks a turn before the session is held: the input, its images and the
 * per-turn options.
 *
 * Why one shared rule and not a check in each backend: a backend that forgot
 * to refuse an option would ignore it, and the answer would not show that.
 * Here a backend written before an option existed still refuses it.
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

/** A turn that passed: the user message as the transcript keeps it, and the options for the backend. */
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

/** Empty fields are the caller's mistake; a transport would report them as a less clear error. */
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
  // No empty `images` in the transcript: a turn without images is a text
  // turn, however the caller wrote it.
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
 * A history with images needs a session that takes images. Otherwise a
 * stateless backend would send the text, drop the pictures and say nothing.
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
