async (page) => {
  const origin = 'https://relay-support-desk.shaktiram.workers.dev';
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const [route, ready, name] of [
    ['/inbox', '.ticket-row', 'inbox'],
    ['/tickets/RL-1048', '.message-body', 'conversation'],
    ['/insights', '.metrics-strip', 'insights'],
  ]) {
    await page.goto(origin + route);
    await page.locator(ready).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `output/playwright/published-${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + '/inbox');
  await page.locator('.ticket-row').first().waitFor();
  await page.screenshot({ path: 'output/playwright/published-mobile.png', fullPage: true });
  return { screenshots: 4, origin };
}
