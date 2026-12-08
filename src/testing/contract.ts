/**
 * Tests that prove a model backend keeps the contract.
 *
 * Why: every backend runs these same tests, so a backend written outside this
 * package meets the same rules as the ones inside. Only what `../types`
 * promises is asserted. How a provider works inside (request count, prompt
 * text, call order) differs between backends, and a test of it would test one
 * backend only.
 *
 * How: published as `modelpact/testing`; a backend's test file calls
 * `describeContract(name, makeProvider)`. `vitest` is a peer dependency: two
 * copies of the runner would register the tests in the wrong one. No `.test`
 * in the filename, so the glob `src/**\/*.test.ts` does not run it on its own.
 */

import { describe, expect, test, type TestContext } from "vitest";

import { jsonSchema, type JsonSchema } from "../types/foundations.js";
import { AiError, type AiFailure } from "../types/failures.js";
import type { AiMessage, ImageInput } from "../types/messages.js";
import type { Tool } from "../types/tools.js";
import type { AiProvider } from "../types/provider.js";
import type {
  AiSession,
  ModelAccess,
  SessionOptions,
} from "../types/session.js";

/**
 * The state a test needs the provider in. Not every backend can stage each one:
 * the factory returns null and those tests skip — a skip shows in the run
 * output, a silent pass would not.
 */
export type ContractScenario =
  | "ready"
  | "unavailable"
  | "needs-download"
  /**
   * A window so narrow that one ordinary turn overflows it. A real window
   * takes minutes of generation to fill; a backend that cannot set the window
   * size returns null.
   */
  | "tiny-window";

export type ProviderFactory = (
  scenario: ContractScenario,
) => AiProvider | null | Promise<AiProvider | null>;

/** A question with a long enough answer that no backend sends it in one delta. */
const LONG_QUESTION = "List the numbers from one to ten, separated by commas.";

/**
 * Turns the overflow test spends before it fails. Not one: a model may answer
 * the first turn in three words, and the window fills only as turns add up.
 */
const OVERFLOW_TURNS = 4;

// A literal written on the next line: null here would be a typo in this file,
// not a case a provider can reach.
const asSchema = (value: Record<string, unknown>): JsonSchema => {
  const schema = jsonSchema(value);
  if (schema === null) throw new Error("not a schema");
  return schema;
};

/**
 * The schema the suite sends, and checks a constrained answer against.
 *
 * Exported so a mock can configure a reply that fits it. Few keywords: the
 * suite checks the answer itself, and a full JSON Schema validator would be
 * one more dependency that can be wrong.
 */
export const CONTRACT_SCHEMA = asSchema({
  type: "object",
  properties: { city: { type: "string" } },
  required: ["city"],
  additionalProperties: false,
});

const RED_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC";

/**
 * An 8×8 red PNG: small enough to cost nothing, large enough that a vision
 * encoder that refuses a 1×1 image does not refuse it.
 */
export const CONTRACT_IMAGE: ImageInput = {
  mimeType: "image/png",
  base64: RED_PNG_BASE64,
};

/**
 * The suite's tool and a task that needs it. The task names the tool on
 * purpose: a mock calls a tool when it sees the name, a real model when it
 * reads the description — both reach `execute`, which is what is asserted.
 */
const TOOL_TASK =
  "Use the lookupColour tool to find the colour of the item named 'kettle', then answer with just the colour.";

const TOOL_ANSWER = "teal";

const makeContractTool = (execute: Tool["execute"]): Tool => ({
  name: "lookupColour",
  description: "Return the colour recorded for an item name.",
  inputSchema: asSchema({
    type: "object",
    properties: { item: { type: "string" } },
    required: ["item"],
    additionalProperties: false,
  }),
  execute,
});

/** Reader loop, not `for await`: async iteration of a stream is missing in Safari, and `lib` excludes it on purpose. */
async function drainStream(stream: ReadableStream<string>): Promise<string[]> {
  const reader = stream.getReader();
  const chunks: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return chunks;
    chunks.push(value);
  }
}

