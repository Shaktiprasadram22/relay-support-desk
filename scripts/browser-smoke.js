async (page) => {
  page.setDefaultTimeout(12000);
  const checks = [];
  const check = (condition, name) => {
    if (!condition) throw new Error(name);
    checks.push(name);
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://127.0.0.1:4205/engineering");
  const agentButton = page.getByRole("button", { name: "Switch to agent" });
  if (await agentButton.isVisible()) await agentButton.click();
  await page.getByRole("button", { name: "Reset sample data", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset sample data", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.locator(".primary-nav a").filter({ hasText: "Inbox" }).click();
  await page.locator(".ticket-row").first().waitFor();
  await page.getByRole("button", { name: "New ticket", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New ticket" });
  await dialog
    .getByLabel("Subject", { exact: true })
    .fill("Browser QA: investigate webhook delivery");
  await dialog
    .getByLabel("Customer name", { exact: true })
    .fill("Taylor Example");
  await dialog
    .getByLabel("Customer email", { exact: true })
    .fill("taylor@example.com");
  await dialog
    .getByLabel("Description")
    .fill(
      "A complete browser workflow checks creation, replies, status changes, and persistence.",
    );
  await dialog.getByLabel("Priority", { exact: true }).selectOption("high");
  await dialog.getByLabel("Assign to", { exact: true }).selectOption("maya");
  await dialog
    .getByRole("button", { name: "Create ticket", exact: true })
    .click();
  await page.waitForURL("**/tickets/**");
  await page
    .getByRole("heading", { name: "Browser QA: investigate webhook delivery" })
    .waitFor();
  check(true, "Create ticket navigates to the saved conversation");
  await page
    .getByLabel("Your message", { exact: true })
    .fill(
      "We have reproduced the issue and are checking the signing configuration.",
    );
  await page.getByRole("button", { name: "Send reply", exact: true }).click();
  await page
    .getByText(
      "We have reproduced the issue and are checking the signing configuration.",
      { exact: true },
    )
    .waitFor();
  check(true, "Reply is saved and rendered");
  await page.getByLabel("Status", { exact: true }).selectOption("waiting");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.waitForFunction(() =>
    document
      .querySelector(".detail-kicker .status")
      ?.textContent?.includes("Waiting"),
  );
  await page.reload();
  await page
    .getByText(
      "We have reproduced the issue and are checking the signing configuration.",
      { exact: true },
    )
    .waitFor();
  check(
    (await page.locator(".detail-kicker .status").innerText()).includes(
      "Waiting",
    ),
    "Ticket changes and reply persist after reload",
  );
  await page.screenshot({
    path: "output/playwright/conversation-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Back to inbox", exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Search tickets" })
    .fill("Browser QA");
  await page.waitForFunction(
    () => document.querySelectorAll(".ticket-row").length === 1,
  );
  check(
    new URL(page.url()).searchParams.get("q") === "Browser QA",
    "Debounced search persists in the URL",
  );
  await page
    .getByRole("searchbox", { name: "Search tickets" })
    .fill("there-is-no-ticket-like-this");
  await page.getByRole("heading", { name: "No conversations found" }).waitFor();
  check(true, "Filtered empty state is recoverable");
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page.waitForFunction(
    () => new URL(location.href).searchParams.get("page") === "2" && document.querySelector(".page-current")?.textContent?.includes("Page 2"),
  );
  check(
    (await page.locator(".page-current").innerText()).includes("Page 2"),
    "Pagination changes the requested page",
  );
  await page.getByRole("link", { name: "Engineering LAB" }).click();
  await page.getByRole("button", { name: "Try viewer access" }).click();
  await page.getByRole("button", { name: "Switch to agent" }).waitFor();
  await page.locator(".primary-nav a").filter({ hasText: "Inbox" }).click();
  await page.waitForFunction(() => document.querySelector('.inbox-page .btn.primary')?.disabled === true);
  check(
    await page
      .getByRole("button", { name: "New ticket", exact: true })
      .isDisabled(),
    "Viewer access disables ticket mutations",
  );
  await page
    .getByRole("combobox", { name: "Workspace", exact: true })
    .selectOption("orbit");
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".ticket-row")].every((a) =>
        a.getAttribute("href")?.includes("RL-20"),
      ) && document.querySelectorAll(".ticket-row").length === 12,
  );
  check(true, "Switching workspace changes the visible tenant data");
  await page
    .getByRole("combobox", { name: "Workspace", exact: true })
    .selectOption("northstar");
  await page.getByRole("link", { name: "Engineering LAB" }).click();
  await page.getByRole("button", { name: "Switch to agent" }).click();
  await page
    .getByRole("button", { name: "Reset sample data", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Keep my changes" })
    .click();
  check(true, "Reset offers a non-destructive cancel path");
  await page
    .getByRole("button", { name: "Reset sample data", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Reset sample data", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.locator(".primary-nav a").filter({ hasText: "Inbox" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector(".heading-count")?.textContent?.trim() === "48",
  );
  check(true, "Reset restores the original sample workspace");
  await page.screenshot({
    path: "output/playwright/inbox-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "390px inbox has no horizontal overflow",
  );
  await page.screenshot({
    path: "output/playwright/inbox-mobile.png",
    fullPage: true,
  });
  await page.locator(".ticket-row").first().click();
  await page.locator(".message-body").first().waitFor();
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "390px conversation has no horizontal overflow",
  );
  await page.screenshot({
    path: "output/playwright/conversation-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("link", { name: "Insights", exact: true }).click();
  await page.locator(".metrics-strip").waitFor();
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "768px insights has no horizontal overflow",
  );
  await page.screenshot({
    path: "output/playwright/insights-tablet.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "output/playwright/insights-desktop.png",
    fullPage: true,
  });
  return { passed: checks.length, checks };
}
