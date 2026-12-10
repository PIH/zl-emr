import { type Page } from '@playwright/test';
import { APPS, AppDashboardPage } from '@pih/pihemr-e2e';
import { expect } from '../core/test';

// The physician's path through the Capture Vitals app: the app's search (pih.app.vitalsSearch), Enter on the identifier, the outpatient vitals page.
export const openVitalsForm = async (page: Page, identifier: string) => {
  const dashboard = new AppDashboardPage(page);
  await dashboard.goto();
  await dashboard.open(APPS.captureVitals);
  await page.locator('#patient-search').fill(identifier);
  await page.locator('#patient-search').press('Enter');
  await page.getByRole('button', { name: 'Yes, Record Vitals' }).click(); // "Is this the right patient?"
  await expect(page.locator('#height_cm')).toBeVisible();
};

// Tab (rather than Enter) out of each field: it fires the field's change handlers without submitting the form.
const setObs = async (page: Page, id: string, value: string) => {
  const field = page.locator(`#${id}`).locator('input, textarea').first();
  await field.fill(value);
  await field.press('Tab');
};

export const fillVitals = async (page: Page, opts: { infant?: boolean } = {}) => {
  await setObs(page, 'height_cm', '15');
  await setObs(page, 'weight_kg', '50');
  await setObs(page, 'temperature_c', '36');
  await setObs(page, 'heart_rate', '50');
  await setObs(page, 'respiratory_rate', '50');
  await setObs(page, 'bp_systolic', '120');
  await setObs(page, 'bp_diastolic', '80');
  await setObs(page, 'o2_sat', '50');
  if (opts.infant) {
    await setObs(page, 'muac_mm', '100');
    await setObs(page, 'head_cm', '100');
  }
  await setObs(page, 'chief_complaint', 'headache');
};

export const submitVitals = async (page: Page) => {
  await page.locator('#buttons input.submitButton, #buttons .submitButton').first().click();
};
