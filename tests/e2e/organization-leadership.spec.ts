import { expect, test } from '@playwright/test';
import { advanceQuarter } from './advance';
import { createGame, forecast } from '../../src/engine/game';
import { dollars } from '../../src/features/format';
import { makeSave, saveKey, serializeSave } from '../../src/persistence/save';

test.use({ video: { mode: 'on', size: { width: 1440, height: 1000 } } });

test('keeps the employee in staffing, payroll and leadership forecasts until departure is chosen', async ({ page }) => {
  const state = createGame(2025);
  const employee = state.employees.find(({ role }) => role === 'SE')!;
  state.pendingEvent = { kind: 'attrition', quarter: 1, subject: employee.id };
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw),
    { key: saveKey, raw: serializeSave(makeSave(state, 1)) });
  await page.goto('/');
  const staffing = page.getByRole('region', { name: 'Staffing plan · Q1' });
  const headcount = staffing.getByText('Starting headcount', { exact: true }).locator('..').locator('dd');
  const payroll = staffing.getByText('Quarterly base payroll', { exact: true }).locator('..').locator('dd');
  const reports = page.getByRole('row', { name: 'CRO direct reports' }).getByRole('cell').last();
  const plan = { gameId: state.gameId, targetQuarter: 1 };
  const neutral = forecast(state, plan)!;
  const departure = forecast(state, { ...plan, eventChoice: { eventId: '1:attrition', optionId: 'decline' } })!;
  await expect(headcount).toHaveText('5');
  await expect(payroll).toHaveText(dollars(neutral.basePayroll));
  await expect(reports).toHaveText('5 / 5');
  await page.getByRole('radio', { name: 'Accept departure' }).check();
  await expect(headcount).toHaveText('4');
  await expect(payroll).toHaveText(dollars(departure.basePayroll));
  await expect(reports).toHaveText('4 / 5');
});

test('pauses reporting to a departing manager, restores it on retention, and lets the rep be reassigned', async ({ page }) => {
  const state = createGame(2025);
  const leader = state.employees.find(({ role }) => role === 'SE')!;
  leader.role = 'FrontlineManager';
  const otherLeader = state.employees.find(({ role }) => role === 'CSM')!;
  otherLeader.role = 'FrontlineManager';
  state.pendingEvent = { kind: 'attrition', quarter: 1, subject: leader.id };
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw),
    { key: saveKey, raw: serializeSave(makeSave(state, 1)) });
  await page.goto('/');
  const rep = state.employees[0].name;
  const edit = page.getByRole('button', { name: `Edit reporting for ${rep}` });
  const reportsTo = page.getByLabel(`Reports to · ${rep}`);
  const managerOption = reportsTo.locator(`option[value="${leader.id}"]`);
  await edit.click();
  await expect(managerOption).toHaveCount(1);
  await reportsTo.selectOption(String(leader.id));
  await page.getByRole('button', { name: 'Queue reporting change' }).click();
  const queuedEdit = page.getByRole('button', { name: `Remove change reporting for ${rep}` });
  await expect(queuedEdit).toBeVisible();
  const depart = page.getByRole('radio', { name: 'Accept departure' });
  const retain = page.getByRole('radio', { name: /Pay retention bonus/ });
  await depart.check();
  await expect(managerOption).toHaveCount(0);
  await expect(reportsTo).toHaveValue('player');
  await expect(queuedEdit).toHaveCount(0);
  const advance = page.getByRole('button', { name: 'Advance quarter' });
  await expect(advance).toBeEnabled();
  await retain.check();
  await expect(managerOption).toHaveCount(1);
  await expect(reportsTo).toHaveValue(String(leader.id));
  await expect(queuedEdit).toBeVisible();
  await depart.check();
  await expect(reportsTo).toHaveValue('player');
  await expect(queuedEdit).toHaveCount(0);
  await reportsTo.selectOption(String(otherLeader.id));
  await page.getByRole('button', { name: 'Queue reporting change' }).click();
  await expect(queuedEdit).toBeVisible();
  await retain.check();
  await expect(reportsTo).toHaveValue(String(otherLeader.id));
  await depart.check();
  await expect(advance).toBeEnabled();
  await advance.click();
  await expect(page.getByText(`Voluntary departures: ${leader.name}.`, { exact: false })).toBeVisible();
});
test('canceling hires removes both visible and paused reporting dependencies', async ({ page }) => {
  const state = createGame(2025);
  const leader = state.employees.find(({ role }) => role === 'SE')!;
  leader.role = 'FrontlineManager';
  const newRep = state.candidates.find(({ role }) => role === 'AE')!;
  const newManager = state.candidates.find(({ role }) => role === 'FrontlineManager')!;
  const rep = state.employees[0];
  state.pendingEvent = { kind: 'attrition', quarter: 1, subject: leader.id };
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw),
    { key: saveKey, raw: serializeSave(makeSave(state, 1)) });
  await page.goto('/');
  for (const candidate of [newRep, newManager]) {
    await page.getByLabel('Inspect candidate').selectOption(String(candidate.id));
    await page.getByRole('button', { name: 'Queue hire' }).click();
  }
  for (const [employee, manager] of [[newRep, leader], [rep, newManager]]) {
    await page.getByRole('button', { name: `Edit reporting for ${employee.name}` }).click();
    await page.getByLabel(`Reports to · ${employee.name}`).selectOption(String(manager.id));
    await page.getByRole('button', { name: 'Queue reporting change' }).click();
  }
  const editFor = (name: string) => page.getByRole('button', { name: `Remove change reporting for ${name}` });
  await expect(editFor(newRep.name)).toBeVisible();
  await expect(editFor(rep.name)).toBeVisible();
  await page.getByRole('radio', { name: 'Accept departure' }).check();
  for (const candidate of [newRep, newManager]) {
    await page.getByRole('button', { name: `Remove hire for ${candidate.name}` }).click();
    await expect(page.getByRole('button', { name: `Edit reporting for ${candidate.name}` })).toHaveCount(0);
  }
  await page.getByRole('radio', { name: /Pay retention bonus/ }).check();
  await expect(editFor(newRep.name)).toHaveCount(0);
  await expect(editFor(rep.name)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Advance quarter' })).toBeEnabled();
});

