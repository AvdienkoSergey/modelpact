# Карта рефакторинга

> Рабочая заметка, не часть [спецификации](../spec/README.md). Здесь имена из кода
> версии 2.3.5. После рефакторинга она устареет, и её можно удалить.

## Модули сейчас

```mermaid
flowchart TD
  entry["index.ts, backend/index.ts<br/>что видно снаружи"] --> create["providers/create.ts"]
  create --> access["lifecycle/01_access"]
  access --> download["lifecycle/02_download"]
  access --> open["lifecycle/03_open"]
  download --> open
  open --> generate["lifecycle/04_generate"]
  open --> close["lifecycle/05_close"]
  generate --> turnInput["helpers/turn-input<br/>проверка хода"]
  generate --> lifetime["helpers/lifetime<br/>состояния"]
  open --> lifetime
  open --> transcript["helpers/transcript<br/>запись"]
  open --> overflow["helpers/overflow<br/>событие окна"]
  lifetime --> abort["helpers/abort<br/>отмена"]
```

Папка `types/` не показана: на неё опираются все.

## Что менять

| Шаг | Требование       | Файлы                                                                                                        | Что сделать                                                      | Тест, который должен сначала упасть                                   |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | ФТ-9             | `01_access.ts`, `03_open.ts`                                                                                 | Перехватить исключения `availability` и `connect`                | Бэкенд бросает, `access` и `open` возвращают отказ                    |
| 2   | ФТ-6, НФТ-4      | `04_generate.ts`, `helpers/abort.ts`                                                                         | Заканчивать ход по сигналу, отбрасывать опоздавшее               | Бэкенд молчит вечно, отменённый ход заканчивается, следующий проходит |
| 3   | ФТ-12            | `03_open.ts`                                                                                                 | Заканчивать `open` по сигналу, освобождать опоздавшее соединение | Отмена во время `connect`, `dispose` вызван один раз                  |
| 4   | ФТ-13            | `helpers/tools.ts`                                                                                           | В `runTool` после исключения сначала проверить сигнал            | Инструмент по сигналу бросает исключение, ход возвращает `aborted`    |
| 5   | ФТ-4             | `testing/contract.ts`                                                                                        | Только тест, код уже верный                                      | `history()` после `close`. Этот тест сразу зелёный                    |
| 6   | ФТ-3             | `types/backend.ts`, `types/session.ts`, `01_access.ts`                                                       | Поле `contextWindow`                                             | Тестовая модель сообщает окно в `access`                              |
| 6а  | ФТ-17            | `01_access.ts`, `types/provider.ts`                                                                          | Сигнал отмены у проверки                                         | Бэкенд молчит, отменённая проверка закончилась                        |
| 6б  | ФТ-18            | `types/session.ts`, `types/backend.ts`, `01_access.ts`                                                       | Сведения о модели в ответе проверки                              | Критерии ФТ-18                                                        |
| 6в  | ФТ-19            | `01_access.ts`                                                                                               | Собирать всё недостающее в одну причину                          | Не хватает картинок и инструментов, названы оба                       |
| 6г  | Р-22             | `types/session.ts`, `01_access.ts`                                                                           | Отдельный исход, когда узнать не удалось. Только с версией 3     | Бэкенд бросил исключение, исход не `unavailable`                      |
| 7   | ФТ-2             | `03_open.ts`                                                                                                 | Сверить `usage()` с окном после `connect`                        | Запись больше окна, `open` возвращает `context-overflow`              |
| 8   | ФТ-1, ЧД-2       | `types/messages.ts`, `types/session.ts`, `types/backend.ts`, `transcript.ts`, `03_open.ts`, `04_generate.ts` | Записывать вызовы, две формы записи                              | Пять критериев из [ФТ-1](../spec/05-requirements.md)                  |
| 9   | НФТ-1            | `.github/workflows/ci.yml`                                                                                   | Проверка размера                                                 |                                                                       |
| 10  | ФТ-16            | `types/session.ts`, `03_open.ts`, `helpers/tools.ts`                                                         | Считать вызовы в той же обёртке                                  | Предел 3, функция вызвана 3 раза, ход `failed`                        |
| 11  | ФТ-15, ЧД-1      | Новый `types/log.ts`, `providers/create.ts`, все `lifecycle/`                                                | Передавать события функции приложения                            | Инструмент сработал, ход упал: в ленте оба события, текста нет        |
| 12  | ФТ-14            | `types/session.ts`, `types/backend.ts`, `03_open.ts`                                                         | Сжимать, открывать снова, считать процент                        | Шесть критериев из [ФТ-14](../spec/05-requirements.md)                |
| 13  | ФТ-4, ФТ-8, ЧД-4 | `README.md`, `README.ru.md`                                                                                  | Исправить обещания и размер                                      |                                                                       |

