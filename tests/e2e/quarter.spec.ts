import { expect, test } from '@playwright/test';
import { advanceQuarter } from './advance';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } }, launchOptions: { slowMo: 350 } });

test('compares strategic responses, accepts financing and checks cash and board results', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'The race to $100M ARR' })).toBeVisible();
  await page.getByLabel('Company name').fill('Northstar AI');
  await page.getByLabel('Run seed').fill('2110');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByText('Annual recurring revenue', { exact: true }).locator('..')).toContainText('$5M');
  await expect(page.getByText('Cash on hand', { exact: true }).locator('..')).toContainText('$20M');
  await expect(page.getByText('Seed 2110')).toBeVisible();
  const comparison = page.getByRole('table', { name: 'Forecast scenarios' });
  const planning = page.getByRole('heading', { name: 'Quarter 1 of 20' }).locator('..').locator('..').locator('..');
  await expect(comparison.getByRole('row', { name: /average win odds/i }).getByRole('cell')).toHaveCount(2);
  const win = await comparison.getByRole('row', { name: /average win odds/i }).getByRole('cell').allTextContents();
  expect(parseFloat(win[1]) - parseFloat(win[0])).toBeCloseTo(4);
  await expect(comparison.getByRole('row', { name: 'Event cost' })).toContainText('$300,000');
  const decision = page.getByRole('radio', { name: /fund competitive response/i });
  await expect(page.getByRole('button', { name: 'Advance quarter' })).toBeDisabled();
  await expect(page.getByText('Choose a response to the strategic event before advancing.')).toBeVisible();
  await decision.focus();
  await page.keyboard.press('Space');
  await expect(decision).toBeChecked();
  await planning.screenshot({ path: testInfo.outputPath('01-m7-response-comparison.png') });
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  const close = page.getByRole('region', { name: 'Quarter 1 results' });
  await expect(close.getByText('Event cost', { exact: true }).locator('..')).toContainText('$300K');
  const generated = await close.getByText(/new opportunities generated for quarter 3/i).textContent();
  const generatedCount = Number(generated?.match(/^\d+/)?.[0]);
  expect(generatedCount).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Quarter 2 of 20' })).toBeVisible();
  const funding = page.getByRole('radio', { name: 'Accept financing' });
  await expect(funding).not.toBeChecked();
  await funding.press('Space');
  const burn = await comparison.getByRole('row', { name: 'Net burn' }).getByRole('cell').allTextContents();
  expect(burn[0]).toBe(burn[1]);
  const arr = await comparison.getByRole('row', { name: 'Closing ARR' }).getByRole('cell').allTextContents();
  expect(arr[0]).toBe(arr[1]);
  const fundingCash = await comparison.getByRole('row', { name: 'Financing cash' }).getByRole('cell').last().textContent();
  expect(fundingCash).toMatch(/^\$(15|25)M$/);
  await page.getByRole('group', { name: /Financing offer/ }).screenshot({ path: testInfo.outputPath('02-m7-financing-offer.png') });
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 2 results' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Quarter 2 results' })
    .getByText('Event cost', { exact: true }).locator('..')).toContainText('$0');
  const qbr = page.getByRole('region', { name: 'Quarterly business review' });
  await expect(qbr.getByText('Financing cash', { exact: true }).locator('..')).toContainText(fundingCash!);
  await expect(qbr.getByText(/Board response:/)).toContainText(/confidence moved from .* ARR target .* burn target/);
  await expect(qbr.getByText(/Financing history:/)).toContainText(fundingCash!);
  await qbr.screenshot({ path: testInfo.outputPath('03-m7-financing-qbr.png') });
  await advanceQuarter(page);
  const thirdClose = page.getByRole('region', { name: 'Quarter 3 results' });
  await expect(thirdClose.getByText(new RegExp(`^\\d+ of ${generatedCount}$`))).toBeVisible();
});

test('chooses a response and advances on a narrow viewport without page overflow', async ({ page }, testInfo) => {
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
  const decision = page.getByRole('radio', { name: 'Mobilize escalation team', exact: false });
  await page.locator('label').filter({ has: decision }).click();
  await expect(decision).toBeChecked();
  await page.getByRole('group', { name: 'Customer escalation' }).screenshot({ path: testInfo.outputPath('04-m7-mobile-escalation.png') });
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('03-mobile-paid-quarter.png'), fullPage: true });
});