test('dismissing either employee clears paused reporting without restoring stale edits', async ({ page }) => {
  const state = createGame(2025);
  const leader = state.employees.find(({ role }) => role === 'SE')!;
  leader.role = 'FrontlineManager';
  const reps = state.employees.filter(({ role }) => role === 'AE').slice(0, 2);
  state.pendingEvent = { kind: 'attrition', quarter: 1, subject: leader.id };
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw),
    { key: saveKey, raw: serializeSave(makeSave(state, 1)) });
  await page.goto('/');
  const editFor = (name: string) => page.getByRole('button', { name: `Remove change reporting for ${name}` });
  for (const rep of reps) {
    await page.getByRole('button', { name: `Edit reporting for ${rep.name}` }).click();
    await page.getByLabel(`Reports to · ${rep.name}`).selectOption(String(leader.id));
    await page.getByRole('button', { name: 'Queue reporting change' }).click();
    await expect(editFor(rep.name)).toBeVisible();
  }
  const depart = page.getByRole('radio', { name: 'Accept departure' });
  const retain = page.getByRole('radio', { name: /Pay retention bonus/ });
  const dismiss = async (employee: typeof leader) => {
    await page.getByLabel('Inspect employee').selectOption(String(employee.id));
    await page.getByLabel('Personnel action').selectOption('fire');
    await page.getByRole('button', { name: 'Queue dismissal' }).click();
  };
  await depart.check();
  await dismiss(reps[0]);
  await retain.check();
  await expect(editFor(reps[0].name)).toHaveCount(0);
  await expect(editFor(reps[1].name)).toBeVisible();
  await depart.check();
  await dismiss(leader);
  await expect(retain).toBeDisabled();
  await page.getByRole('button', { name: `Remove fire for ${leader.name}` }).click();
  await retain.check();
  await expect(editFor(reps[1].name)).toHaveCount(0);
});