/** A session from the `ready` branch, or a failed test. */
async function mustOpenSession(
  access: ModelAccess,
  options?: SessionOptions,
): Promise<AiSession> {
  if (access.kind !== "ready")
    throw new Error(`expected ready, got ${access.kind}`);
  const sessionResult = await access.open(options);
  if (!sessionResult.ok)
    throw new Error(`open refused: ${sessionResult.error.kind}`);
  return sessionResult.value;
}

/** A signal that fires after the call has started, which is what "in flight" means here. */
const soonAbortedSignal = (): AbortSignal => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 0);
  return controller.signal;
};

export function describeContract(
  name: string,
  makeProvider: ProviderFactory,
): void {
  /**
   * A session for the scenario, or null once the test is marked skipped. Null,
   * not a throw: the caller returns on it, and the compiler follows that
   * without a non-null assertion.
   */
  const stageSession = async (
    ctx: TestContext,
    scenario: ContractScenario,
  ): Promise<AiSession | null> => {
    const provider = await makeProvider(scenario);
    if (provider === null) {
      ctx.skip(`${scenario} cannot be staged`);
      return null;
    }
    return mustOpenSession(await provider.access());
  };

  /**
   * A session opened with the tool, or null once the test is marked skipped.
   * Two refusals are legal and both skip with a reason: at `access`, when the
   * backend has no tool protocol, and at `open`, when the model will not start
   * with tools — measured on Chrome 152.
   */
  const stageToolSession = async (
    ctx: TestContext,
    tool: Tool,
  ): Promise<AiSession | null> => {
    const provider = await makeProvider("ready");
    if (provider === null) {
      ctx.skip("ready cannot be staged");
      return null;
    }
    const access = await provider.access({ tools: [tool] });
    if (access.kind === "unavailable") {
      expect(typeof access.reason.kind).toBe("string");
      ctx.skip(`tools refused at access: ${access.reason.kind}`);
      return null;
    }
    if (access.kind !== "ready")
      throw new Error(`expected ready, got ${access.kind}`);
    const sessionResult = await access.open();
    if (!sessionResult.ok) {
      expect(typeof sessionResult.error.kind).toBe("string");
      ctx.skip(`tools refused at open: ${sessionResult.error.kind}`);
      return null;
    }
    return sessionResult.value;
  };

  describe(`AiProvider contract: ${name}`, () => {
    describe("access", () => {
      test("resolves instead of throwing", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const access = await provider.access();
        expect(["ready", "needs-download", "unavailable"]).toContain(
          access.kind,
        );
      });

      test("unavailable carries a reason and no way to open", async (ctx) => {
        const provider = await makeProvider("unavailable");
        if (provider === null) return ctx.skip();
        const access = await provider.access();
        expect(access.kind).toBe("unavailable");
        if (access.kind !== "unavailable") return;
        expect(typeof access.reason.kind).toBe("string");
        // No `open` on this branch, so nothing to call by mistake.
        expect("open" in access).toBe(false);
      });

      test("the request is part of the question", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        // A modality no text backend serves. `ready` is allowed — the contract
        // does not promise a refusal — but a refusal must be a value, not a
        // throw.
        const access = await provider.access({ outputs: [{ type: "audio" }] });
        expect(["ready", "needs-download", "unavailable"]).toContain(
          access.kind,
        );
        if (access.kind === "unavailable") {
          expect(typeof access.reason.kind).toBe("string");
        }
      });

      test("needs-download reports progress, then opens", async (ctx) => {
        const provider = await makeProvider("needs-download");
        if (provider === null) return ctx.skip();
        const access = await provider.access();
        expect(access.kind).toBe("needs-download");
        if (access.kind !== "needs-download") return;

        const seenProgress: number[] = [];
        const sessionResult = await access.open((monitor) => {
          monitor.ondownloadprogress = (event) =>
            seenProgress.push(event.loaded / event.total);
        });

        expect(seenProgress.length).toBeGreaterThan(0);
        // Never decreasing, and ends at 1.
        let previousProgress = 0;
        for (const progress of seenProgress) {
          expect(progress).toBeGreaterThanOrEqual(previousProgress);
          previousProgress = progress;
        }
        expect(seenProgress.at(-1)).toBe(1);
        expect(sessionResult.ok).toBe(true);
        if (sessionResult.ok) sessionResult.value.close();
      });
    });

    describe("prompt", () => {
      test("answers with text", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(
          "Name the capital of France.",
        );
        expect(answerResult.ok).toBe(true);
        if (answerResult.ok)
          expect(answerResult.value.length).toBeGreaterThan(0);
        session.close();
      });

      test("usage grows from one turn to the next", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const usageBefore = session.usage();
        // A backend that reports no budget has nothing to compare.
        if (usageBefore.kind === "unknown") {
          session.close();
          ctx.skip("usage is unknown for this backend");
        }
        await session.prompt("Name the capital of France.");
        const usageAfter = session.usage();
        if (usageAfter.kind !== "unknown" && usageBefore.kind !== "unknown") {
          expect(usageAfter.used).toBeGreaterThan(usageBefore.used);
        }
        session.close();
      });
    });

    describe("promptStream", () => {
      test("delivers the answer in more than one delta", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        expect(streamResult.ok).toBe(true);
        if (streamResult.ok)
          expect(
            (await drainStream(streamResult.value)).length,
          ).toBeGreaterThan(1);
        session.close();
      });

      test("stays a stream: tee gives two readable branches", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        const [leftBranch, rightBranch] = streamResult.value.tee();
        const [leftChunks, rightChunks] = await Promise.all([
          drainStream(leftBranch),
          drainStream(rightBranch),
        ]);
        expect(leftChunks.join("")).toBe(rightChunks.join(""));
        session.close();
      });
    });

    describe("schema", () => {
      test("a schema is honoured or refused, never ignored", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(
          "Name the capital of France.",
          {
            schema: CONTRACT_SCHEMA,
          },
        );

        if (!answerResult.ok) {
          // A provider that cannot constrain the answer must refuse, not
          // answer prose.
          expect(typeof answerResult.error.kind).toBe("string");
          session.close();
          return;
        }
        const parsedAnswer: unknown = JSON.parse(answerResult.value);
        expect(typeof parsedAnswer).toBe("object");
        expect(parsedAnswer).not.toBeNull();
        expect(typeof (parsedAnswer as { city?: unknown }).city).toBe("string");
        session.close();
      });
    });

    describe("tools", () => {
      test("a tool is executed or refused, never ignored", async (ctx) => {
        let calls = 0;
        const session = await stageToolSession(
          ctx,
          makeContractTool(() => {
            calls += 1;
            return TOOL_ANSWER;
          }),
        );
        if (session === null) return;
        const answerResult = await session.prompt(TOOL_TASK);
        expect(answerResult.ok).toBe(true);
        expect(calls).toBeGreaterThan(0);
        session.close();
      });

      test("what the tool said reaches the answer", async (ctx) => {
        const session = await stageToolSession(
          ctx,
          makeContractTool(() => TOOL_ANSWER),
        );
        if (session === null) return;
        const answerResult = await session.prompt(TOOL_TASK);
        if (!answerResult.ok) throw new AiError(answerResult.error);
        expect(answerResult.value.toLowerCase()).toContain(TOOL_ANSWER);
        session.close();
      });

      test("the session is busy while a tool runs", async (ctx) => {
        let seenFromInside: string | null = null;
        let session: AiSession | null = null;
        session = await stageToolSession(
          ctx,
          makeContractTool(async () => {
            // This tool runs inside the turn, so a call from here is a call
            // "while the turn runs".
            const insideResult = await session?.prompt("and again");
            seenFromInside =
              insideResult === undefined
                ? "no session"
                : insideResult.ok
                  ? "ok"
                  : insideResult.error.kind;
            return TOOL_ANSWER;
          }),
        );
        if (session === null) return;
        await session.prompt(TOOL_TASK);
        expect(seenFromInside).toBe("busy");
        session.close();
      });

      test("aborting during a tool call fails the turn, not the session", async (ctx) => {
        const controller = new AbortController();
        let handedSignal: AbortSignal | null = null;
        const session = await stageToolSession(
          ctx,
          makeContractTool((_input, signal) => {
            handedSignal = signal;
            controller.abort();
            return TOOL_ANSWER;
          }),
        );
        if (session === null) return;
        const answerResult = await session.prompt(TOOL_TASK, {
          signal: controller.signal,
        });
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok) expect(answerResult.error.kind).toBe("aborted");
        // The tool gets the turn's signal, which follows the caller's.
        expect(handedSignal).toBeInstanceOf(AbortSignal);
        expect((handedSignal as AbortSignal | null)?.aborted).toBe(true);
        const nextResult = await session.prompt("Name the capital of France.");
        expect(nextResult.ok).toBe(true);
        session.close();
      });

      test("a tool that throws fails the turn by name", async (ctx) => {
        let calls = 0;
        // Counted once: a real model may call the tool again on the next turn,
        // and only "the session is still open" is asserted about that turn.
        const session = await stageToolSession(
          ctx,
          makeContractTool(() => {
            calls += 1;
            if (calls === 1) throw new Error("the record is locked");
            return TOOL_ANSWER;
          }),
        );
        if (session === null) return;
        const answerResult = await session.prompt(TOOL_TASK);
        expect(answerResult.ok).toBe(false);
        if (answerResult.ok) return;
        const failure: AiFailure = answerResult.error;
        expect(failure.kind).toBe("failed");
        if (failure.kind === "failed")
          expect(failure.detail).toContain("lookupColour");
        const nextResult = await session.prompt("Name the capital of France.");
        expect(nextResult.ok).toBe(true);
        session.close();
      });

      test("tools are charged to the window", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const plainSession = await mustOpenSession(await provider.access());
        await plainSession.prompt(TOOL_TASK);
        const plainUsage = plainSession.usage();
        plainSession.close();
        const toolSession = await stageToolSession(
          ctx,
          makeContractTool(() => TOOL_ANSWER),
        );
        if (toolSession === null) return;
        await toolSession.prompt(TOOL_TASK);
        const toolUsage = toolSession.usage();
        toolSession.close();
        if (plainUsage.kind === "unknown" || toolUsage.kind === "unknown")
          return ctx.skip("usage is unknown for this backend");
        // Tool declarations fill the window from open, and the tool's answer
        // adds to them: the same task costs more with a tool.
        expect(toolUsage.used).toBeGreaterThan(plainUsage.used);
      });
    });

    describe("one at a time", () => {
      test("a second generation is refused while the first runs", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const firstTurn = session.prompt(LONG_QUESTION);
        const secondResult = await session.prompt("and again");
        expect(secondResult.ok).toBe(false);
        if (!secondResult.ok) expect(secondResult.error.kind).toBe("busy");
        await firstTurn;
        session.close();
      });

      test("a stream in flight holds the session too", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        const duringResult = await session.prompt("and again");
        expect(duringResult.ok).toBe(false);
        if (!duringResult.ok) expect(duringResult.error.kind).toBe("busy");
        await drainStream(streamResult.value);
        session.close();
      });

      test("a finished stream frees the session", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        await drainStream(streamResult.value);
        // `busy` means a generation in flight, not a used session.
        const nextResult = await session.prompt("Name the capital of France.");
        expect(nextResult.ok).toBe(true);
        session.close();
      });
    });

    describe("abort", () => {
      test("an already-aborted signal fails the call, not the process", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt("hello", {
          signal: AbortSignal.abort(),
        });
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok) expect(answerResult.error.kind).toBe("aborted");
        session.close();
      });

      test("aborting a prompt in flight fails it", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(LONG_QUESTION, {
          signal: soonAbortedSignal(),
        });
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok) expect(answerResult.error.kind).toBe("aborted");
        session.close();
      });

      test("aborting a stream in flight errors it", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION, {
          signal: soonAbortedSignal(),
        });
        // A refused start or a stream that errors partway: both count, and
        // which one comes depends on timing the contract does not fix.
        if (streamResult.ok)
          await expect(drainStream(streamResult.value)).rejects.toThrow();
        else expect(streamResult.error.kind).toBe("aborted");
        session.close();
      });

      test("an aborted generation does not end the session", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        await session.prompt(LONG_QUESTION, { signal: soonAbortedSignal() });
        const nextResult = await session.prompt("Name the capital of France.");
        expect(nextResult.ok).toBe(true);
        session.close();
      });

      test("cancelling the reader does not end the session either", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        const reader = streamResult.value.getReader();
        await reader.read();
        await reader.cancel();
        const nextResult = await session.prompt("Name the capital of France.");
        expect(nextResult.ok).toBe(true);
        session.close();
      });
    });

    describe("contextoverflow", () => {
      test("fires when a turn spends more than the window holds", async (ctx) => {
        const session = await stageSession(ctx, "tiny-window");
        if (session === null) return;
        let fired = 0;
        session.oncontextoverflow = () => (fired += 1);
        // Turns until the window overflows, not a fixed count: the model
        // decides how long each answer is, but the transcript grows every
        // turn. A refused turn fails the test with its own failure.
        for (let turn = 0; turn < OVERFLOW_TURNS && fired === 0; turn += 1) {
          const answerResult = await session.prompt(LONG_QUESTION);
          if (!answerResult.ok) throw new AiError(answerResult.error);
        }
        expect(fired).toBeGreaterThan(0);
        // Fires once: every turn after the overflow is still over the line.
        const nextResult = await session.prompt(LONG_QUESTION);
        if (!nextResult.ok) throw new AiError(nextResult.error);
        expect(fired).toBe(1);
        session.close();
      });

      test("stays quiet while the transcript fits", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        let fired = 0;
        session.oncontextoverflow = () => (fired += 1);
        await session.prompt("hi");
        expect(fired).toBe(0);
        session.close();
      });

      test("the handler unsubscribes when set back to null", async (ctx) => {
        const session = await stageSession(ctx, "tiny-window");
        if (session === null) return;
        let fired = 0;
        session.oncontextoverflow = () => (fired += 1);
        session.oncontextoverflow = null;
        for (let turn = 0; turn < OVERFLOW_TURNS; turn += 1) {
          await session.prompt(LONG_QUESTION);
        }
        expect(fired).toBe(0);
        session.close();
      });
    });

    describe("turn options", () => {
      test("maxTokens is honoured or refused, never ignored", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        // Ten numbers cannot be written in three tokens by any tokenizer.
        const answerResult = await session.prompt(LONG_QUESTION, {
          maxTokens: 3,
        });
        if (!answerResult.ok) {
          expect(answerResult.error).toMatchObject({
            kind: "unsupported-config",
            options: ["maxTokens"],
          });
          session.close();
          return;
        }
        expect(session.history().at(-1)).toEqual({
          role: "assistant",
          content: answerResult.value,
          truncated: true,
        });
        session.close();
      });

      test("a cut stream is recorded as cut", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION, {
          maxTokens: 3,
        });
        if (!streamResult.ok) {
          expect(streamResult.error.kind).toBe("unsupported-config");
          session.close();
          return;
        }
        const deltas = await drainStream(streamResult.value);
        expect(session.history().at(-1)).toEqual({
          role: "assistant",
          content: deltas.join(""),
          truncated: true,
        });
        session.close();
      });

      test("a maxTokens that is not a positive integer is refused", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(LONG_QUESTION, {
          maxTokens: 0,
        });
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok)
          expect(["invalid-input", "unsupported-config"]).toContain(
            answerResult.error.kind,
          );
        expect(session.history()).toEqual([]);
        session.close();
      });

      test("reasoning is honoured or refused, never ignored", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        // `false` and not `true`: every model can be asked not to reason, and
        // not every model can reason.
        const answerResult = await session.prompt("Say hello.", {
          reasoning: false,
        });
        if (!answerResult.ok) {
          expect(answerResult.error).toMatchObject({
            kind: "unsupported-config",
            options: ["reasoning"],
          });
        } else {
          expect(typeof answerResult.value).toBe("string");
        }
        session.close();
      });
    });

    describe("images", () => {
      test("images the request did not name are refused", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt({
          content: "What is in the picture?",
          images: [CONTRACT_IMAGE],
        });
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok)
          expect(answerResult.error.kind).toBe("unsupported-input");
        expect(session.history()).toEqual([]);
        session.close();
      });

      test("asked for, an image is taken and kept with its turn", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const access = await provider.access({ inputs: [{ type: "image" }] });
        if (access.kind === "unavailable") {
          expect(typeof access.reason.kind).toBe("string");
          return ctx.skip(`images refused at access: ${access.reason.kind}`);
        }
        const session = await mustOpenSession(access);
        const question = {
          role: "user" as const,
          content: "What colour is this picture? One word.",
          images: [CONTRACT_IMAGE],
        };
        const answerResult = await session.prompt(question);
        if (!answerResult.ok) throw new AiError(answerResult.error);
        expect(session.history()[0]).toEqual(question);
        session.close();
      });

      test("a transcript with images needs a session that takes them", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const access = await provider.access();
        if (access.kind !== "ready")
          throw new Error(`expected ready, got ${access.kind}`);
        const sessionResult = await access.open({
          history: [
            { role: "user", content: "Look.", images: [CONTRACT_IMAGE] },
            { role: "assistant", content: "A red square." },
          ],
        });
        expect(sessionResult.ok).toBe(false);
        if (!sessionResult.ok)
          expect(sessionResult.error.kind).toBe("unsupported-input");
      });
    });

    describe("history", () => {
      const HANDED_HISTORY: readonly AiMessage[] = [
        { role: "user", content: "Name the capital of France." },
        { role: "assistant", content: "Paris." },
      ];

      test("starts as what was handed at open", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const session = await mustOpenSession(await provider.access(), {
          history: HANDED_HISTORY,
        });
        expect(session.history()).toEqual(HANDED_HISTORY);
        session.close();
      });

      test("a completed prompt adds the question and the answer", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(
          "Name the capital of France.",
        );
        if (!answerResult.ok) throw new AiError(answerResult.error);
        expect(session.history()).toEqual([
          { role: "user", content: "Name the capital of France." },
          { role: "assistant", content: answerResult.value },
        ]);
        session.close();
      });

      test("a drained stream adds the answer as one message", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        const deltas = await drainStream(streamResult.value);
        expect(session.history().at(-1)).toEqual({
          role: "assistant",
          content: deltas.join(""),
        });
        session.close();
      });

      test("only turns that returned ok are in it", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const answerResult = await session.prompt(LONG_QUESTION, {
          signal: soonAbortedSignal(),
        });
        // A refused or interrupted turn is not in the record.
        expect(session.history()).toHaveLength(answerResult.ok ? 2 : 0);
        session.close();
      });

      test("a cancelled stream adds nothing", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        const reader = streamResult.value.getReader();
        await reader.read();
        await reader.cancel();
        expect(session.history()).toEqual([]);
        session.close();
      });

      test("what was read does not change under later turns", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const historyBefore = session.history();
        await session.prompt("Name the capital of France.");
        expect(historyBefore).toEqual([]);
        session.close();
      });

      test("handed back to open, it continues the same conversation", async (ctx) => {
        const provider = await makeProvider("ready");
        if (provider === null) return ctx.skip();
        const firstSession = await mustOpenSession(await provider.access());
        await firstSession.prompt("Name the capital of France.");
        const savedHistory = firstSession.history();
        firstSession.close();
        // A reload: the session is gone, the record is not.
        const reopenedSession = await mustOpenSession(await provider.access(), {
          history: savedHistory,
        });
        expect(reopenedSession.history()).toEqual(savedHistory);
        reopenedSession.close();
      });
    });

    describe("close", () => {
      test("later calls fail with aborted", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        session.close();
        const answerResult = await session.prompt("hello");
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok) expect(answerResult.error.kind).toBe("aborted");
      });

      test("a call in flight fails too", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const flightTurn = session.prompt(LONG_QUESTION);
        session.close();
        const answerResult = await flightTurn;
        expect(answerResult.ok).toBe(false);
        if (!answerResult.ok) expect(answerResult.error.kind).toBe("aborted");
      });

      test("a stream in flight errors", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        const streamResult = await session.promptStream(LONG_QUESTION);
        if (!streamResult.ok) throw new AiError(streamResult.error);
        session.close();
        await expect(drainStream(streamResult.value)).rejects.toThrow();
      });

      test("closing twice is a no-op", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        session.close();
        expect(() => session.close()).not.toThrow();
      });

      test("usage still answers", async (ctx) => {
        const session = await stageSession(ctx, "ready");
        if (session === null) return;
        session.close();
        // `usage` is not a generation: a closed session still reports what it
        // spent, for a caller to show after an abort.
        expect(typeof session.usage().kind).toBe("string");
      });
    });
  });
}
