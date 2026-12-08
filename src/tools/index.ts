/**
 * `modelpact/tools`: tools written against the contract.
 *
 * Here: the mock tool (`./mock.ts`). Tools that read a real page belong in
 * their own package, as real transports do.
 */

export {
  makeMockTool,
  type MockTool,
  type MockToolCall,
  type MockToolConfig,
} from "./mock.js";
