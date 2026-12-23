// /graph, opened without an asset query parameter, shows a branch the threat graph holds.  A
// branch enters the threat graph at the graph's first rebuild after the branch is watched, so
// the branch this test creates is not in it yet.  Without the parameter or a branch chosen
// before, the page falls back to the first branch by name.
//
// The branch's name in this test starts with "aaa-" so that it is that first branch: a page
// that ignored the threat graph would open on it and get a 404, and the test fails.  Named
// otherwise, the first branch could be one the threat graph holds, such as the seeded
// shop-app, and the test would pass whether the page checked the threat graph or not.
import {test, expect} from "@playwright/test";
import {consoleErrors} from "./helpers.mjs";

test("the graph page opens on a branch the graph holds", async ({page, request}, info) => {
  const errors = consoleErrors(page);
  const subject = `aaa-new-${info.project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const res = await request.put(`/v1/vulns/${subject}/production/sbom?project=shop`, {data: {
    bomFormat: "CycloneDX", specVersion: "1.6", version: 1,
    components: [{type: "library", name: "pkg-0", version: "1.0.0", purl: "pkg:npm/pkg-0@1.0.0"}]}});
  expect(res.ok()).toBe(true);

  await page.goto("/graph");
  const inGraph = JSON.parse(await page.locator("#graph-assets").textContent());
  await expect(page).toHaveURL(/\?asset=/);
  const shown = new URL(page.url()).searchParams.get("asset");
  expect(inGraph).toContain(shown);
  // A rebuild of the threat graph can run between the upload and the page load, so the
  // option is checked only while the new branch is still missing from the threat graph.
  if (!inGraph.includes(`${subject}/production`)) {
    await expect(page.locator(`#graph-asset option[value="${subject}/production"]`)).toBeDisabled();
  }
  await page.waitForLoadState("networkidle");
  // The unselectable option's label, the branch's name and "(not in the graph yet)", is the
  // longest in the branch menu, and the menu must still fit a phone's width.
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

// A branch disabled since the threat graph's last rebuild is still in the threat graph but no
// longer in the branch menu.  The test reproduces that state for the seeded shop-app by
// marking it disabled in GET /v1/vulns, and makes it the branch last chosen: the page must not
// open a branch its menu does not list.
test("the graph page does not reopen a remembered branch missing from its menu", async ({page}) => {
  const errors = consoleErrors(page);
  await page.addInitScript(() => localStorage.setItem("saarbar.graph.asset", "shop-app/production"));
  await page.route("**/v1/vulns?source=monitored", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const s of body.branches) {
      if (s.branch.repository === "shop-app" && s.branch.branch === "production") s.branch.disabled = true;
    }
    await route.fulfill({response, json: body});
  });

  await page.goto("/graph");
  const inGraph = JSON.parse(await page.locator("#graph-assets").textContent());
  expect(inGraph).toContain("shop-app/production");
  await page.waitForLoadState("networkidle");
  const shown = new URL(page.url()).searchParams.get("asset");
  expect(shown).not.toBe("shop-app/production");
  if (shown) await expect(page.locator("#graph-asset")).toHaveValue(shown);
  expect(errors).toEqual([]);
});
