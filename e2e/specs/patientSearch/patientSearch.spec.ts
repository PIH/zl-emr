import { type Page } from '@playwright/test';
import { AppDashboardPage } from '@pih/pihemr-e2e';
import { expect, test } from '../../core/test';

// Port of PatientSearchTest: the home page's patient search finds a patient by identifier and by name, and opens the clinician dashboard.
// The patients are synthetic with a family name that is unique to the run, so the search results hold only them.
const search = async (page: Page, text: string) => {
  await new AppDashboardPage(page).goto();
  const field = page.locator('#patient-search');
  await field.fill(text);
  await field.press('Enter');
};

// The clinician dashboard: its info, action and header sections, and the patient's identifier in the header.
const expectDashboardOf = async (page: Page, identifier: string) => {
  await expect(page.locator('.patient-header')).toContainText(identifier);
  await expect(page.locator('.info-section').first()).toBeVisible();
  await expect(page.locator('.action-section').first()).toBeVisible();
};

test.describe('patient search', () => {
  test('finds a patient by identifier and opens the dashboard @smoke', async ({ page, newScenarioPatient }) => {
    const patient = await newScenarioPatient();
    await search(page, patient.identifier);
    await expectDashboardOf(page, patient.identifier);
  });

  test('finds a patient by name, lists the identifier and opens the dashboard @smoke', async ({ page, newScenarioPatient }) => {
    const patient = await newScenarioPatient();
    await search(page, `${patient.givenName} ${patient.familyName}`);
    const results = page.locator('#patient-search-results-table');
    await expect(results).toContainText(patient.identifier);
    await results.getByText(patient.identifier).first().click();
    await expectDashboardOf(page, patient.identifier);
  });
});
