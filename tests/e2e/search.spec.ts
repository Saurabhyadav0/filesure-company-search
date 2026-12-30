import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const summary = (page: Page) => page.getByRole("heading", { level: 2 });
const box = (page: Page) => page.getByRole("searchbox");
const cards = (page: Page) => page.locator("main ol > li");

/** One URL for every state the page can be in. */
const VIEWS = {
  initial: "/",
  results: "/?q=manthan+logistics",
  "former name": "/?q=Harbourly+Electricals+Pvt+Ltd",
  "similar name": "/?q=mantan+logistcs",
  "similar CIN": "/?q=U16488TG1997PTC100658",
  "no results": "/?q=tata+motors",
  symbols: "/?q=!!!",
  "invalid CIN": "/?q=U99999GA2001PLC99",
  "filtered out": "/?q=manthan+logistics&state=Gujarat&status=Active",
  "too long": `/?q=${"W".repeat(300)}`,
};

/** Loads a page and waits until React has taken over the form. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

test("searches as you type and keeps the URL shareable", async ({ page }) => {
  await open(page, "/");
  await expect(summary(page)).toHaveText("All 600 companies, A to Z");
  await box(page).fill("manthan logistics");
  await expect(summary(page)).toHaveText("7 companies found");
  await page.getByLabel("State").selectOption("Rajasthan");
  await expect(summary(page)).toHaveText("2 companies found");
  await expect(page).toHaveURL("/?q=manthan+logistics&state=Rajasthan");

  await page.reload();
  await expect(summary(page)).toHaveText("2 companies found");
  await expect(page.getByLabel("State")).toHaveValue("Rajasthan");
});

test("explains former-name matches", async ({ page }) => {
  await open(page, VIEWS["former name"]);
  await expect(
    page.getByText(
      "Your search matches this company’s former name, Harbourly Electricals Pvt Ltd",
    ),
  ).toBeVisible();
});

test("never presents a similar CIN as a match", async ({ page }) => {
  await open(page, VIEWS["similar CIN"]);
  await expect(summary(page)).toHaveText("No exact match, 1 similar");
  await expect(page.getByText(/compare every character/)).toBeVisible();

  await page.getByLabel("State").selectOption("Kerala");
  await expect(page.getByText(/No company has the number/)).toBeVisible();
  await expect(page.getByText(/1 company matches/)).toHaveCount(0);
});

test("resets filters and clears the search from an empty list", async ({
  page,
}) => {
  await open(page, VIEWS["filtered out"]);
  await expect(page.getByText("Your filters hide every match")).toBeVisible();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(summary(page)).toHaveText("7 companies found");
  await expect(summary(page)).toBeFocused();

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(summary(page)).toHaveText("All 600 companies, A to Z");
  await expect(box(page)).toBeFocused();
});

test("uses input made before the scripts load", async ({ page }) => {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js*", async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await box(page).pressSequentially("manthan");
  await page.getByLabel("State").selectOption("Kerala");
  await expect(summary(page)).toHaveText("All 600 companies, A to Z");
  release();

  await expect(page).toHaveURL("/?q=manthan&state=Kerala");
  await expect(summary(page)).toHaveText(/^\d companies found$/);
  await expect(page.getByLabel("State")).toHaveValue("Kerala");
});

test("shows results without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(VIEWS.results);
  await expect(cards(page)).toHaveCount(7);
  await context.close();
});

test("works by keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await open(page, "/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to results" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("manthan logistics");
  await page.keyboard.press("Enter");
  await expect(summary(page)).toBeFocused();
  await box(page).focus();
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveValue("");
  await expect(box(page)).toBeFocused();
});

test("moves focus to the first new result after Show more", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("button", { name: "Show 25 more" }).click();
  await expect(cards(page)).toHaveCount(50);
  await expect(cards(page).nth(25)).toBeFocused();
});

test("announces every outcome to screen readers", async ({ page }) => {
  await open(page, "/");
  const status = page.getByRole("status");
  await box(page).fill("manthan logistics");
  await expect(status).toHaveText("7 companies found for manthan logistics");
  await box(page).fill("harbourly electricals");
  await expect(status).toHaveText("7 companies found for harbourly electricals");
  await box(page).fill("mantan logistcs");
  await expect(status).toHaveText(/No exact match, 7 similar.*closest names/);
  await box(page).fill("tata motors");
  await expect(status).toHaveText(/No matching companies/);
});

test("copies a CIN", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "needs clipboard permission");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/?q=100685");
  await page.getByRole("button", { name: /^Copy/ }).click();
  await expect(page.getByRole("button", { name: /^Copied/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "U16488TG1997PTC100685",
  );
});

for (const [name, url] of Object.entries(VIEWS)) {
  test(`${name}: accessible, no overflow, no console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (error) => errors.push(error.message));
    await open(page, url);

    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);

    const overflow = () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth - clientWidth;
      });
    for (const width of [320, 375, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await overflow(), `${width}px`).toBeLessThanOrEqual(0);
    }
    // People who enlarge text on a phone.
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await overflow(), `${width}px, 200% text`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}
