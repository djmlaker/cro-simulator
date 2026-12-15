import { expect, test } from '@playwright/test';
import { advanceQuarter } from './advance';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } }, launchOptions: { slowMo: 450 } });

test('reviews won deals, churn and expansion against the committed plan and opens account detail', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByLabel('Company name').fill('Tanager AI');
  await page.getByLabel('Run seed').fill('2037');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByText('Board targets:', { exact: false })).toContainText('$5.5M');
  const customers = page.getByRole('region', { name: 'Customer portfolio' });
  await customers.getByText('15 named deals eligible in Q1', { exact: true }).click();
  const openSummary = customers.getByRole('region', { name: 'Eligible deals' }).locator('summary').filter({ hasText: /deal-1$/ });
  await openSummary.press('Enter');
  const openDeal = openSummary.locator('..');
  await expect(openDeal.getByText('Commercial', { exact: true })).toBeVisible();
  await expect(openDeal.getByText('Open', { exact: true })).toBeVisible();
  await customers.getByText('12 named deals in future quarters', { exact: true }).click();
  const futureSummary = customers.getByRole('region', { name: 'Future deals' }).locator('summary').filter({ hasText: /deal-16$/ });
  await futureSummary.press('Enter');
  await expect(futureSummary.locator('..').getByText('Evaluation', { exact: true })).toBeVisible();
  await customers.getByText('15 named deals eligible in Q1', { exact: true }).click();
  await customers.getByText('12 named deals in future quarters', { exact: true }).click();
  const response = page.getByRole('radio', { name: 'Keep standard support' });
  await response.press('Space');
  await expect(response).toBeChecked();
  await page.getByRole('button', { name: 'Advance quarter' }).click();

  const qbr = page.getByRole('region', { name: 'Quarterly business review' });
  await expect(qbr.getByRole('row', { name: /Quarterly NRR/ })).toContainText('96.0%');
  await expect(qbr.getByRole('row', { name: /Quarterly NRR/ })).toContainText('Missed');
  await expect(qbr.getByRole('row', { name: /Quarterly GRR/ })).toContainText('95.0%');
  await expect(qbr.getByText('Customer escalation:', { exact: false })).toContainText('Keep standard support');
  await qbr.getByText('5 renewal outcomes', { exact: true }).click();
  await expect(qbr.getByText('expanded · $250K → $300K', { exact: false })).toBeVisible();
  await expect(qbr.getByText('churned · $250K → $0', { exact: false })).toBeVisible();
  await qbr.screenshot({ path: testInfo.outputPath('01-m3-board-review.png') });

  await customers.getByLabel('Inspect account').selectOption('opening-1-1');
  await expect(customers.getByText('$300K', { exact: true })).toBeVisible();
  await expect(customers.getByText('expanded in Q1', { exact: true })).toBeVisible();
  await customers.getByText('12 named deals eligible in Q2', { exact: true }).click();
  await expect(customers.getByRole('region', { name: 'Eligible deals' }).locator('summary').filter({ hasText: /deal-16$/ })).toBeVisible();
  await customers.screenshot({ path: testInfo.outputPath('02-m3-customer-and-deals.png') });

  const metrics = page.getByRole('region', { name: 'Operating metrics' });
  await expect(metrics.getByText('Net revenue retention', { exact: true }).locator('..')).toContainText('96.0%');
  await expect(metrics.getByText('Expansion', { exact: true }).locator('..')).toContainText('$50K');
  await expect(metrics.getByText('Churn', { exact: true }).locator('..')).toContainText('$250K');
  await metrics.screenshot({ path: testInfo.outputPath('03-m3-retention-dashboard.png') });

  await advanceQuarter(page);
  await page.reload();
  await qbr.getByLabel('Review quarter').selectOption('1');
  await expect(qbr.getByRole('row', { name: /Quarterly NRR/ })).toContainText('96.0%');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const scorecard = qbr.getByRole('region', { name: 'Forecast and board scorecard' });
  expect(await scorecard.evaluate((element) => element.scrollWidth)).toBe(await scorecard.evaluate((element) => element.clientWidth));
  await qbr.screenshot({ path: testInfo.outputPath('04-m3-mobile-review.png') });
  await qbr.getByText('15 named deal outcomes', { exact: true }).click();
  const won = qbr.locator('summary').filter({ hasText: /deal-1 · Won$/ });
  await won.click();
  const wonDetail = won.locator('..');
  await expect(wonDetail.getByText('Commercial', { exact: true })).toBeVisible();
  await expect(wonDetail.getByText('Won', { exact: true })).toBeVisible();
  await expect(wonDetail.getByText('$250K', { exact: true })).toBeVisible();
  await wonDetail.screenshot({ path: testInfo.outputPath('05-m3-mobile-deal.png') });
  const notWon = qbr.locator('summary').filter({ hasText: /deal-2 · Not won$/ });
  await notWon.click();
  await expect(notWon.locator('..').getByText('Not won', { exact: true })).toBeVisible();
});
