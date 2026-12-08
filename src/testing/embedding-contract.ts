/**
 * Tests that prove an embedding backend keeps the contract.
 *
 * Why: every embedding backend runs these same tests. As in `./contract.ts`,
 * only what `../types/embedding.ts` promises is asserted, never how a backend
 * gets there.
 *
 * How: published as `modelpact/testing`; a backend's test file calls
 * `describeEmbeddingContract(name, makeProvider)`.
 */

import { describe, expect, test, type TestContext } from "vitest";

import { AiError } from "../types/failures.js";
import type {
  Embedder,
  EmbeddingAccess,
  EmbeddingProvider,
} from "../types/embedding.js";

export type EmbeddingScenario = "ready" | "unavailable" | "needs-download";

export type EmbeddingProviderFactory = (
  scenario: EmbeddingScenario,
) => EmbeddingProvider | null | Promise<EmbeddingProvider | null>;

const TEXTS = [
  "A resistor limits the current through an LED.",
  "The capacitor stores charge between two plates.",
  "Ohm's law: voltage equals current times resistance.",
];

const cosine = (a: Float32Array, b: Float32Array): number => {
  let dot = 0;
  a.forEach((value, i) => {
    dot += value * (b[i] ?? 0);
  });
  return dot / (Math.hypot(...a) * Math.hypot(...b));
};

async function mustOpenEmbedder(access: EmbeddingAccess): Promise<Embedder> {
  if (access.kind !== "ready")
    throw new Error(`expected ready, got ${access.kind}`);
  const embedderResult = await access.open();
  if (!embedderResult.ok)
    throw new Error(`open refused: ${embedderResult.error.kind}`);
  return embedderResult.value;
}

export function describeEmbeddingContract(
  name: string,
  makeProvider: EmbeddingProviderFactory,
): void {
  const stageEmbedder = async (ctx: TestContext): Promise<Embedder | null> => {
    const provider = await makeProvider("ready");
    if (provider === null) {
      ctx.skip("ready cannot be staged");
      return null;
    }
    return mustOpenEmbedder(await provider.access());
  };

  describe(`EmbeddingProvider contract: ${name}`, () => {
    test("access resolves instead of throwing", async (ctx) => {
      const provider = await makeProvider("ready");
      if (provider === null) return ctx.skip();
      const access = await provider.access();
      expect(["ready", "needs-download", "unavailable"]).toContain(access.kind);
    });

    test("unavailable carries a reason and no way to open", async (ctx) => {
      const provider = await makeProvider("unavailable");
      if (provider === null) return ctx.skip();
      const access = await provider.access();
      expect(access.kind).toBe("unavailable");
      if (access.kind === "unavailable")
        expect(typeof access.reason.kind).toBe("string");
      expect("open" in access).toBe(false);
    });

    test("needs-download reports progress, then opens", async (ctx) => {
      const provider = await makeProvider("needs-download");
      if (provider === null) return ctx.skip();
      const access = await provider.access();
      if (access.kind !== "needs-download")
        throw new Error(`expected needs-download, got ${access.kind}`);
      const seen: number[] = [];
      const embedderResult = await access.open((monitor) => {
        monitor.ondownloadprogress = (event) => seen.push(event.loaded);
      });
      if (!embedderResult.ok) throw new AiError(embedderResult.error);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.at(-1)).toBe(1);
      embedderResult.value.close();
    });

    test("one vector per text, all of one length", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      const vectorsResult = await embedder.embed(TEXTS);
      if (!vectorsResult.ok) throw new AiError(vectorsResult.error);
      const vectors = vectorsResult.value;
      expect(vectors).toHaveLength(TEXTS.length);
      const length = vectors[0]?.length ?? 0;
      expect(length).toBeGreaterThan(0);
      for (const vector of vectors) {
        expect(vector).toBeInstanceOf(Float32Array);
        expect(vector.length).toBe(length);
      }
      embedder.close();
    });

    test("the order is the order asked", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      const forwardResult = await embedder.embed(TEXTS);
      const backwardResult = await embedder.embed([...TEXTS].reverse());
      if (!forwardResult.ok) throw new AiError(forwardResult.error);
      if (!backwardResult.ok) throw new AiError(backwardResult.error);
      const forward = forwardResult.value;
      const backward = [...backwardResult.value].reverse();
      // Close, not equal: a server may batch differently and round the last bits.
      forward.forEach((vector, i) => {
        expect(
          cosine(vector, backward[i] ?? new Float32Array()),
        ).toBeGreaterThan(0.99);
      });
      embedder.close();
    });

    test("an empty list is an empty answer", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      expect(await embedder.embed([])).toEqual({ ok: true, value: [] });
      embedder.close();
    });

    test("calls may overlap", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      const [first, second] = await Promise.all([
        embedder.embed(TEXTS.slice(0, 1)),
        embedder.embed(TEXTS.slice(1)),
      ]);
      expect(first.ok && second.ok).toBe(true);
      embedder.close();
    });

    test("an already-aborted signal fails the call", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      const result = await embedder.embed(TEXTS, {
        signal: AbortSignal.abort(),
      });
      expect(result).toMatchObject({ ok: false, error: { kind: "aborted" } });
      embedder.close();
    });

    test("after close, calls fail with aborted", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      embedder.close();
      embedder.close();
      const result = await embedder.embed(TEXTS);
      expect(result).toMatchObject({ ok: false, error: { kind: "aborted" } });
    });

    test("a call in flight fails when the embedder closes", async (ctx) => {
      const embedder = await stageEmbedder(ctx);
      if (embedder === null) return;
      const pending = embedder.embed(TEXTS);
      embedder.close();
      expect(await pending).toMatchObject({
        ok: false,
        error: { kind: "aborted" },
      });
    });
  });
}
