// The theme a reader chooses is the one the page wears, and the picker names it, whatever
// the system prefers and however the reader came to the page.
import {test, expect} from "@playwright/test";
import {chooseTheme, theme} from "./helpers.mjs";

test.beforeEach(async ({page}) => {
  await page.emulateMedia({colorScheme: "dark"});
});

test("the system's theme is worn until one is chosen", async ({page}) => {
  await page.goto("/dashboard");
  expect(await theme(page)).toEqual({worn: "dark", named: ""});
  await page.emulateMedia({colorScheme: "light"});
  await page.reload();
  expect(await theme(page)).toEqual({worn: "light", named: ""});
});

test("a theme chosen wins over the system's, from page to page", async ({page}) => {
  await page.goto("/dashboard");
  await chooseTheme(page, "light");
  expect(await theme(page)).toEqual({worn: "light", named: "light"});
  await page.goto("/threats");
  expect(await theme(page)).toEqual({worn: "light", named: "light"});
  await chooseTheme(page, "");
  expect(await theme(page)).toEqual({worn: "dark", named: ""});
});

// The browser puts a select back as it was when a page is returned to, over what its script
// set: the picker then named one theme while the page wore another, and choosing the theme
// it named did nothing.
test("the picker names the theme worn after the back button", async ({page}) => {
  await page.goto("/dashboard");
  await chooseTheme(page, "");
  await page.goto("/threats");
  await chooseTheme(page, "light");
  await page.goBack();
  expect(await theme(page)).toEqual({worn: "light", named: "light"});

  await page.goForward();
  await chooseTheme(page, "");
  await page.goBack();
  expect(await theme(page)).toEqual({worn: "dark", named: ""});
  await chooseTheme(page, "light");
  expect(await theme(page)).toEqual({worn: "light", named: "light"});
});

test("a theme chosen in another tab reaches this one", async ({page, context}) => {
  await page.goto("/dashboard");
  const other = await context.newPage();
  await other.goto("/threats");
  await chooseTheme(other, "light");
  await expect.poll(async () => (await theme(page)).worn).toBe("light");
  expect((await theme(page)).named).toBe("light");
});
