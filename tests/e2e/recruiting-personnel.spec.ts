import { expect, test } from '@playwright/test';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } } });

test('recruits an AE and support rep, previews their cost, and manages the roster after quarter close', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByLabel('Company name').fill('Meridian AI');
  await page.getByRole('button', { name: 'Start run' }).click();

  const market = page.getByRole('region', { name: 'Recruiting marketplace' });
  const roster = page.getByRole('region', { name: 'Current roster' });
  const staffing = () => page.getByRole('region', { name: /Staffing plan/ });
  const payroll = () => staffing().getByText('Quarterly base payroll', { exact: true }).locator('..');
  const openingPayroll = await payroll().innerText();
  await expect(roster.getByText('5 employees · 3 AEs')).toBeVisible();
  await market.getByLabel('Queue hire annual base').scrollIntoViewIfNeeded();
  const candidate = market.getByLabel('Inspect candidate');
  const ae = await candidate.inputValue();
  await market.screenshot({ path: testInfo.outputPath('01-m4-recruiting-marketplace.png') });
  await market.getByRole('button', { name: 'Queue hire' }).click();
  const se = await candidate.locator('option').filter({ hasText: /Sales engineer/ }).first().getAttribute('value');
  expect(se).not.toBeNull();
  await candidate.selectOption(se!);
  await market.getByRole('button', { name: 'Queue hire' }).click();
  await expect(staffing().getByText('Starting headcount').locator('..')).toContainText('7');
  await expect(payroll()).not.toHaveText(openingPayroll);
  await staffing().getByText('Projected roster and ramp').click();
  await expect(staffing().getByText(/Account executive · 25.0% ramp/)).toBeVisible();
  await expect(staffing().getByText(/Sales engineer · 50.0% ramp/)).toBeVisible();
  await staffing().screenshot({ path: testInfo.outputPath('02-m4-hire-cost-and-ramp.png') });

  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  await page.reload();
  await expect(roster.getByText('7 employees · 4 AEs')).toBeVisible();
  const employee = roster.getByLabel('Inspect employee');
  await employee.selectOption(ae);
  await expect(roster.getByText('Q2 role ramp').locator('..')).toContainText('50.0%');
  const base = await roster.getByText('Annual base', { exact: true }).locator('..').innerText();
  await employee.selectOption(se!);
  await expect(roster.getByText('Q2 role ramp').locator('..')).toContainText('75.0%');
  await expect(roster.getByText('Annual base', { exact: true }).locator('..')).not.toHaveText(base);
  await roster.screenshot({ path: testInfo.outputPath('03-m4-roster-after-close.png') });

  await roster.getByLabel('Personnel action').selectOption('fire');
  await roster.getByRole('button', { name: 'Queue dismissal' }).click();
  await expect(staffing().getByText('Starting headcount').locator('..')).toContainText('6');
  await expect(staffing().getByText('One-time severance').locator('..')).not.toContainText('$0');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await staffing().screenshot({ path: testInfo.outputPath('04-m4-mobile-dismissal-preview.png') });
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Quarter 2 results' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Quarterly business review' }).getByText(/Dismissed:/)).toBeVisible();
});
