import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { referencePlan, runReference } from '../../src/engine/balance.test-helper';
import { advanceQuarter } from '../../src/engine/game';
import type { GameState } from '../../src/engine/game';
import { dollars } from '../../src/features/format';
import { makeSave, saveKey, serializeSave } from '../../src/persistence/save';

async function resume(page: Page, state: GameState) {
  await page.addInitScript(({ key, raw }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
  }, { key: saveKey, raw: serializeSave(makeSave(state, state.completedQuarter + 1)) });
  await page.goto('/');
}

const boardResponse = (page: Page, respond: boolean) =>
  page.getByRole('group', { name: 'Board pressure' }).getByRole('radio').nth(respond ? 1 : 0);

test.use({ video: 'on' });

test('finishes the reference win on desktop, retains the scorecard after reload and guards restart', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = runReference(2025, 'scale', 19);
  const plan = referencePlan(state, 'scale');
  const final = advanceQuarter(state, plan);
  if ('error' in final) throw new Error(final.error);
  await resume(page, state);
  await expect(page.getByText(/\$100M ARR reached early/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quarter 20 of 20' })).toBeVisible();
  const advance = page.getByRole('button', { name: 'Advance quarter' });
  await expect(advance).toBeDisabled();
  for (const action of plan.actions ?? []) {
    expect(action.kind).toBe('hire');
    await page.getByLabel('Inspect candidate').selectOption(String(action.id));
    await page.getByRole('button', { name: 'Queue hire' }).click();
  }
  await boardResponse(page, true).press('Space');
  await advance.press('Enter');
  const title = page.getByRole('heading', { name: 'Final scorecard' });
  const score = page.getByRole('region', { name: 'Final scorecard' });
  await expect(title).toBeFocused();
  await expect(score.getByText('Target reached', { exact: true })).toBeVisible();
  await expect(score.getByText('ARR vs. $100M target').locator('..')).toContainText(dollars(final.state.arr));
  await expect(score.getByText('Closing cash').locator('..')).toContainText(dollars(final.state.cash));
  const funded = final.state.history.find(({ financing }) => financing)!.financing!;
  await expect(score.getByText('Financing raised').locator('..')).toContainText(`1 round · ${dollars(funded)}`);
  await expect(advance).toHaveCount(0);
  await score.screenshot({ path: testInfo.outputPath('01-final-scorecard.png') });
  await page.getByRole('region', { name: 'Operating metrics' }).screenshot({ path: testInfo.outputPath('02-executive-dashboard.png') });
  await page.reload();
  await expect(score.getByText('Target reached', { exact: true })).toBeVisible();
  await expect(score.getByText('Closing cash').locator('..')).toContainText(dollars(final.state.cash));
  const before = await page.evaluate((key) => localStorage.getItem(key), saveKey);
  const start = page.getByRole('button', { name: 'Start run' });
  const newRun = page.getByRole('button', { name: 'New run' });
  await newRun.press('Enter');
  await expect(page.getByRole('heading', { name: 'Create your company' })).toBeFocused();
  await page.getByLabel('Company name').fill('Next Career');
  page.once('dialog', (dialog) => dialog.dismiss());
  await start.press('Enter');
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBe(before);
  await page.getByRole('button', { name: 'Back to dashboard' }).press('Enter');
  await expect(title).toBeFocused();
  await newRun.press('Enter');
  await page.getByLabel('Company name').fill('Next Career');
  page.once('dialog', (dialog) => dialog.accept());
  await start.press('Enter');
  await expect(page.getByRole('heading', { name: 'Next Career' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quarter 1 of 20' })).toBeFocused();
});

test.describe('mobile career', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('uses a keyboard response on mobile and finishes with a solvent miss', async ({ page }, testInfo) => {
    const state = runReference(2025, 'retain', 19);
    const plan = referencePlan(state, 'retain');
    const final = advanceQuarter(state, plan);
    if ('error' in final) throw new Error(final.error);
    await resume(page, runReference(2025, 'retain', 17));
    const accept = page.getByRole('radio', { name: 'Accept financing' });
    await page.getByRole('radio', { name: 'Decline financing' }).press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(accept).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const funding = page.getByRole('region', { name: 'Quarter 18 of 20' });
    await expect(funding.getByRole('row', { name: 'Financing cash' }).getByRole('cell')).toHaveText(['$0', '$25M']);
    await funding.screenshot({ path: testInfo.outputPath('03-mobile-decision.png') });
    const advance = page.getByRole('button', { name: 'Advance quarter' });
    await advance.press('Enter');
    for (const prefix of [18, 19]) {
      await expect(page.getByRole('heading', { name: `Quarter ${prefix + 1} of 20` })).toBeFocused();
      const nextPlan = referencePlan(runReference(2025, 'retain', prefix), 'retain');
      for (const action of nextPlan.actions ?? []) {
        expect(action.kind).toBe('hire');
        await page.getByLabel('Inspect candidate').selectOption(String(action.id));
        await page.getByRole('button', { name: 'Queue hire' }).click();
      }
      if (nextPlan.eventChoice) {
        await boardResponse(page, true).press('Space');
        await expect(page.getByText(/no next quarter for a pipeline penalty/)).toBeVisible();
      }
      await advance.press('Enter');
    }
    const score = page.getByRole('region', { name: 'Final scorecard' });
    await expect(score.getByText('Target missed', { exact: true })).toBeVisible();
    await expect(score.getByText('ARR vs. $100M target').locator('..')).toContainText(dollars(final.state.arr));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await score.screenshot({ path: testInfo.outputPath('04-mobile-scorecard.png') });
  });
});

test('ends a cash-starved run immediately and reloads the bankruptcy result', async ({ page }) => {
  await resume(page, runReference(222, 'exit-sales', 18));
  await expect(page.getByRole('heading', { name: 'Quarter 19 of 20' })).toBeVisible();
  await boardResponse(page, false).press('Space');
  await page.getByRole('button', { name: 'Advance quarter' }).click();
  const score = page.getByRole('region', { name: 'Final scorecard' });
  await expect(score.getByText('Run ended in bankruptcy')).toBeVisible();
  await expect(score.getByText('Operating runway').locator('..')).toContainText('0 quarters');
  await page.reload();
  await expect(score.getByText('Run ended in bankruptcy')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Advance quarter' })).toHaveCount(0);
});

test('offers onboarding and a keyboard skip link, and keeps an active save if restart is declined', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('region', { name: 'How to play' })).toContainText('closing Q20 with at least $100M ARR');
  await page.getByLabel('Company name').fill('Original');
  await page.getByRole('button', { name: 'Start run' }).press('Enter');
  const before = await page.evaluate((key) => localStorage.getItem(key), saveKey);
  expect(before).not.toBeNull();
  await page.getByRole('button', { name: 'New run' }).press('Enter');
  await page.getByLabel('Company name').fill('Not yet');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Start run' }).press('Enter');
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBe(before);
  await page.getByRole('button', { name: 'Back to dashboard' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Original' })).toBeVisible();
});
