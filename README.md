# modelpact

[![npm](https://img.shields.io/npm/v/modelpact)](https://www.npmjs.com/package/modelpact)
[![ci](https://github.com/AvdienkoSergey/modelpact/actions/workflows/ci.yml/badge.svg?event=pull_request)](https://github.com/AvdienkoSergey/modelpact/actions/workflows/ci.yml)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)
![min+gzip: 3.3 kB](https://img.shields.io/badge/min%2Bgzip-3.3%20kB-blue)
![types: TypeScript](https://img.shields.io/badge/types-TypeScript-3178c6)
![node: ≥22](https://img.shields.io/badge/node-%E2%89%A522-339933)
[![license: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

📖 Есть версия на русском: [README.ru.md](README.ru.md)

**One plug for every AI model.**

Talk to any model, anywhere: in the browser, on your computer, in the cloud.
Write your code once. Change the model with one line.

> Every model is a socket of a different shape. modelpact is the universal plug
> that fits them all.

```
                         ┌─▶ the model built into Chrome
your app ──▶ modelpact ──┼─▶ Ollama on your machine
                         ├─▶ a cloud API
                         └─▶ a fake model for tests
```

## Why

Every model speaks its own language. Its own setup, its own errors, its own
way to stream an answer. Two models — two piles of code. Four models — four.

With modelpact it is one pile of code for all of them.

## What you get

|                                     |                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| **Swap the model in one line**      | The rest of your code stays the same.                                         |
| **Errors that tell you what to do** | `context-overflow`, `busy`, `unsupported-input` — each says your next move.   |
| **Mistakes caught before run**      | TypeScript won't let you skip an error or open a missing model.               |
| **Chats that survive a reload**     | Save the chat, give it back, keep talking.                                    |
| **A download progress bar**         | The browser model is hundreds of MB. Your users see a bar, not a frozen page. |
| **Tests without a GPU**             | A fake model runs on any CI.                                                  |
| **Check your own backend**          | Run the ready-made test suite. Green means it works like the others.          |
| **Tiny**                            | 3.3 kB gzipped. Zero dependencies.                                            |

## Swap the model in one line

```ts
const provider = makePromptApiProvider(); // the model built into Chrome
const provider = makeOllamaProvider({ model: "granite4:350m" }); // Ollama
const provider = makeOpenAiProvider({ baseUrl, apiKey }); // a cloud API
const provider = makeMockProvider(); // a fake model, for tests
```

Everything after this line is the same. The first three live in
[modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers).
The fake one lives here.

## Start in 3 steps

**1. Install**

```sh
npm install modelpact
```

**2. Connect and open a chat**

```ts
import { makeMockProvider } from "modelpact";

const access = await makeMockProvider().access();
if (access.kind !== "ready") return; // no model, or it must download first

const opened = await access.open({ system: "Answer in one sentence." });
if (!opened.ok) return;
```

**3. Ask**

```ts
const reply = await opened.value.prompt("What is this page about?");
console.log(reply.ok ? reply.value : reply.error.kind);
```

That's it. Swap `makeMockProvider` for any other provider — nothing else changes.

## See it in action

```sh
cd demo && npm install && npm run dev
```

A chat screen with fake models. No GPU, no download, no daemon.

| Pick            | What you see                              |
| --------------- | ----------------------------------------- |
| `mock`          | words arrive one at a time                |
| `mock-narrow`   | a tiny window — click to see the overflow |
| `mock-download` | a model that must download first          |

<p align="center">
  <img src="docs/screenshots/demo-overflow.png" width="49%" alt="The mock on a 60-token window: three turns in, the meter reads 140 / 60 and the overflow notice has fired once.">
  <img src="docs/screenshots/demo-chat.png" width="49%" alt="The demo mid-answer: words arriving one at a time and a Stop button in place of Send.">
</p>

Everything works with no real model behind it: streaming, **Stop**, the token
meter, the overflow warning, the download bar, a tool call, a chat that
survives a reload and stays in sync across two tabs. Seven Playwright tests
check all of it on any machine.

Want real models in the picker? That's the
[modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers) demo.

## How the pieces fit

Three floors. modelpact is the middle one — and only the middle one.

| Floor         | Does what                         | Where                                                                                                                                                    |
| ------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| transport     | reaches one model                 | [modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers), or your own                                                                |
| **session**   | runs one chat and keeps the rules | **this package**                                                                                                                                         |
| orchestration | many models, policies, tool loops | [modelpact-orchestrator](https://github.com/AvdienkoSergey/modelpact-orchestrator), [modelpact-agent](https://github.com/AvdienkoSergey/modelpact-agent) |

The rules a session keeps, for every model:

- One answer at a time.
- **Stop** ends the answer, not the chat.
- The overflow warning fires once.
- After `close`, nothing works.

**Tested from the outside.** The other floors use only what is on npm — no
peeking into `src/`. Three times they found a gap: a type that broke outside
this repo, a wrong place for a two-model policy, and no protocol for tools. All
three are fixed. Details in [`CHANGELOG.md`](CHANGELOG.md).

## Guides

### Bring your own backend

A backend answers four questions. modelpact does the rest.

```ts
import { createProvider, ok, type ModelBackend } from "modelpact/backend";

const backend: ModelBackend = {
  name: "echo",
  modalities: ["text"],
  availability: () => ({ kind: "ready" }),
  connect: () => Promise.resolve(ok(model)), // your `generateStream`, `usage`, `dispose`
};

export const echo = createProvider(backend);
```

Then prove it works like the others:

```ts
import { describeContract } from "modelpact/testing";

describeContract("echo", () => echo);
```

- `modelpact/backend` — everything a backend author needs, nothing more.
- `modelpact/testing` — the test suite. Needs `vitest` (optional peer dependency).
- Your backend runs tools? Say `tools: true`, and the suite checks tools too.

### Tools

A tool is a name, a description, a schema for its arguments, and a function.

```ts
const lookupColour: Tool = {
  name: "lookupColour",
  description: "Return the colour recorded for an item name.",
  inputSchema: jsonSchema({
    type: "object",
    properties: { item: { type: "string" } },
    required: ["item"],
  })!,
  execute: ({ item }, signal) => colours.get(String(item)) ?? "unknown",
};

const access = await provider.access({ tools: [lookupColour] });
```

The model calls the tool inside the turn. `prompt` gives you the final text.

While a tool runs:

- A second `prompt` gets `busy`.
- **Stop** reaches the tool through `signal`; the turn ends with `aborted`.
- A tool that throws ends the turn with `failed`. The chat stays open.
- Want the model to see a problem and recover? Return it as text.

A backend may say no to tools — at `access` (`unavailable`) or at `open`
(`invalid-state`, Chrome 152 does this). Either way: ask again without tools.
[modelpact-agent](https://github.com/AvdienkoSergey/modelpact-agent) shows how.

Tools cost tokens: about 50 per tool, plus 100–200 once. Gemini Nano has 9,216
in total, so 8 tools take 5%, 32 tools take a fifth.

`modelpact/tools` has a fake tool for tests, like the fake model.

### Images, limits, and cut answers

```ts
const access = await provider.access({ inputs: [{ type: "image" }] });
// …open…
await session.prompt(
  {
    content: "What is on this board?",
    images: [{ mimeType: "image/jpeg", base64 }],
  },
  { maxTokens: 2048, reasoning: false },
);
```

- **Images:** say you'll send them in `access`, or get `unsupported-input`.
  An image is base64 text, so a saved chat with pictures is still plain JSON.
- **`maxTokens` and `reasoning`:** the backend either does it or refuses with
  `unsupported-config`. Never silently ignored.
- **Cut answer:** if the model ran out of tokens, the message says
  `truncated: true`. It stays in the saved chat, so you'll know later too.

### Embeddings

Text in, vectors out. Same steps: `access`, `open`, use, `close`.

```ts
const access = await embeddings.access();
if (access.kind !== "ready") return;
const embedderResult = await access.open();
if (!embedderResult.ok) return;
const vectorsResult = await embedderResult.value.embed([
  "chunk one",
  "chunk two",
]);
// Ok: one Float32Array per text, in order, all of one length.
```

Build one with `createEmbeddingProvider`. Fake one: `makeMockEmbeddingProvider`.
Test suite: `describeEmbeddingContract`.

### Several backends in one app

Keep your own list. modelpact checks names for you.

```ts
import { defineProviders, findProviderName } from "modelpact";

const PROVIDERS = defineProviders({ echo, mock: makeMockProvider() });

const name = findProviderName(
  PROVIDERS,
  localStorage.getItem("provider") ?? "",
);
const provider = name === null ? null : PROVIDERS[name];
```

## Status

- **Released by a robot.** Semantic versions, made by
  [release-please](https://github.com/googleapis/release-please) from commit
  messages. See [`CHANGELOG.md`](CHANGELOG.md).
- **No secret keys.** npm publishes through OIDC. Every version has a
  [provenance attestation](https://docs.npmjs.com/generating-provenance-statements).
- **Small.** ESM only, 0 dependencies, 3.3 kB gzipped.
- **Runs anywhere.** Node ≥ 22 and any current browser.
- **Every pull request** passes typecheck, lint, format, unit tests and seven
  Playwright tests. No real model needed.
- **Next:** remember tool calls in a saved chat. Today a saved chat loses them.
  This will be the next major version.

---

## Under the hood

For the curious. Skip this if you just want to use it.

### The contract

[`src/types`](src/types) — eight files, one layer each.

| File                                         | Holds                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| [`foundations.ts`](src/types/foundations.ts) | `Result`, and the branded `Tokens`, `Fraction`, `JsonSchema`.                     |
| [`messages.ts`](src/types/messages.ts)       | `AiMessage`, `Modality`, `ModelRequest`.                                          |
| [`usage.ts`](src/types/usage.ts)             | `ContextUsage` — unknown, unbounded or bounded — and `UsageKind`.                 |
| [`failures.ts`](src/types/failures.ts)       | `AiFailure` and `FailureKind`, the mapping `failureFromError`, `AiError`.         |
| [`session.ts`](src/types/session.ts)         | `AiSession`, `ModelAccess` and `AccessKind`, `DownloadMonitor`, the option types. |
| [`provider.ts`](src/types/provider.ts)       | `ProviderName`, `AiProvider`.                                                     |
| [`backend.ts`](src/types/backend.ts)         | `ModelBackend`, `ModelConnection` — the four answers a provider supplies.         |
| [`tools.ts`](src/types/tools.ts)             | `Tool` — a name, a description, a schema and an `execute`.                        |

### Five ideas

- **Errors are values.** Functions return `Result<T, AiFailure>`. You can't
  forget the error path — it's in the type.
- **Errors are sorted by what you do next.** `unsupported-config` means "ask for
  less". `unsupported-input` means "send something else". Same browser
  exception, two different kinds here.
- **Wrong code can't be written.** `open` exists only when the model is ready.
  No runtime check needed — there is nothing to call.
- **Tags are strings, not enums.** `"ready"` is just `"ready"`. Nothing extra
  goes into your bundle.
- **A number is not a measurement.** `Tokens` and `Fraction` are separate
  types, so 0.5 and 50 can't be mixed up.

`exactOptionalPropertyTypes` is on: without it `{ system: undefined }` would
slip through.

The vendored [Prompt API spec](docs/mdn/prompt_api/spec.md) is where the error
kinds came from. The one dev dependency, `@types/dom-chromium-ai`, proves the
browser's download monitor fits ours.

### The types have their own test

[`src/types.test-d.ts`](src/types.test-d.ts) is compiled, never run. Each line
that must **not** compile has `@ts-expect-error`. Loosen a type — the build
breaks.

It checks 13 things that must be impossible:

1. A session cannot be opened on an unavailable model
2. A result cannot be used without handling the failure
3. Each failure carries only its own fields
4. An unbounded window cannot be subtracted from by accident
5. A system turn cannot be smuggled into the history
6. A schema is not just any object
7. Availability is asked for a specific request
8. The provider list is the app's, and switches over it stay exhaustive
9. The stream stays a stream
10. The monitor is the platform's, and ours passes for it
11. A kind alias names the set without closing it to literals
12. The record is a snapshot, not a handle
13. A tool is a schema and a function, not a bag of fields

`npm run typecheck` runs it.

## Contributing

The best gift is a new backend: four answers, `createProvider`, and
`describeContract` green. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md).

- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — be decent.
- [`SECURITY.md`](SECURITY.md) — how to report a vulnerability privately.

## License

[MIT](LICENSE)
