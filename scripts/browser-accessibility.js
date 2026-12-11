async (page) => {
  const results = [];
  const audit = async (name) => {
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    const result = await page.evaluate(async () => {
      const { violations, passes } = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        passes: passes.length,
        violations: violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      };
    });
    results.push({ name, ...result });
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://127.0.0.1:4205/inbox");
  await page.locator(".ticket-row").first().waitFor();
  await audit("desktop inbox");
  await page.getByRole("button", { name: "New ticket", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await audit("create dialog");
  await page.keyboard.press("Escape");
  results.push({
    name: "dialog focus recovery",
    focused: await page.evaluate(() =>
      document.activeElement?.textContent?.trim(),
    ),
  });
  await page.locator(".ticket-row").first().click();
  await page.locator(".message-body").first().waitFor();
  await audit("desktop conversation");
  await page.setViewportSize({ width: 390, height: 844 });
  await audit("mobile conversation");
  await page.getByRole("link", { name: "Insights", exact: true }).click();
  await page.locator(".metrics-strip").waitFor();
  await audit("mobile insights");
  await page.getByRole("link", { name: "Engineering" }).click();
  await audit("mobile engineering");
  await page.setViewportSize({ width: 320, height: 780 });
  results.push({
    name: "320px reflow",
    overflow: await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  });
  return results;
}
