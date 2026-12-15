import type { Page } from '@playwright/test';

export async function advanceQuarter(page: Page) {
  const responses = page.locator('fieldset').getByRole('radio');
  if (await responses.first().isVisible() && await responses.filter({ checked: true }).count() === 0) {
    await responses.first().check();
  }
  await page.getByRole('button', { name: 'Advance quarter' }).click();
}
