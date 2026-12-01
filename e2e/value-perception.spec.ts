/** Value Perception selection, reveal, repetition, and persisted progress. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { srgbLightness, type Srgb } from "../src/geometry/oklab";
import type { ProgressStore } from "../src/storage/progress";

const PATCH_NAMES = ["A", "B", "C", "D"];

async function setRepeatDelay(page: Page, autoRepeatDelayMs: null | 1500) {
  await page.addInitScript((delay) => {
    const key = "draftsman-eye.settings.v1";
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify({ autoRepeatDelayMs: delay }));
    }
  }, autoRepeatDelayMs);
}

async function savedProgress(page: Page): Promise<ProgressStore> {
  const raw = await page.evaluate(() =>
    localStorage.getItem("draftsman-eye.progress.v10"),
  );
  if (!raw) throw new Error("Expected persisted progress");
  return JSON.parse(raw) as ProgressStore;
}

async function swatchLightness(swatch: Locator): Promise<number> {
  const fill = await swatch.getAttribute("fill");
  const rgb = fill?.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!rgb) throw new Error(`Expected an sRGB swatch, got ${fill}`);
  const channels: Srgb = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return srgbLightness(channels);
}

for (const [variant, id] of [
  ["Grayscale", "value-comparison-grayscale"],
  ["Color", "value-comparison-color"],
] as const) {
  test(`compares ${variant.toLowerCase()} patches, repeats, and persists accuracy`, async ({
    page,
  }) => {
    await setRepeatDelay(page, null);
    await page.goto("/");
    await page.getByRole("button", { name: /Value Perception/ }).click();
    const card = page.getByRole("article").filter({
      has: page.getByRole("heading", {
        name: `Value Comparison — ${variant}`,
      }),
    });
    await card.getByRole("button", { name: "Practice" }).click();
    await expect(page).toHaveURL(`/exercise/${id}`);
    const patches = page.getByRole("group", { name: "Patches" });
    const [left, right] = await Promise.all(
      [0, 1].map((index) =>
        swatchLightness(patches.locator("rect").nth(index)),
      ),
    );
    const correct = left > right ? 0 : 1;
    const darker = patches.getByRole("button", {
      name: `Patch ${PATCH_NAMES[1 - correct]}`,
    });
    await darker.click();
    const feedback = page.getByTestId("value-feedback");
    await expect(feedback).toContainText(
      `Score 0.0 · Incorrect · Patch ${PATCH_NAMES[correct]} is lighter`,
    );
    await expect(feedback).toContainText(
      `${(100 * Math.abs(left - right)).toFixed(1)} OKLab L points`,
    );
    await expect(
      patches.getByRole("button", { name: /Lighter/ }),
    ).toBeDisabled();

    await page.getByRole("button", { name: "Again" }).click();
    await expect(feedback).toBeHidden();
    await expect(
      patches.getByRole("button", { name: "Patch A", exact: true }),
    ).toBeFocused();
    const [nextLeft, nextRight] = await Promise.all(
      [0, 1].map((index) =>
        swatchLightness(patches.locator("rect").nth(index)),
      ),
    );
    const lighter = patches.getByRole("button", {
      name: `Patch ${nextLeft > nextRight ? "A" : "B"}`,
    });
    await lighter.press("Space");
    await expect(feedback).toContainText("Score 100.0 · Correct");

    const progress = await savedProgress(page);
    expect(progress.aggregates[id]).toMatchObject({ attempts: 2, ema: 35 });
    const buckets = Object.values(
      progress.dimensions.valueComparisonBuckets?.[id] ?? {},
    );
    expect(buckets.reduce((sum, bucket) => sum + bucket.attempts, 0)).toBe(2);
    expect(buckets.reduce((sum, bucket) => sum + bucket.correct, 0)).toBe(1);

    await page.reload();
    await page.getByText("Practice statistics").click();
    for (const [difficulty, bucket] of Object.entries(
      progress.dimensions.valueComparisonBuckets?.[id] ?? {},
    )) {
      const label = difficulty[0].toUpperCase() + difficulty.slice(1);
      await expect(
        page.getByText(
          `${label}: ${Math.round((100 * bucket.correct) / bucket.attempts)}% (${bucket.correct}/${bucket.attempts})`,
        ),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "Back to List" }).click();
    await expect(card).toContainText("35.0");
  });
}

test("matches the nearest neutral using the keyboard and persists signed bias", async ({
  page,
}) => {
  await setRepeatDelay(page, null);
  await page.goto("/exercise/value-matching");

  const scale = page.getByRole("group", { name: /Neutral grayscale/ });
  const background = await page
    .locator("html")
    .evaluate((root) => getComputedStyle(root).backgroundColor);
  expect(background).toBe("rgb(229, 229, 229)");
  await expect(page.locator(".value-field")).toHaveCSS(
    "background-color",
    background,
  );
  await expect(scale.getByRole("button")).toHaveCount(9);
  const target = await swatchLightness(page.locator(".value-target rect"));
  const steps = await Promise.all(
    Array.from({ length: 9 }, (_, index) =>
      swatchLightness(scale.locator("rect").nth(index)),
    ),
  );
  const closest = steps.reduce(
    (best, step, index) =>
      Math.abs(step - target) < Math.abs(steps[best] - target) ? index : best,
    0,
  );
  const error = closest < 8 ? 1 : -2;
  const direction = error > 0 ? "too light" : "too dark";
  const signed = error > 0 ? `+${error}` : String(error);
  const chosen = closest + error + 1;
  await scale
    .getByRole("button", { name: `Gray step ${chosen}`, exact: true })
    .press("Enter");
  await expect(page.getByTestId("value-feedback")).toContainText(
    `Closest gray ${closest + 1} · Your choice ${chosen} · Error ${signed} steps (${direction})`,
  );
  await expect(
    scale.getByRole("button", { name: `Gray step ${closest + 1}, Match` }),
  ).toBeDisabled();
  await expect(
    scale.getByRole("button", { name: `Gray step ${chosen}, Your pick` }),
  ).toBeDisabled();
  const corrected = page
    .locator(".value-target")
    .filter({ hasText: "Your choice in color" });
  await expect(corrected).toBeVisible();
  expect(await swatchLightness(corrected.locator("rect"))).toBeCloseTo(
    steps[chosen - 1],
    2,
  );
  const progress = await savedProgress(page);
  expect(progress.aggregates["value-matching"]?.attempts).toBe(1);
  expect(progress.attempts.at(-1)?.signedError).toBe(error);

  await page.getByRole("button", { name: "Again" }).click();
  await expect(corrected).toHaveCount(0);
  await expect(
    scale.getByRole("button", { name: "Gray step 1" }),
  ).toBeEnabled();
  await page.reload();
  await page.getByText("Practice statistics").click();
  await expect(
    page.getByText(`Mean signed error: ${signed} steps (${direction})`),
  ).toBeVisible();
  await expect(
    page.getByText(`Mean absolute error: ${Math.abs(error).toFixed(1)} steps`),
  ).toBeVisible();
  const freshTarget = await swatchLightness(page.locator(".value-target rect"));
  const freshClosest = steps.reduce(
    (best, step, index) =>
      Math.abs(step - freshTarget) < Math.abs(steps[best] - freshTarget)
        ? index
        : best,
    0,
  );
  await scale
    .getByRole("button", { name: `Gray step ${freshClosest + 1}`, exact: true })
    .click();
  await expect(page.getByTestId("value-feedback")).toContainText("Score 100.0");
  await expect(corrected).toHaveCount(0);
  await page.getByRole("button", { name: "Back to List" }).click();
  await expect(page.locator("html")).not.toHaveCSS(
    "background-color",
    background,
  );
});

test.describe("touch ordering", () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } });

  test("ranks patches by tap and records a curriculum attempt", async ({
    page,
  }) => {
    await setRepeatDelay(page, null);
    await page.goto("/curriculum");
    await page.getByRole("button", { name: /Value Perception/ }).click();
    const row = page
      .locator(".curriculum-row")
      .filter({ hasText: "Value Ordering" });
    await row.getByRole("button", { name: "Value Ordering" }).tap();
    const patches = page.getByRole("group", { name: "Patches" });
    const lightness = await Promise.all(
      PATCH_NAMES.map((_, index) =>
        swatchLightness(patches.locator("rect").nth(index)),
      ),
    );
    const correct = PATCH_NAMES.map((_, index) => index).sort(
      (a, b) => lightness[b] - lightness[a],
    );
    const patch = (index: number) =>
      patches.getByRole("button", {
        name: new RegExp(`^Patch ${PATCH_NAMES[index]}`),
      });

    await patch(correct[0]).tap();
    await expect(patch(correct[0])).toHaveAttribute("aria-pressed", "true");
    await patch(correct[0]).tap();
    await expect(patch(correct[0])).toHaveAttribute("aria-pressed", "false");
    const answer = [correct[1], correct[0], correct[2], correct[3]];
    for (const index of answer.slice(0, 3)) await patch(index).tap();
    await expect(page.getByTestId("value-feedback")).toBeHidden();
    await patch(answer[3]).tap();
    await expect(page.getByTestId("value-feedback")).toContainText(
      `Score 83.3 · Correct order ${correct.map((index) => PATCH_NAMES[index]).join(" → ")} · Incorrect pairs 1 of 6`,
    );
    await expect(patch(correct[0])).toHaveAccessibleName(/Yours 2 · Correct 1/);
    await page.getByRole("button", { name: "Again" }).tap();
    await expect(patches.getByRole("button", { pressed: false })).toHaveCount(
      4,
    );
    await page.getByRole("button", { name: "Back to Curriculum" }).tap();
    const executions = row.locator(".curriculum-stat").nth(1);
    await expect(executions).toHaveText("1");

    await page.reload();
    await expect(executions).toHaveText("1");
    const aggregate = (await savedProgress(page)).aggregates["value-ordering"];
    expect(aggregate?.attempts).toBe(1);
    expect(aggregate?.ema).toBeCloseTo((100 * 5) / 6);
  });
});

test("pauses and resumes automatic repetition, then supports Auto Next", async ({
  page,
}) => {
  await setRepeatDelay(page, 1500);
  await page.clock.install();
  await page.goto("/exercise/value-comparison-color");
  await page.getByRole("button", { name: "Patch A" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.clock.runFor(2000);
  await expect(page.getByTestId("value-feedback")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.clock.runFor(1600);
  await expect(page.getByTestId("value-feedback")).toBeHidden();
  await page.getByRole("button", { name: "Patch A" }).click();
  await page.getByRole("button", { name: "Auto Next" }).click();
  await expect(page.getByText("Auto Drill", { exact: true })).toBeVisible();
  expect(
    (await savedProgress(page)).aggregates["value-comparison-color"]?.attempts,
  ).toBe(2);
});

test.describe("value grouping on a narrow touch screen", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });

  test("selects irregular regions and reveals their grays in place", async ({
    page,
  }) => {
    await setRepeatDelay(page, null);
    await page.goto("/curriculum");
    await page.getByRole("button", { name: /Value Perception/ }).click();
    await page
      .getByRole("button", { name: "Value Grouping", exact: true })
      .tap();
    const field = page.getByRole("group", { name: "Value grouping field" });
    const polygons = field.locator("polygon");
    const reference = field.getByRole("img", { name: "Reference region" });
    const regions = field.getByRole("button");
    const lightness = await swatchLightness(reference.locator("polygon"));
    const points = await polygons.evaluateAll((elements) =>
      elements.map((polygon) => polygon.getAttribute("points")),
    );
    expect(points.length).toBeGreaterThanOrEqual(6);
    expect(points.length).toBeLessThanOrEqual(9);
    const box = await field.boundingBox();
    expect((box!.width * 88) / 400).toBeGreaterThanOrEqual(44);

    const levels = await Promise.all(
      Array.from({ length: points.length - 1 }, (_, index) =>
        swatchLightness(regions.nth(index).locator("polygon")),
      ),
    );
    const matches = levels.flatMap((level, index) =>
      Math.abs(level - lightness) < 0.01 ? [index] : [],
    );
    const extra = levels.findIndex(
      (level) => Math.abs(level - lightness) > 0.05,
    );
    await regions.nth(matches[0]).tap();
    await expect(regions.nth(matches[0])).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await regions.nth(extra).press("Space");
    await expect(regions.nth(extra)).toHaveAttribute("aria-pressed", "true");
    await regions.nth(extra).press("Space");
    await expect(regions.nth(extra)).toHaveAttribute("aria-pressed", "false");
    await regions.nth(extra).tap();

    await page.getByRole("button", { name: "Commit" }).click();
    const feedback = page.getByTestId("value-feedback");
    await expect(feedback).toContainText(
      `Found 1 · Missed ${matches.length - 1} · Extra 1`,
    );
    await expect(regions.nth(matches[0])).toHaveAccessibleName(/Found/);
    await expect(regions.nth(matches[1])).toHaveAccessibleName(/Missed/);
    await expect(regions.nth(extra)).toHaveAccessibleName(/Extra/);
    const referenceGray = await reference
      .locator("polygon")
      .getAttribute("fill");
    for (const match of matches)
      await expect(regions.nth(match).locator("polygon")).toHaveAttribute(
        "fill",
        referenceGray!,
      );
    expect(
      await polygons.evaluateAll((elements) =>
        elements.map((polygon) => polygon.getAttribute("points")),
      ),
    ).toEqual(points);

    expect(
      (await savedProgress(page)).aggregates["value-grouping"],
    ).toMatchObject({
      attempts: 1,
      ema: 100 / (matches.length + 1),
    });
    await page.getByRole("button", { name: "Again" }).click();
    await expect(feedback).toBeHidden();
    await expect(regions.first()).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("value grouping variants", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });

  for (const [slug, count, vertices, radius] of [
    ["16", 16, 4, 42],
    ["triangles", 12, 3, 39],
  ] as const) {
    test(`plays the ${slug} field with room to tap`, async ({ page }) => {
      await setRepeatDelay(page, null);
      await page.goto(`/exercise/value-grouping-${slug}`);
      const field = page.getByRole("group", { name: "Value grouping field" });
      const polygons = field.locator("polygon");
      await expect(polygons).toHaveCount(count);
      const points = await polygons.evaluateAll((elements) =>
        elements.map(
          (polygon) => polygon.getAttribute("points")?.split(" ").length,
        ),
      );
      expect(points.every((length) => length === vertices)).toBe(true);
      const box = await field.boundingBox();
      expect((box!.width * 2 * radius) / 400).toBeGreaterThanOrEqual(44);

      const region = field.getByRole("button").first();
      await region.scrollIntoViewIfNeeded();
      const center = await region.locator("text").evaluate((marker) => {
        const text = marker as SVGTextElement;
        return new DOMPoint(
          Number(text.getAttribute("x")),
          Number(text.getAttribute("y")),
        )
          .matrixTransform(text.getScreenCTM()!)
          .toJSON();
      });
      await page.touchscreen.tap(center.x, center.y);
      await expect(region).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Commit" }).click();
      await expect(page.getByTestId("value-feedback")).toContainText("Missed");
      expect(
        (await savedProgress(page)).aggregates[`value-grouping-${slug}`]
          ?.attempts,
      ).toBe(1);
    });
  }
});
