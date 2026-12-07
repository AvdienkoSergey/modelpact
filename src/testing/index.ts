/**
 * `modelpact/testing`: the contract suite, run against any `AiProvider`.
 *
 * A separate entry because it calls `describe` and `test`, and `vitest` is an
 * optional peer dependency — an app that only consumes a provider never loads
 * this.
 */

export {
  CONTRACT_IMAGE,
  CONTRACT_SCHEMA,
  describeContract,
  type ContractScenario,
  type ProviderFactory,
} from "./contract.js";
export {
  describeEmbeddingContract,
  type EmbeddingProviderFactory,
  type EmbeddingScenario,
} from "./embedding-contract.js";
