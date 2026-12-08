# modelpact

[![npm](https://img.shields.io/npm/v/modelpact)](https://www.npmjs.com/package/modelpact)
[![ci](https://github.com/AvdienkoSergey/modelpact/actions/workflows/ci.yml/badge.svg?event=pull_request)](https://github.com/AvdienkoSergey/modelpact/actions/workflows/ci.yml)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)
![min+gzip: 3.3 kB](https://img.shields.io/badge/min%2Bgzip-3.3%20kB-blue)
![types: TypeScript](https://img.shields.io/badge/types-TypeScript-3178c6)
![node: ≥22](https://img.shields.io/badge/node-%E2%89%A522-339933)
[![license: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

📖 Read in English: [README.md](README.md)

**Один штекер для любой ИИ-модели.**

Общайся с любой моделью где угодно: в браузере, на своём компьютере, в облаке.
Пиши код один раз. Меняй модель одной строкой.

> Каждая модель — розетка своей формы. modelpact — универсальный штекер,
> который подходит ко всем.

```
                                ┌─▶ модель, встроенная в Chrome
твоё приложение ──▶ modelpact ──┼─▶ Ollama на твоей машине
                                ├─▶ облачный API
                                └─▶ фейковая модель для тестов
```

## Зачем

Каждая модель говорит на своём языке. Своя настройка, свои ошибки, свой
способ отдавать ответ по кусочкам. Две модели — две кучи кода. Четыре модели — четыре.

С modelpact — одна куча кода на всех.

## Что ты получаешь

|                                         |                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| **Смена модели одной строкой**          | Остальной код не меняется.                                                             |
| **Ошибки, которые говорят, что делать** | `context-overflow`, `busy`, `unsupported-input` — каждая подсказывает следующий шаг.   |
| **Ошибки ловятся до запуска**           | TypeScript не даст пропустить ошибку или открыть модель, которой нет.                  |
| **Чат переживает перезагрузку**         | Сохрани чат, отдай его обратно — и продолжай разговор.                                 |
| **Полоска загрузки**                    | Браузерная модель весит сотни МБ. Пользователь видит прогресс, а не зависшую страницу. |
| **Тесты без видеокарты**                | Фейковая модель работает на любом CI.                                                  |
| **Проверка своего бэкенда**             | Запусти готовый набор тестов. Всё зелёное — значит, работает как остальные.            |
| **Крошечный**                           | 3,3 кБ в gzip. Ноль зависимостей.                                                      |

## Смена модели одной строкой

```ts
const provider = makePromptApiProvider(); // модель, встроенная в Chrome
const provider = makeOllamaProvider({ model: "granite4:350m" }); // Ollama
const provider = makeOpenAiProvider({ baseUrl, apiKey }); // облачный API
const provider = makeMockProvider(); // фейковая модель, для тестов
```

Всё, что после этой строки, — одинаковое. Первые три живут в
[modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers).
Фейковая — здесь.

## Старт за 3 шага

**1. Установи**

```sh
npm install modelpact
```

**2. Подключись и открой чат**

```ts
import { makeMockProvider } from "modelpact";

const access = await makeMockProvider().access();
if (access.kind !== "ready") return; // модели нет, или её сначала надо скачать

const opened = await access.open({ system: "Answer in one sentence." });
if (!opened.ok) return;
```

**3. Спроси**

```ts
const reply = await opened.value.prompt("What is this page about?");
console.log(reply.ok ? reply.value : reply.error.kind);
```

Всё. Замени `makeMockProvider` на любой другой провайдер — больше ничего не меняется.

## Посмотри вживую

```sh
cd demo && npm install && npm run dev
```

Экран чата с фейковыми моделями. Без видеокарты, без скачивания, без демона.

| Выбор           | Что увидишь                                    |
| --------------- | ---------------------------------------------- |
| `mock`          | слова появляются по одному                     |
| `mock-narrow`   | крошечное окно — кликни и увидишь переполнение |
| `mock-download` | модель, которую сначала надо скачать           |

<p align="center">
  <img src="docs/screenshots/demo-overflow.png" width="49%" alt="Мок с окном на 60 токенов: три хода, счётчик показывает 140 / 60, предупреждение о переполнении сработало один раз.">
  <img src="docs/screenshots/demo-chat.png" width="49%" alt="Демо посреди ответа: слова приходят по одному, вместо кнопки Send — кнопка Stop.">
</p>

Всё работает без настоящей модели: ответ по кусочкам, **Stop**, счётчик
токенов, предупреждение о переполнении, полоска загрузки, вызов инструмента,
чат, который переживает перезагрузку и синхронизируется между двумя вкладками.
Семь тестов Playwright проверяют это на любой машине.

Хочешь настоящие модели в списке? Это демо в
[modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers).

## Как устроены части

Три этажа. modelpact — средний, и только средний.

| Этаж        | Что делает                                     | Где                                                                                                                                                      |
| ----------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| транспорт   | достучаться до одной модели                    | [modelpact-providers](https://github.com/AvdienkoSergey/modelpact-providers) или твой собственный                                                        |
| **сессия**  | вести один чат и соблюдать правила             | **этот пакет**                                                                                                                                           |
| оркестрация | много моделей, политики, циклы с инструментами | [modelpact-orchestrator](https://github.com/AvdienkoSergey/modelpact-orchestrator), [modelpact-agent](https://github.com/AvdienkoSergey/modelpact-agent) |

Правила, которые сессия соблюдает для любой модели:

- Один ответ за раз.
- **Stop** останавливает ответ, а не чат.
- Предупреждение о переполнении срабатывает один раз.
- После `close` ничего не работает.

**Проверено снаружи.** Другие этажи используют только то, что опубликовано в
npm, — никаких подглядываний в `src/`. Трижды они находили дыру: тип, который
ломался за пределами репозитория, неправильное место для политики на две
модели и отсутствие протокола для инструментов. Все три исправлены. Подробности
в [`CHANGELOG.md`](CHANGELOG.md).

## Руководства

### Свой бэкенд

Бэкенд отвечает на четыре вопроса. Остальное делает modelpact.

```ts
import { createProvider, ok, type ModelBackend } from "modelpact/backend";

const backend: ModelBackend = {
  name: "echo",
  modalities: ["text"],
  availability: () => ({ kind: "ready" }),
  connect: () => Promise.resolve(ok(model)), // твои `generateStream`, `usage`, `dispose`
};

export const echo = createProvider(backend);
```

Потом докажи, что он работает как остальные:

```ts
import { describeContract } from "modelpact/testing";

describeContract("echo", () => echo);
```

- `modelpact/backend` — всё, что нужно автору бэкенда, и ничего лишнего.
- `modelpact/testing` — набор тестов. Нужен `vitest` (необязательная peer-зависимость).
- Твой бэкенд умеет инструменты? Укажи `tools: true` — и тесты проверят инструменты тоже.

### Инструменты

Инструмент — это имя, описание, схема аргументов и функция.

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

Модель вызывает инструмент внутри хода. `prompt` отдаёт тебе итоговый текст.

Пока инструмент работает:

- Второй `prompt` получит `busy`.
- **Stop** доходит до инструмента через `signal`; ход заканчивается с `aborted`.
- Инструмент упал с исключением — ход заканчивается с `failed`. Чат остаётся открытым.
- Хочешь, чтобы модель увидела проблему и исправилась? Верни её текстом.

Бэкенд может отказать в инструментах — на `access` (`unavailable`) или на `open`
(`invalid-state`, так делает Chrome 152). В обоих случаях: спроси ещё раз без
инструментов. Как это сделать, показывает
[modelpact-agent](https://github.com/AvdienkoSergey/modelpact-agent).

Инструменты стоят токенов: примерно 50 на инструмент плюс 100–200 один раз.
У Gemini Nano всего 9 216, так что 8 инструментов съедают 5%, а 32 — пятую часть.

В `modelpact/tools` есть фейковый инструмент для тестов, как и фейковая модель.

### Картинки, лимиты и обрезанные ответы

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

- **Картинки:** предупреди о них в `access`, иначе получишь `unsupported-input`.
  Картинка — это base64-текст, так что сохранённый чат с картинками — всё ещё обычный JSON.
- **`maxTokens` и `reasoning`:** бэкенд либо выполняет, либо отказывает с
  `unsupported-config`. Молча не игнорирует никогда.
- **Обрезанный ответ:** если у модели кончились токены, в сообщении будет
  `truncated: true`. Метка остаётся в сохранённом чате, так что ты узнаешь и потом.

### Эмбеддинги

Текст на входе, векторы на выходе. Те же шаги: `access`, `open`, работа, `close`.

```ts
const access = await embeddings.access();
if (access.kind !== "ready") return;
const embedderResult = await access.open();
if (!embedderResult.ok) return;
const vectorsResult = await embedderResult.value.embed([
  "chunk one",
  "chunk two",
]);
// Ok: по одному Float32Array на текст, в том же порядке, все одной длины.
```

Свой собираешь через `createEmbeddingProvider`. Фейковый: `makeMockEmbeddingProvider`.
Набор тестов: `describeEmbeddingContract`.

### Несколько бэкендов в одном приложении

Список ведёшь ты. modelpact проверяет имена за тебя.

```ts
import { defineProviders, findProviderName } from "modelpact";

const PROVIDERS = defineProviders({ echo, mock: makeMockProvider() });

const name = findProviderName(
  PROVIDERS,
  localStorage.getItem("provider") ?? "",
);
const provider = name === null ? null : PROVIDERS[name];
```

## Статус

- **Релизы делает робот.** Семантические версии, их собирает
  [release-please](https://github.com/googleapis/release-please) из сообщений
  коммитов. Смотри [`CHANGELOG.md`](CHANGELOG.md).
- **Никаких секретных ключей.** npm публикует через OIDC. У каждой версии есть
  [provenance attestation](https://docs.npmjs.com/generating-provenance-statements).
- **Маленький.** Только ESM, 0 зависимостей, 3,3 кБ в gzip.
- **Работает везде.** Node ≥ 22 и любой современный браузер.
- **Каждый pull request** проходит typecheck, lint, форматирование, юнит-тесты и
  семь тестов Playwright. Настоящая модель не нужна.
- **Дальше:** запоминать вызовы инструментов в сохранённом чате. Сейчас
  сохранённый чат их теряет. Это будет следующая мажорная версия.

---

## Под капотом

Для любопытных. Пропусти, если просто хочешь пользоваться.

### Контракт

[`src/types`](src/types) — восемь файлов, по одному слою в каждом.

| Файл                                         | Что внутри                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| [`foundations.ts`](src/types/foundations.ts) | `Result` и брендированные `Tokens`, `Fraction`, `JsonSchema`.                |
| [`messages.ts`](src/types/messages.ts)       | `AiMessage`, `Modality`, `ModelRequest`.                                     |
| [`usage.ts`](src/types/usage.ts)             | `ContextUsage` — неизвестное, безграничное или ограниченное — и `UsageKind`. |
| [`failures.ts`](src/types/failures.ts)       | `AiFailure` и `FailureKind`, отображение `failureFromError`, `AiError`.      |
| [`session.ts`](src/types/session.ts)         | `AiSession`, `ModelAccess` и `AccessKind`, `DownloadMonitor`, типы опций.    |
| [`provider.ts`](src/types/provider.ts)       | `ProviderName`, `AiProvider`.                                                |
| [`backend.ts`](src/types/backend.ts)         | `ModelBackend`, `ModelConnection` — четыре ответа, которые даёт провайдер.   |
| [`tools.ts`](src/types/tools.ts)             | `Tool` — имя, описание, схема и `execute`.                                   |

### Пять идей

- **Ошибки — это значения.** Функции возвращают `Result<T, AiFailure>`. Забыть
  про ошибку нельзя — она в типе.
- **Ошибки разложены по тому, что делать дальше.** `unsupported-config` значит
  «попроси меньше». `unsupported-input` значит «пришли другое». В браузере это
  одно исключение, здесь — два разных вида.
- **Неправильный код нельзя написать.** `open` существует, только когда модель
  готова. Проверка в рантайме не нужна — вызывать просто нечего.
- **Метки — строки, а не enum.** `"ready"` — это просто `"ready"`. В бандл
  ничего лишнего не попадает.
- **Число — ещё не измерение.** `Tokens` и `Fraction` — разные типы, так что
  0,5 и 50 не перепутать.

Включён `exactOptionalPropertyTypes`: без него проскочил бы `{ system: undefined }`.

Виды ошибок взяты из [спецификации Prompt API](docs/mdn/prompt_api/spec.md),
которая лежит в репозитории. Единственная dev-зависимость,
`@types/dom-chromium-ai`, доказывает, что браузерный монитор загрузки совместим с нашим.

### У типов есть свой тест

[`src/types.test-d.ts`](src/types.test-d.ts) компилируется, но никогда не
запускается. Каждая строка, которая **не** должна компилироваться, помечена
`@ts-expect-error`. Ослабишь тип — сборка сломается.

Он проверяет 13 вещей, которые должны быть невозможны:

1. Нельзя открыть сессию на недоступной модели
2. Нельзя использовать результат, не обработав ошибку
3. Каждая ошибка несёт только свои поля
4. Из безграничного окна нельзя случайно вычесть
5. Системное сообщение нельзя протащить в историю
6. Схема — это не любой объект
7. Доступность спрашивается под конкретный запрос
8. Список провайдеров принадлежит приложению, и switch по нему остаётся исчерпывающим
9. Поток остаётся потоком
10. Монитор — платформенный, и наш за него сходит
11. Алиас вида называет множество, но не закрывает его для литералов
12. Запись — это снимок, а не ссылка
13. Инструмент — это схема и функция, а не мешок полей

Его запускает `npm run typecheck`.

## Как помочь

Лучший подарок — новый бэкенд: четыре ответа, `createProvider` и зелёный
`describeContract`. Начни с [`CONTRIBUTING.md`](CONTRIBUTING.md).

- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — веди себя прилично.
- [`SECURITY.md`](SECURITY.md) — как сообщить об уязвимости приватно.

## Лицензия

[MIT](LICENSE)
