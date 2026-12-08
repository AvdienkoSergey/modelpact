/**
 * modelpact: one contract for language-model backends, the lifecycle that
 * enforces it, and a mock backend.
 *
 * Why: an app talks to every backend through one session type and one set of
 * failures, so changing the backend does not change the app.
 *
 * How: an app picks a provider and uses `AiSession`; an app with several
 * keeps them in a registry (`defineProviders`). A backend author fills in
 * `ModelBackend`, passes it to `createProvider` and proves it with
 * `modelpact/testing`; `modelpact/backend` is the narrow entry for that.
 * Transports to real models live in `modelpact-providers`. The mock is the
 * contract's fixture, not a way to reach a model: every guarantee is tested
 * against it on every commit.
 */

export { createProvider } from "./providers/create.js";
export {
  defineProviders,
  findProviderName,
  type ProviderRegistry,
} from "./providers/registry.js";
export { makeMockProvider, type MockConfig } from "./providers/mock.js";
export {
  makeMockEmbeddingProvider,
  type MockEmbeddingConfig,
} from "./providers/mock-embedding.js";
export { createEmbeddingProvider } from "./lifecycle/embedding.js";
export type {
  EmbedOptions,
  Embedder,
  EmbedderOptions,
  EmbeddingAccess,
  EmbeddingBackend,
  EmbeddingConnectOptions,
  EmbeddingConnection,
  EmbeddingProvider,
} from "./types/embedding.js";

export type { AiProvider, ProviderName } from "./types/provider.js";
export type {
  AccessKind,
  AiSession,
  DownloadMonitor,
  GenerateOption,
  GenerateOptions,
  ModelAccess,
  PromptInput,
  SessionOptions,
} from "./types/session.js";
export type {
  AiAssistantMessage,
  AiMessage,
  AiRole,
  AiUserMessage,
  ImageInput,
  Modality,
  ModalityExpectation,
  ModelRequest,
} from "./types/messages.js";
export type { Tool } from "./types/tools.js";
export {
  AiError,
  failureFromError,
  type AiFailure,
  type FailureKind,
} from "./types/failures.js";
export {
  contextUsage,
  type ContextUsage,
  type UsageKind,
} from "./types/usage.js";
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
} from "./types/foundations.js";

// For writing a backend (`modelpact/backend` is the narrow entry): the
// backend types, and the NDJSON reader for a line-per-delta HTTP backend.
export type {
  Availability,
  ConnectOptions,
  GenerateRequest,
  ModelBackend,
  ModelConnection,
} from "./types/backend.js";
export { ndjsonLines } from "./helpers/ndjson.js";