test('canceling a promotion clears a paused edit that depends on the promoted role', async ({ page }) => {
  const state = createGame(2025);
  const leader = state.employees.find(({ role }) => role === 'SE')!;
  leader.role = 'RegionalVP';
  const rep = state.employees[0];
  state.pendingEvent = { kind: 'attrition', quarter: 1, subject: leader.id };
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw),
    { key: saveKey, raw: serializeSave(makeSave(state, 1)) });
  await page.goto('/');
  await page.getByLabel('Inspect employee').selectOption(String(rep.id));
  await page.getByLabel('Personnel action').selectOption('promote');
  await page.getByRole('button', { name: 'Queue promotion' }).click();
  await page.getByRole('button', { name: `Edit reporting for ${rep.name}` }).click();
  await page.getByLabel(`Reports to · ${rep.name}`).selectOption(String(leader.id));
  await page.getByRole('button', { name: 'Queue reporting change' }).click();
  const edit = page.getByRole('button', { name: `Remove change reporting for ${rep.name}` });
  await expect(edit).toBeVisible();
  await page.getByRole('radio', { name: 'Accept departure' }).check();
  await page.getByRole('button', { name: `Remove promote for ${rep.name}` }).click();
  await page.getByRole('radio', { name: /Pay retention bonus/ }).check();
  await expect(edit).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Advance quarter' })).toBeEnabled();
});

test('compares direct and delegated spans with the keyboard and commits the reporting tree', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByLabel('Company name').fill('Canopy AI');
  await page.getByRole('button', { name: 'Start run' }).click();
  const market = page.getByRole('region', { name: 'Recruiting marketplace' });
  const candidate = market.getByLabel('Inspect candidate');
  const manager = await candidate.locator('option').filter({ hasText: /^Frontline manager/ }).getAttribute('value');
  expect(manager).not.toBeNull();
  await candidate.selectOption(manager!);
  const managerName = (await candidate.locator('option:checked').innerText()).split(' · ')[1];
  await market.getByRole('button', { name: 'Queue hire' }).click();

  const org = page.getByRole('region', { name: 'Organization and leadership', exact: true });
  const tree = org.getByRole('region', { name: 'Planned reporting tree' });
  const forecast = org.getByRole('region', { name: 'Q1 leadership forecast' });
  const span = forecast.getByRole('row', { name: 'CRO direct reports' }).getByRole('cell');
  const odds = forecast.getByRole('row', { name: 'Eligible deal win odds' }).getByRole('cell');
  await expect(org.getByText(/6 \/ 5 direct reports.*Over capacity/)).toBeVisible();
  await tree.screenshot({ path: testInfo.outputPath('01-m5-overloaded-cro.png') });

  await org.getByRole('button', { name: 'Edit reporting for Morgan Emberly' }).press('Enter');
  const reportsTo = org.getByLabel('Reports to · Morgan Emberly');
  await page.keyboard.press('Tab');
  await expect(reportsTo).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(reportsTo).toHaveValue(manager!);
  await org.getByRole('button', { name: 'Queue reporting change' }).press('Enter');
  await expect(span).toHaveText(['6 / 5', '5 / 5']);
  const coaching = forecast.getByRole('row', { name: 'Average effective AE coaching' }).getByRole('cell');
  await expect(coaching).toHaveText(['54.2%', /\d+\.\d%/]);
  await expect(coaching.nth(1)).not.toHaveText(await coaching.nth(0).innerText());
  await expect(forecast.getByText(/A new leader is still ramping/)).toBeVisible();
  await expect(odds.nth(1)).not.toHaveText(await odds.nth(0).innerText());
  const team = tree.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Edit reporting for ${managerName}` }) });
  await expect(team.getByText('Morgan Emberly', { exact: true })).toBeVisible();
  await org.screenshot({ path: testInfo.outputPath('02-m5-delegation-and-forecast.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await forecast.screenshot({ path: testInfo.outputPath('03-m5-mobile-forecast.png') });
  await advanceQuarter(page);
  await expect(page.getByRole('heading', { name: 'Quarter 1 results' })).toBeVisible();
  await page.reload();
  await expect(team.getByText('Morgan Emberly', { exact: true })).toBeVisible();
  const qbr = page.getByRole('region', { name: 'Quarterly business review' });
  await expect(qbr.getByText(/Leadership: 5 \/ 5 CRO direct reports/)).toBeVisible();
  await qbr.getByText(/Leadership: 5 \/ 5 CRO direct reports/).screenshot({ path: testInfo.outputPath('04-m5-mobile-leadership-review.png') });
});
