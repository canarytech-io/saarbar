// The timeline of a branch's checks draws their counts on a scale whose caption stays clear
// of its numbers, three digits long here.
import {test, expect} from "@playwright/test";
import {SUBJECT, VERSION} from "../seed.mjs";

test("the scale's caption does not meet its numbers", async ({page}) => {
  await page.goto(`/dashboard/${SUBJECT}/${VERSION}`);
  const scale = page.locator("#timeline .scale.left");
  await expect(scale.locator("text.caption")).toHaveText("findings");
  const {caption, numbers} = await scale.evaluate((s) => ({
    caption: s.querySelector("text.caption").getBoundingClientRect().right,
    numbers: [...s.querySelectorAll("text:not(.caption)")]
      .map((t) => ({text: t.textContent, left: t.getBoundingClientRect().left})),
  }));
  expect(Math.max(...numbers.map((n) => n.text.length))).toBeGreaterThanOrEqual(3);
  for (const n of numbers) expect(n.left, n.text).toBeGreaterThan(caption);
});
