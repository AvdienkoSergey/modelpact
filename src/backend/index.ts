/**
 * `modelpact/backend`: the entry for whoever writes a transport.
 *
 * A backend describes the model and how to talk to it (`ModelBackend`) and
 * passes that to `createProvider`; the lifecycle does the rest. This entry
 * holds what a backend needs and nothing an app needs, so a transport depends
 * on a small surface, not the whole package. The main entry still re-exports
 * these names until the next major.
 */

export { createProvider } from "../providers/create.js";
export { createEmbeddingProvider } from "../lifecycle/embedding.js";
export type {
  EmbeddingBackend,
  EmbeddingConnectOptions,
  EmbeddingConnection,
  EmbeddingProvider,
} from "../types/embedding.js";
export { ndjsonLines } from "../helpers/ndjson.js";
export { findTool, runTool, toolThrewFailure } from "../helpers/tools.js";
export {
  AiError,
  failureFromError,
  type AiFailure,
  type FailureKind,
} from "../types/failures.js";
export {
  err,
  fraction,
  jsonSchema,
  ok,
  tokens,
  type Fraction,
  type JsonSchema,
  type Result,
  type Tokens,
} from "../types/foundations.js";
export {
  contextUsage,
  type ContextUsage,
  type UsageKind,
} from "../types/usage.js";
export type {
  Availability,
  ConnectOptions,
  GenerateRequest,
  ModelBackend,
  ModelConnection,
} from "../types/backend.js";
export type {
  AiAssistantMessage,
  AiMessage,
  AiRole,
  AiUserMessage,
  ImageInput,
  Modality,
  ModalityExpectation,
  ModelRequest,
} from "../types/messages.js";
export type { AiProvider, ProviderName } from "../types/provider.js";
export type { GenerateOption, SessionOptions } from "../types/session.js";
export type { Tool } from "../types/tools.js";
