/**
 * Checks the contract through a real app: the demo in `demo/`, in a browser.
 *
 * Each spec is a promise from `src/types` seen from outside: a stream that
 * arrives in pieces, an abort that leaves the session open, a record with only
 * completed turns, an overflow that fires once. The vitest suites check the
 * same against the mock directly; these check that the promises survive a
 * bundler, React and a person clicking.
 *
 * No spec reaches a model, so all of them run on any machine — no daemon, no
 * browser model, no GPU. Specs that need a real model live with the
 * transports, in their own repository.
 *
 * `playwright.config.ts` starts the demo; there is nothing to start by hand.
 */

import { expect, test as base, type Page } from "@playwright/test";

const test = base.extend<{ errors: string[] }>({
  // Auto, so it runs with every spec: nothing on the page threw or logged an
  // error.
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const composer = (page: Page) => page.getByPlaceholder("Ask it something");
const sendButton = (page: Page) => page.getByRole("button", { name: "Send" });
const stopButton = (page: Page) => page.getByRole("button", { name: "Stop" });
const messages = (page: Page) => page.locator(".record li");
const chip = (page: Page) => page.locator(".chip");

/** A session is open once the composer takes input. */
async function opened(page: Page): Promise<void> {
  await expect(composer(page)).toBeEnabled({ timeout: 15_000 });
}

/** Send, and wait the turn out. The stop button appearing is the turn starting. */
async function ask(page: Page, input: string): Promise<void> {
  await composer(page).fill(input);
  await sendButton(page).click();
  await expect(stopButton(page)).toBeVisible();
  await expect(sendButton(page)).toBeVisible({ timeout: 20_000 });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await opened(page);
});

test("the answer arrives in pieces, and the finished turn is the record", async ({
  page,
}) => {
  await composer(page).fill("Name the capital of France.");
  await sendButton(page).click();
  await expect(stopButton(page)).toBeVisible();

  // Read it partway: a stream must show a shorter prefix first. Wait for a few
  // words, not for the element — it shows "…" until the first delta arrives.
  await page.waitForFunction(
    () => (document.querySelector(".streaming")?.textContent ?? "").length > 20,
  );
  const partial = await page.locator(".streaming").innerText();
  await expect(sendButton(page)).toBeVisible({ timeout: 20_000 });

  const answer = await messages(page).nth(1).innerText();
  expect(answer.startsWith(partial)).toBe(true);
  expect(answer.length).toBeGreaterThan(partial.length);
  await expect(messages(page)).toHaveCount(2);
  await expect(chip(page)).toHaveText("ready");
});

test("stopping mid-answer keeps the words out of the record and the session open", async ({
  page,
}) => {
  await composer(page).fill("This one gets interrupted");
  await sendButton(page).click();
  await expect(stopButton(page)).toBeVisible();
  await expect(page.locator(".streaming")).not.toBeEmpty();
  await stopButton(page).click();

  await expect(page.getByText(/not in the record/)).toBeVisible();
  await expect(messages(page)).toHaveCount(0);

  // The session is still open after the abort.
  await ask(page, "and again");
  await expect(messages(page)).toHaveCount(2);
});

test("the conversation is still there after a reload", async ({ page }) => {
  await ask(page, "Remember this one.");
  const before = await messages(page).allInnerTexts();

  await page.reload();
  await opened(page);
  expect(await messages(page).allInnerTexts()).toEqual(before);
});

test("a second tab reads the same conversation and stays in step", async ({
  page,
  context,
}) => {
  await ask(page, "Written in the first tab");
  await expect(messages(page)).toHaveCount(2);

  const second = await context.newPage();
  await second.goto("/");
  await opened(second);
  await expect(messages(second)).toHaveCount(2);

  // The `storage` event reaches the first tab, which reopens on the new record.
  await ask(second, "Written in the second");
  await expect(messages(page)).toHaveCount(4, { timeout: 15_000 });
});

test("a window too narrow for the conversation says so once", async ({
  page,
}) => {
  await page.selectOption("select", "mock-narrow");
  await opened(page);

  const notice = page.getByText(/outgrew the window/);
  await ask(page, "one");
  await expect(notice).toHaveCount(0);

  await ask(page, "two");
  // Once only: every later turn is over the same line.
  await expect(notice).toHaveCount(1);
  await ask(page, "three");
  await expect(notice).toHaveCount(1);
});

test("weights are not fetched until someone says to", async ({ page }) => {
  await page.selectOption("select", "mock-download");
  await expect(chip(page)).toHaveText("fetching weights");

  // Nothing is downloaded and nothing can be asked until the user agrees: on a
  // real backend this is gigabytes.
  const consent = page.getByRole("button", { name: "Download them" });
  await expect(consent).toBeVisible();
  await expect(sendButton(page)).toBeDisabled();

  await consent.click();
  await opened(page);
  await expect(chip(page)).toHaveText("ready");
  await ask(page, "Downloaded, then asked");
  await expect(messages(page)).toHaveCount(2);
});

/**
 * A tool through the whole stack: the request carries it, the session opens
 * with it, the mock calls it when the message names it, and its answer (this
 * page's title) ends the reply.
 *
 * Wait for the chip, not the checkbox: the checkbox changes first, and a
 * message sent before the reopen goes to the old session, which has no tool.
 */
test("a tool reads the page, and the answer carries what it read", async ({
  page,
}) => {
  await page.getByLabel("Read the page").check();
  await expect(chip(page)).toHaveText("ready · tools", { timeout: 15_000 });
  await opened(page);

  await ask(page, "Use pageTitle to read this page.");
  const assistant = page.locator(".record li.assistant");
  await expect(assistant).toHaveCount(1);
  await expect(assistant).toContainText("modelpact demo");
  await expect(page.locator(".record li.tool")).toHaveText(
    "pageTitle · modelpact demo",
  );
});
