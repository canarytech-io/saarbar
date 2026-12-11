// A table's headings keep their sort button on their line, and sort by it.
import {test, expect} from "@playwright/test";
import {SUBJECT, VERSION} from "../seed.mjs";

// apart lists the headings whose sort button stands on another line than the last line of
// their text.
async function apart(page) {
  return page.evaluate(() => [...document.querySelectorAll("th .column-sort")]
    .filter((button) => button.offsetParent)
    .filter((button) => {
      const th = button.closest("th");
      const text = document.createRange();
      text.setStart(th, 0);
      text.setEndBefore(button);
      const last = [...text.getClientRects()].filter((r) => r.width > 0).at(-1);
      const b = button.getBoundingClientRect();
      return Math.abs((last.top + last.bottom) / 2 - (b.top + b.bottom) / 2) > 6;
    })
    .map((button) => button.closest("th").textContent.trim()));
}

test("the findings' headings keep their sort button beside them", async ({page}) => {
  await page.goto(`/dashboard/${SUBJECT}/${VERSION}`);
  await expect(page.locator(".findings-table tbody tr").first()).toBeVisible();
  expect(await page.locator(".findings-table .column-sort").count()).toBeGreaterThan(5);
  expect(await apart(page)).toEqual([]);
});

test("a heading sorts its column, then the other way", async ({page}) => {
  await page.goto(`/dashboard/${SUBJECT}/${VERSION}`);
  const heading = page.locator(".findings-table th", {hasText: "Package"});
  const column = await heading.evaluate((th) => th.cellIndex + 1);
  const first = () => page.locator(`.findings-table tbody tr:not(.filtered-out) td:nth-child(${column})`).first().textContent();
  await heading.locator(".column-sort").click();
  await expect(heading).toHaveAttribute("aria-sort", "ascending");
  const up = await first();
  await heading.locator(".column-sort").click();
  await expect(heading).toHaveAttribute("aria-sort", "descending");
  expect(await first()).not.toBe(up);
});

test("the SBOM page's headings keep their sort button beside them", async ({page}) => {
  await page.goto(`/dashboard/${SUBJECT}/${VERSION}/sbom`);
  for (const tab of await page.getByRole("tab").all()) {
    await tab.click();
    expect(await apart(page), await tab.textContent()).toEqual([]);
  }
});
