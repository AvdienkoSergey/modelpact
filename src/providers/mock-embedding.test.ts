/**
 * The embedding contract against the mock, and the checks the mock never
 * trips: a backend that answers with the wrong count or ragged vectors.
 */

import { describe, expect, test } from "vitest";

import { describeEmbeddingContract } from "../testing/embedding-contract.js";
import { ok } from "../types/foundations.js";
import type { EmbeddingConnection } from "../types/embedding.js";
import { createEmbeddingProvider } from "../lifecycle/embedding.js";
import { makeMockEmbeddingProvider } from "./mock-embedding.js";

describeEmbeddingContract("mock", (scenario) =>
  makeMockEmbeddingProvider({ access: scenario }),
);

const openWith = async (embed: EmbeddingConnection["embed"]) => {
  const provider = createEmbeddingProvider({
    name: "stub",
    availability: () => ({ kind: "ready" }),
    connect: () => Promise.resolve(ok({ embed, dispose: () => undefined })),
  });
  const access = await provider.access();
  if (access.kind !== "ready") throw new Error("expected ready");
  const embedderResult = await access.open();
  if (!embedderResult.ok) throw new Error("expected an embedder");
  return embedderResult.value;
};

describe("embedding lifecycle", () => {
  test("a vector short of the texts asked is a failure", async () => {
    const embedder = await openWith(() => Promise.resolve(ok([[1, 0]])));
    expect(await embedder.embed(["a", "b"])).toMatchObject({
      ok: false,
      error: { kind: "failed" },
    });
  });

  test("vectors of different lengths are a failure", async () => {
    const embedder = await openWith(() => Promise.resolve(ok([[1, 0], [1]])));
    expect(await embedder.embed(["a", "b"])).toMatchObject({
      ok: false,
      error: { kind: "failed" },
    });
  });

  test("a backend that throws is answered in the vocabulary", async () => {
    const embedder = await openWith(() => {
      throw new TypeError("bad");
    });
    expect(await embedder.embed(["a"])).toMatchObject({
      ok: false,
      error: { kind: "invalid-input" },
    });
  });

  test("texts that share words rank above texts that do not", async () => {
    const provider = makeMockEmbeddingProvider({ dimensions: 64 });
    const access = await provider.access();
    if (access.kind !== "ready") throw new Error("expected ready");
    const embedderResult = await access.open();
    if (!embedderResult.ok) throw new Error("expected an embedder");
    const vectorsResult = await embedderResult.value.embed([
      "led resistor current",
      "resistor for an led",
      "capacitor plates charge",
    ]);
    if (!vectorsResult.ok) throw new Error("expected vectors");
    const [query, near, far] = vectorsResult.value;
    if (query === undefined || near === undefined || far === undefined)
      throw new Error("expected three vectors");
    const dot = (a: Float32Array, b: Float32Array): number =>
      a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
    expect(dot(query, near)).toBeGreaterThan(dot(query, far));
  });
});
