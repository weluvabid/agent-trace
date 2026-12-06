import { expect } from '@playwright/test';
import { firstExecutionLink, startLocalTask, test } from '../fixtures/workspace';

test('local task creates one execution record', async ({ page }) => {
  const executionRows = page
    .getByRole('table')
    .getByRole('row')
    .filter({
      has: page.locator('a[href^="/executions/"]'),
    });
  const initialRecordCount = await executionRows.count();

  await startLocalTask(page);
  await expect(executionRows).toHaveCount(initialRecordCount + 1, { timeout: 20_000 });
  await expect(page.getByText('Local', { exact: true }).first()).toBeVisible();
});

test('execution can be opened in the inspector', async ({ page }) => {
  await startLocalTask(page);
  const link = await firstExecutionLink(page);

  await link.click();
  await expect(page).toHaveURL(/\/executions\//);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(
    page.getByText("Execution data is loaded from this browser's IndexedDB workspace."),
  ).toBeVisible();
});

test('execution remains available after reloading the inspector', async ({ page }) => {
  await startLocalTask(page);
  const link = await firstExecutionLink(page);
  const href = await link.getAttribute('href');

  expect(href).toBeTruthy();
  await page.goto(href ?? '/');
  await page.reload();
  await expect(page.getByRole('heading', { name: /.+/ }).first()).toBeVisible();
  await expect(
    page.getByText("Execution data is loaded from this browser's IndexedDB workspace."),
  ).toBeVisible();
});

test('approval scenario enters the approval lifecycle', async ({ page }) => {
  await startLocalTask(page, 'Refund approval workflow');
  await expect(page.getByText('Waiting for human approval', { exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });
});

test('approval-pending local execution can be cancelled', async ({ page }) => {
  await startLocalTask(page, 'Refund approval workflow');
  await expect(page.getByText('Waiting for human approval', { exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });
  await page
    .getByRole('button', { name: /Cancel/ })
    .first()
    .click();
  await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible({
    timeout: 10_000,
  });
});

test('execution explorer search accepts an execution identifier', async ({ page }) => {
  await startLocalTask(page);
  const link = await firstExecutionLink(page);
  const id = await link.getAttribute('title');

  if (id === null) {
    throw new Error('Execution link is missing its execution identifier.');
  }

  await page.getByRole('textbox', { name: 'Search executions' }).fill(id);
  await expect(link).toBeVisible();
  await expect(page.locator('a[href^="/executions/"]')).toHaveCount(1);
  await expect(page.getByText(/Showing\s+1–1\s+of\s+1/)).toBeVisible();
});

test('execution inspector breadcrumb returns to the explorer', async ({ page }) => {
  await startLocalTask(page);
  const link = await firstExecutionLink(page);

  await link.click();
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Executions' })
    .click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Execution explorer' })).toBeVisible();
});
