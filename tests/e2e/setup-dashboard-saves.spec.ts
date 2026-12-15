import { expect, test } from '@playwright/test';
import { saveKey } from '../../src/persistence/save';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } }, launchOptions: { slowMo: 500 } });

test('creates a company, charts two quarters, reloads and restores a JSON backup', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a company name');
  await page.getByLabel('Company name').fill('Juniper AI');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('AI category').selectOption('ai-governance');
  await page.getByLabel('Pricing model').selectOption('usage-commit');
  await page.getByLabel('Focus type').selectOption('segment');
  await page.getByLabel('Sales focus').selectOption('strategic');
  await expect(page.getByText('Gain 2 percentage points of win probability.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('01-m2-company-setup.png') });
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByRole('heading', { name: 'Juniper AI' })).toBeVisible();
  await expect(page.getByText('AI governance · Committed usage · Strategic focus')).toBeVisible();
  await expect(page.getByText('Seed 2025')).toBeVisible();
  await expect(page.getByRole('row', { name: /^Opening / })).toContainText('$5M');
  await expect(page.getByRole('row', { name: /^Opening / })).toContainText('$20M');
  const advance = page.getByRole('button', { name: 'Advance quarter' });
  await advance.click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  const q1 = page.getByRole('region', { name: 'Quarter 1 results' });
  await expect(q1.getByText('Cash collected', { exact: true }).locator('..')).toContainText('$0');
  await advance.click();
  await expect(page.getByRole('heading', { name: 'Quarter 2 results' })).toBeVisible();
  const history = page.getByRole('region', { name: 'Quarterly history' });
  const q2 = history.getByRole('row', { name: /^Q2 / });
  const quarterData = await q2.getByRole('cell').allTextContents();
  await expect(history.getByRole('row', { name: /^Q1 / })).toBeVisible();
  await expect(history.getByRole('region', { name: 'ARR trend' }).locator('.recharts-line-curve')).toBeVisible();
  await expect(history.getByRole('region', { name: 'Cash trend' }).locator('.recharts-line-curve')).toBeVisible();
  const beforeReload = await page.evaluate((key) => localStorage.getItem(key), saveKey);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Quarter 3 of 20' })).toBeVisible();
  await expect(q2.getByRole('cell')).toHaveText(quarterData);
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBe(beforeReload);
  await page.screenshot({ path: testInfo.outputPath('02-m2-restored-dashboard.png') });
  await history.scrollIntoViewIfNeeded();
  await history.screenshot({ path: testInfo.outputPath('03-m2-quarterly-history.png') });

  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Export save' }).click(),
  ]);
  const backup = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(backup);
  await advance.click();
  await expect(page.getByRole('heading', { name: 'Quarter 3 results' })).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import save' }).click(),
  ]);
  page.once('dialog', (dialog) => dialog.accept());
  await chooser.setFiles(backup);
  await expect(page.getByRole('status')).toContainText('Run imported.');
  await expect(page.getByRole('heading', { name: 'Quarter 3 of 20' })).toBeVisible();
  await expect(q2.getByRole('cell')).toHaveText(quarterData);
  await expect(history.getByRole('row', { name: /^Q3 / })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Juniper AI' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quarter 3 of 20' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('04-m2-mobile-dashboard.png') });
});
