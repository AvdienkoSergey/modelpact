# 9. Как должно стать

> Предложение. Типы ниже ещё не приняты.

Новые возможности ложатся в протокол как необязательные поля. Это проверено на
копии проекта: с такими типами проверка типов и все 131 тест проходят без других
правок. Значит, мажорная версия для них не нужна, хотя README обещает
запоминание инструментов именно в ней.

## Вызовы инструментов в записи (ФТ-1)

```ts
export interface ToolCallRecord {
  readonly name: string;
  readonly input: Record<string, unknown>;
  readonly result: string;
}

export interface AiAssistantMessage {
  readonly role: "assistant";
  readonly content: string;
  readonly truncated?: true;
  /** Только в полной записи. */
  readonly toolCalls?: readonly ToolCallRecord[];
}

// в AiSession
readonly history: (options?: { readonly toolCalls?: boolean }) => readonly AiMessage[];

// в ModelBackend
/** Бэкенд умеет передать модели прежние вызовы инструментов. */
readonly toolHistory?: boolean;
```

Правила:

- `history()` отдаёт запись без вызовов, `history({ toolCalls: true })` полную.
- Вызовы собирает modelpact, оборачивая `execute` при `connect`. Бэкенду для
  этого ничего делать не надо.
- Вызов принадлежит ходу, в котором начался. Вызов из отменённого хода не
  попадает в следующий.
- Если в `open` передана запись с вызовами, а у бэкенда нет `toolHistory`,
  `open` отказывает с `unsupported-config`. Приложение повторяет без вызовов.
- Внутри сессии бэкенд без `toolHistory` получает запись без вызовов, как сейчас.

## Размер окна заранее (ФТ-3)

```ts
// в Availability и ModelAccess, варианты ready и needs-download
readonly contextWindow?: Tokens;
```

Поля нет: размер заранее неизвестен. Для Chrome так и будет, потому что браузер
сообщает его только у открытой сессии.

## Разговор длиннее окна (ФТ-2)

- После `connect` modelpact читает `usage()`. Если занято больше окна, он
  освобождает соединение и возвращает `context-overflow` с размерами.
- Бэкенд, который не считает токены до первого ответа, возвращает `unknown`, а не
  ноль. Это правка в modelpact-providers для Ollama и OpenAI.

## Защита от бэкенда (ФТ-6, ФТ-9, ФТ-12)

Типы не меняются.

- Все вызовы бэкенда проходят через одно место, которое превращает исключение в
  отказ.
- Ожидание бэкенда соревнуется с сигналом отмены. Победил сигнал: вызов
  закончен.
- Опоздавшее соединение освобождается через `dispose`, опоздавший поток
  закрывается через `cancel`.
