import type { Page } from '@playwright/test';

export async function advanceQuarter(page: Page) {
  const event = page.locator('fieldset.decision');
  const responses = event.getByRole('radio');
  if (await responses.first().isVisible() && await event.getByRole('radio', { checked: true }).count() === 0) {
    await responses.first().check();
  }
  await page.getByRole('button', { name: 'Advance quarter' }).click();
}
