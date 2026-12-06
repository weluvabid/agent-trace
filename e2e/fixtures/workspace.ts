import { expect, test as base, type Page } from '@playwright/test';

export const test = base.extend<{ cleanWorkspace: void }>({
  cleanWorkspace: [
    async ({ page }, use) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Executions' })).toBeVisible();

      // The workspace creates a deterministic starter execution on first load.
      // Let it finish before a test starts another task so the single-active-task
      // controls cannot target the bootstrap execution by accident.
      await expect
        .poll(
          async () => {
            const tableText = await page.getByRole('table').innerText();

            return /\b(Completed|Failed)\b/.test(tableText);
          },
          { timeout: 20_000 },
        )
        .toBe(true);

      await use();
    },
    { auto: true },
  ],
});

export async function openLocalTask(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open create menu' }).click();
  await page.getByRole('menuitem', { name: /New Local Agent Task/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

export async function startLocalTask(page: Page, scenario?: string): Promise<void> {
  await openLocalTask(page);

  if (scenario) {
    await page.getByRole('combobox', { name: 'Scenario' }).click();
    await page.getByRole('option', { name: scenario }).click();
  }

  await page.getByRole('button', { name: 'Run local task' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

export async function firstExecutionLink(page: Page) {
  const link = page.locator('a[href^="/executions/"]').first();

  await expect(link).toBeVisible({ timeout: 20_000 });

  return link;
}
