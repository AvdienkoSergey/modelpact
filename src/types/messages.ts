import type { Tool } from "./tools.js";

/**
 * `system` is missing on purpose: the spec takes a system instruction only as
 * the first message and throws `TypeError` otherwise. Here it is a session
 * option, so a misplaced one cannot be written.
 */
export type AiRole = "user" | "assistant";

/**
 * A picture handed to the model with a user turn.
 *
 * Base64 and a MIME type, not a `Blob` or bytes: the app stores the
 * transcript, and it must survive `JSON.stringify` to go back to `open`. Each
 * transport converts it without a decoder: the daemon takes the base64 as is,
 * the OpenAI dialect a `data:` URL, the browser a `Blob`.
 */
export interface ImageInput {
  /** `image/png`, `image/jpeg` and so on; needed to build a `data:` URL or a `Blob`. */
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
   * Kept in the transcript with their turn, as the browser keeps them: the
   * model can be asked about the picture two turns later. So a stateless
   * backend sends them again every turn.
   */
  readonly images?: readonly ImageInput[];
}

export interface AiAssistantMessage {
  readonly role: "assistant";
  readonly content: string;
  /**
   * The answer stopped for lack of tokens (the turn's `maxTokens`, a backend
   * cap, or the window), not because the model finished. Absent otherwise.
   * On the message, not on the call's result, so a stored transcript still
   * shows which answer is incomplete.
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
 * What the caller needs from the model, asked up front: availability depends
 * on it, not only on the environment. An image input or an unsupported
 * language can make a present model unavailable.
 *
 * Tools are here for the same reason: a backend without a tool protocol
 * refuses at `access` rather than answer as if none were asked for.
 */
export interface ModelRequest {
  readonly inputs?: readonly ModalityExpectation[];
  readonly outputs?: readonly ModalityExpectation[];
  /** Loaded into the window at open and held for the session's life, as the Prompt API does. */
  readonly tools?: readonly Tool[];
}
