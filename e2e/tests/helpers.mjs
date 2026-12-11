// What the tests do alike: open the preferences, where the theme is chosen, and collect what
// a page writes to its console.
import {expect} from "@playwright/test";

// openPreferences opens the menu at the foot of the sidebar, opening the sidebar first where
// a phone's width folds it into a bar.
export async function openPreferences(page) {
  const toggle = page.locator("#sidebar-toggle");
  if (await toggle.isVisible()) await toggle.click();
  await page.locator("#account-open").click();
  await expect(page.locator("#theme")).toBeVisible();
}

// chooseTheme picks a theme, "" for the system's, as a person does: by the menu's select.
export async function chooseTheme(page, value) {
  await openPreferences(page);
  await page.locator("#theme").selectOption(value);
  await page.keyboard.press("Escape");
}

// theme is what the page wears and what its picker names.
export async function theme(page) {
  return page.evaluate(() => ({
    worn: document.documentElement.dataset.theme,
    named: document.getElementById("theme").value,
  }));
}

// consoleErrors gathers the errors a page reports from now on, its own and its scripts'.
export function consoleErrors(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
