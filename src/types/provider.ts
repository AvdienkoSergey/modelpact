import type { ModelRequest } from "./messages.js";
import type { ModelAccess } from "./session.js";

/**
 * Free-form: a backend written outside this package names itself, and the
 * package cannot know that name in advance.
 *
 * For an exhaustive switch over a saved choice, the union comes from the
 * app's registry (`src/providers/registry.ts`). `src/types.test-d.ts` holds
 * one: add a member without a branch and the build breaks.
 */
export type ProviderName = string;

export interface AiProvider {
  readonly name: ProviderName;
  /**
   * The single entry point; everything else comes from the returned access.
   * Takes the request because availability depends on it (see `ModelRequest`).
   */
  readonly access: (request?: ModelRequest) => Promise<ModelAccess>;
}
