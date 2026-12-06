import { expect } from '@playwright/test';
import { test } from '../fixtures/workspace';

test('workspace opens on the execution explorer', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Executions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Execution explorer' })).toBeVisible();
});

test('agent registry route loads', async ({ page }) => {
  await page.getByRole('link', { name: 'Agents' }).click();
  await expect(page).toHaveURL(/\/agents$/);
  await expect(page.getByRole('heading', { name: 'Agent registry' })).toBeVisible();
});

test('evaluation workbench route loads', async ({ page }) => {
  await page.getByRole('link', { name: 'Evaluations' }).click();
  await expect(page).toHaveURL(/\/evaluations$/);
  await expect(page.getByRole('heading', { name: 'Evaluation workbench' })).toBeVisible();
});

test('comparison route loads', async ({ page }) => {
  await page.getByRole('link', { name: 'Comparisons' }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await expect(page.getByRole('heading', { name: 'Version comparison' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open execution explorer' })).toBeVisible();
});

test('settings route loads and displays workspace settings', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});

test('how-it-works route loads', async ({ page }) => {
  await page.getByRole('link', { name: 'How this works' }).click();
  await expect(page).toHaveURL(/\/how-it-works$/);
  await expect(page.getByRole('heading', { name: 'How this works' })).toBeVisible();
});

test('create menu exposes local and Groq task actions', async ({ page }) => {
  await page.getByRole('button', { name: 'Open create menu' }).click();
  await expect(page.getByRole('menuitem', { name: /New Local Agent Task/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /New Groq Agent Task/ })).toBeVisible();
});

test('local task dialog exposes scenario and deterministic settings', async ({ page }) => {
  await page.getByRole('button', { name: 'Open create menu' }).click();
  await page.getByRole('menuitem', { name: /New Local Agent Task/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Scenario' })).toBeVisible();
  await expect(page.getByLabel('Reproducibility seed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run local task' })).toBeVisible();
});
