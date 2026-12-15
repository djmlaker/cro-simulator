import { expect, test } from '@playwright/test';

test('compares plans, funds a turn and plays until the new pipeline can close', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'The race to $100M ARR' })).toBeVisible();
  await page.getByLabel('Company name').fill('Northstar AI');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByText('Annual recurring revenue', { exact: true }).locator('..')).toContainText('$5M');
  await expect(page.getByText('Cash on hand', { exact: true }).locator('..')).toContainText('$20M');
  await expect(page.getByText('Seed 2025')).toBeVisible();
  const comparison = page.getByRole('table', { name: 'Forecast scenarios' });
  await expect(comparison.getByRole('row', { name: /new opportunities/i })).toHaveText(/18\.2.*23\.7/);
  await expect(comparison.getByRole('row', { name: /campaign cost/i })).toContainText('$250,000');
  await expect(page.getByText(/selected plan: no spend/i)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('01-opening-forecast.png'), fullPage: true });

  const decision = page.getByRole('switch', { name: /fund pipeline boost/i });
  await decision.focus();
  await page.keyboard.press('Space');
  await expect(decision).toBeChecked();
  await expect(page.getByText(/selected plan: fund boost/i)).toBeVisible();
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  const close = page.getByRole('region', { name: 'Quarter 1 results' });
  await expect(close.getByText('Campaign cost', { exact: true }).locator('..')).toContainText('$250K');
  const generated = await close.getByText(/new opportunities generated for quarter 3/i).textContent();
  const generatedCount = Number(generated?.match(/^\d+/)?.[0]);
  expect(generatedCount).toBeGreaterThan(18);
  await expect(page.getByRole('heading', { name: 'Quarter 2 of 20' })).toBeVisible();
  await expect(decision).not.toBeChecked();
  await page.screenshot({ path: testInfo.outputPath('02-paid-quarter-close.png'), fullPage: true });

  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 2 results' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Quarter 2 results' })
    .getByText('Campaign cost', { exact: true }).locator('..')).toContainText('$0');
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  const thirdClose = page.getByRole('region', { name: 'Quarter 3 results' });
  await expect(thirdClose.getByText(new RegExp(`^\\d+ of ${generatedCount}$`))).toBeVisible();
});

test('funds and advances on a narrow viewport without page overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  for (const label of ['Pricing model', 'Focus type']) {
    const fits = await page.getByLabel(label).evaluate((element) => {
      if (!(element instanceof HTMLSelectElement)) return false;
      const styles = getComputedStyle(element);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = `${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`;
      const available = element.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
      return available >= context.measureText(element.selectedOptions[0].text).width;
    });
    expect(fits, `${label} selection fits without clipping`).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath('04-mobile-setup-labels.png'), fullPage: true });
  await page.getByLabel('Company name').fill('Northstar AI');
  await page.getByRole('button', { name: 'Start run' }).click();
  const decision = page.getByRole('switch', { name: /fund pipeline boost/i });
  await page.locator('label').filter({ has: decision }).click();
  await expect(decision).toBeChecked();
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('03-mobile-paid-quarter.png'), fullPage: true });
});
