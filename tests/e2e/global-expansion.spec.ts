import { expect, test } from '@playwright/test';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } } });

test('compares markets, commits and staffs EMEA, and inspects launch costs and pipeline', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByLabel('Company name').fill('Atlas AI');
  await page.getByRole('button', { name: 'Start run' }).click();
  const expansion = page.getByRole('region', { name: 'Global expansion', exact: true });
  const emea = expansion.getByRole('region', { name: 'EMEA', exact: true });
  const apac = expansion.getByRole('region', { name: 'APAC', exact: true });
  const advance = page.getByRole('button', { name: 'Advance quarter' });
  await expect(emea.getByRole('button', { name: 'Queue EMEA hub' })).toBeDisabled();
  await expect(apac.getByRole('button', { name: 'Queue APAC hub' })).toBeDisabled();
  await expect(emea.getByText('$145M', { exact: true })).toBeVisible();
  await expect(apac.getByText('$105M', { exact: true })).toBeVisible();
  await expansion.screenshot({ path: testInfo.outputPath('01-m6-market-comparison.png') });

  await advance.click();
  await emea.getByRole('button', { name: 'Queue EMEA hub' }).press('Enter');
  await expect(emea.getByText('Queued · opens Q3')).toBeVisible();
  await expect(expansion.getByText(/\$850K setup \+ \$0 upkeep/)).toBeVisible();
  await expansion.screenshot({ path: testInfo.outputPath('02-m6-queued-launch.png') });
  await advance.click();
  await expect(emea.getByText('Prelaunch this quarter')).toBeVisible();
  await expect(emea.getByText('$850K / $0', { exact: true })).toBeVisible();
  await expect(emea.getByText('Operational', { exact: true })).toBeVisible();

  const market = page.getByRole('region', { name: 'Recruiting marketplace' });
  const candidates = market.getByLabel('Inspect candidate');
  for (const role of ['Account executive', 'Sales engineer']) {
    await candidates.selectOption((await candidates.locator('option').filter({ hasText: new RegExp(`^${role} · .* · EMEA$`) }).getAttribute('value'))!);
    await market.getByRole('button', { name: 'Queue hire' }).press('Enter');
  }
  const roster = page.getByRole('region', { name: 'Current roster' });
  await roster.getByLabel('Personnel action').selectOption('assign');
  await roster.getByLabel('Destination territory').selectOption('EMEA:enterprise');
  await roster.getByRole('button', { name: 'Queue reassignment' }).press('Enter');
  await expect(expansion.getByText(/\$0 setup \+ \$180K upkeep/)).toBeVisible();
  await advance.click();
  await expect(emea.getByText('Q3 regional results')).toBeVisible();
  await expect(emea.getByText('Operational this quarter')).toBeVisible();
  await expect(emea.getByText('$0 / $180K', { exact: true })).toBeVisible();
  await expect(emea.getByText(/^[1-9]\d* \/ 0$/)).toBeVisible();
  await advance.click();
  await advance.click();
  await expect(emea.getByText('Q5 regional results')).toBeVisible();
  await expect(emea.getByText(/^\d+ \/ 8$/)).toBeVisible();
  await expansion.screenshot({ path: testInfo.outputPath('03-m6-regional-results.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(emea.getByText('Q5 regional results')).toBeVisible();
  await expect(emea.getByText('$0 / $180K', { exact: true })).toBeVisible();
  await emea.screenshot({ path: testInfo.outputPath('04-m6-mobile-emea.png') });
  const qbr = page.getByRole('region', { name: 'Quarterly business review' });
  await qbr.getByText('Regional results', { exact: true }).press('Enter');
  await expect(qbr.getByText(/EMEA · Operational.*\$180K upkeep/)).toBeVisible();
});