Шаги 1–5 это исправления, их можно выпустить отдельно. Шаги 6–8 и 10–12 добавляют новое.
После шага 7 бэкенды меняются отдельно: Ollama и OpenAI должны отвечать
`unknown` до первого ответа и сообщать окно, если оно задано.

Шаги 10–12 увеличат размер файла, сейчас он 4,8 кБ из 6 кБ. Поэтому проверка размера
стоит перед ними.

Шаг 2 самый рискованный: `guardStream` проверяет сигнал только после того, как
бэкенд отдал кусок ответа. Ждать надо и кусок, и сигнал сразу.

Код эмбеддингов в этих шагах не меняется, см. Р-10 и В-10 в разделе
[Границы](../spec/02-scope.md).

## Требования, код, тесты

Что уже держится тестами. Все тесты из `src/testing/contract.ts`, если не
сказано иначе.

| Требование                    | Код                          | Тест                                                                                                                                                   |
| ----------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ФТ-4                          | `05_close.ts`, `lifetime.ts` | `later calls fail with aborted`, `a call in flight fails too`, `usage still answers`. Для `history` нет                                                |
| ФТ-5                          | `lifetime.ts`                | `a second generation is refused while the first runs`, `a stream in flight holds the session too`                                                      |
| ФТ-6                          | `04_generate.ts`             | `an aborted generation does not end the session`. Для бэкенда, который не слушает сигнал, нет                                                          |
| ФТ-7                          | `overflow.ts`                | `it fires once and stays quiet however far past the line it goes` в `overflow.test.ts`                                                                 |
| ФТ-8                          | `transcript.ts`              | `handed back to open, it continues the same conversation`                                                                                              |
| ФТ-9                          | `04_generate.ts`             | `a backend that throws is answered in the vocabulary` в `create.test.ts`, только для хода                                                              |
| ФТ-10                         | `monitor.ts`                 | `needs-download reports progress, then opens`                                                                                                          |
| ФТ-11                         | `turn-input.ts`              | `maxTokens is honoured or refused, never ignored`, `reasoning is honoured or refused, never ignored`, `a schema is honoured or refused, never ignored` |
| ФТ-1, ФТ-2, ФТ-3, ФТ-12–ФТ-16 | Нет                          | Нет                                                                                                                                                    |
| И-1                           | `04_generate.ts`             | `only turns that returned ok are in it`, `a cancelled stream adds nothing`                                                                             |
| И-4                           | `transcript.ts`              | `what was read does not change under later turns`                                                                                                      |
| И-5                           | `05_close.ts`                | `closing twice is a no-op`                                                                                                                             |

## Мелкое расхождение

README говорит, что тест типов проверяет 13 вещей. В `types.test-d.ts` их 14:
добавились правила про картинки и обрезанный ответ.

## Слова спецификации и имена в коде

| В спецификации                                     | В коде 2.3.5                                             |
| -------------------------------------------------- | -------------------------------------------------------- |
| Проверка доступности                               | `access`                                                 |
| Открытие, закрытие                                 | `open`, `close`                                          |
| Вопрос с ответом целиком, потоком                  | `prompt`, `promptStream`                                 |
| Чтение записи, расход                              | `history`, `usage`                                       |
| Готова, надо скачать, недоступна                   | `ready`, `needs-download`, `unavailable`                 |
| Готовность, соединение, освобождение модели        | `availability`, `connect`, `dispose`                     |
| Отменено, занято, сбой                             | `aborted`, `busy`, `failed`                              |
| Не поддерживается, неподдерживаемые данные         | `unsupported-config`, `unsupported-input`                |
| Неверные данные, не помещается в окно              | `invalid-input`, `context-overflow`                      |
| Событие о переполнении                             | `contextoverflow`                                        |
| Предел длины ответа, рассуждения                   | `maxTokens`, `reasoning`                                 |
| Пометка «обрезан»                                  | `truncated`                                              |
| Создание провайдера, набор тестов, тестовая модель | `createProvider`, `describeContract`, `makeMockProvider` |
