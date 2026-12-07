import type { Tool } from "./tools.js";

/**
 * `system` is missing on purpose. The spec accepts a system instruction only
 * as the very first message and throws `TypeError` otherwise; here the system
 * text is a session option instead, so a misplaced one cannot be written.
 */
export type AiRole = "user" | "assistant";

/**
 * A picture handed to the model with a user turn.
 *
 * Base64 and a MIME type rather than a `Blob` or bytes: the transcript is the
 * app's to store, and what it stores has to survive `JSON.stringify` to be
 * handed back to `open`. Every transport this was written against wants one
 * of the two spellings this converts to without a decoder — the daemon takes
 * the base64 as is, the OpenAI dialect a `data:` URL, the browser a `Blob`.
 */
export interface ImageInput {
  /** `image/png`, `image/jpeg` and so on; a transport that builds a `data:` URL or a `Blob` needs it. */
  readonly mimeType: string;
  /** The file's bytes in base64, no `data:` prefix. */
  readonly base64: string;
}

/**
 * Two shapes, not one with optional fields: images go with what the user sent
 * and only there, and `truncated` is something only an answer can be. The
 * spec's "assistant role with non-text content" error is unwritable here
 * rather than checked.
 */
export type AiMessage = AiUserMessage | AiAssistantMessage;

export interface AiUserMessage {
  readonly role: "user";
  readonly content: string;
  /**
   * Kept in the transcript with the turn they came with, as the browser keeps
   * them in its session: the model can be asked about the picture again two
   * turns later. A stateless backend therefore sends them again every turn.
   */
  readonly images?: readonly ImageInput[];
}

export interface AiAssistantMessage {
  readonly role: "assistant";
  readonly content: string;
  /**
   * The answer stopped because it ran out of tokens — the turn's `maxTokens`,
   * a cap the backend set, or the window — not because the model finished it.
   * Absent on an answer the model ended itself. On the message rather than on
   * the call's result, so an app that stores the transcript still knows, a
   * week later, which answer is not the whole answer.
   */
  readonly truncated?: true;
}

/** What the model can be handed; `image` is accepted by `prompt` once `ModelRequest.inputs` asked for it. */
export type Modality = "text" | "image" | "audio";

export interface ModalityExpectation {
  readonly type: Modality;
  /** BCP-47 tags. */
  readonly languages?: readonly string[];
}

/**
 * What the caller needs from the model. Availability depends on the request,
 * not only on the environment — an image input or an unsupported language can
 * make an otherwise present model unavailable — so it is asked for up front.
 *
 * Tools are here for the same reason: they take part in choosing the model,
 * and a backend without a tool protocol refuses at `access` rather than
 * answering as if none were asked for.
 */
export interface ModelRequest {
  readonly inputs?: readonly ModalityExpectation[];
  readonly outputs?: readonly ModalityExpectation[];
  /** Loaded into the window at open and held for the session's life, as the Prompt API does. */
  readonly tools?: readonly Tool[];
}
