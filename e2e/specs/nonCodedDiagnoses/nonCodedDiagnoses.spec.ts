import { type Page } from '@playwright/test';
import { APPS, AppDashboardPage, pickEncounterDiagnosis } from '@pih/pihemr-e2e';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID, IJANS_LOCATION_UUID, SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { FORM_ACTIONS, openVisitAction, startVisit } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Ports of NonCodedDiagnosesTest (4 tests, 3 of them @Ignore'd in Selenium): a physician writes a note with a non-coded diagnosis, then the system administrator
// finds it in Reports > Non-Coded Diagnoses and replaces it with a coded one. The report is global on a shared server: every run writes a diagnosis text of its own
// (letters only, random) and looks for that text only.
const uniqueText = () => 'AutoNonCoded' + Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

// The physician's note, with the coded diagnosis and the non-coded text, from the visit page.
const consultWithNonCoded = async (page: Page, text: string) => {
  await openVisitAction(page, FORM_ACTIONS.consultNote);
  await pickEncounterDiagnosis(page, 'mal');
  await page.locator('#non-coded-diagnosis-toggle > input[type=checkbox]').check();
  await page.locator('#non-coded-diagnosis > textarea').fill(text);
  await page.locator('#disposition select').first().selectOption({ label: 'ED Observation' });
  await page.locator('#buttons .submitButton').click();
  await expect(page).toHaveURL(/\/pihcore\/visit\/visit\.page\?/);
};

const edNoteWithNonCoded = async (page: Page, text: string) => {
  await openVisitAction(page, 'pih.form.edConsult');
  if ((await page.locator('#where select').inputValue()) === '') {
    await page.locator('#where select').selectOption({ label: 'Ijans' });
  }
  await pickEncounterDiagnosis(page, 'mal');
  await page.locator('p.check-inline input[type=checkbox]').first().check();
  await page.locator('#nonCodedDiagnosis textarea').fill(text);
  await page.locator('#disposition select').first().selectOption({ label: 'ED Observation' });
  await page.locator('#no-goes-here input[type=radio]').check();
  await page.locator('#buttons .submitButton').click();
  await expect(page).toHaveURL(/\/pihcore\/visit\/visit\.page\?/);
};

// The administrator's report page filtered to the text; resolves to the rows that match it.
const openReport = async (page: Page, text: string) => {
  const dashboard = new AppDashboardPage(page);
  await dashboard.goto();
  await dashboard.open(APPS.reports);
  await page.locator('#mirebalaisreports-noncodeddiagnoses-link').click();
  await page.locator('#nonCodedField-display').fill(text);
  await page.locator('#nonCodedField-display').press('Enter');
  return page.locator('.non-coded-diagnoses-td', { hasText: text });
};

const replaceWithCodedDiagnosis = async (page: Page, row: ReturnType<Page['locator']>) => {
  await row.locator('xpath=..').locator('.codeDiagnosis').click();
  await pickEncounterDiagnosisInDialog(page);
  await page.locator('#code-diagnosis-dialog .confirm').click();
  await expect(page.locator('#code-diagnosis-dialog')).toBeHidden();
};
const pickEncounterDiagnosisInDialog = async (page: Page) => {
  await page.locator('#code-diagnosis-dialog #diagnosis-search, #diagnosis-search:visible').first().fill('asth');
  await page.locator('ul.ui-autocomplete:visible li').first().click();
};

test.describe('non-coded diagnoses report', () => {
  test('lists the non-coded diagnosis of a consult note @smoke', async ({ loginAs, newScenarioPatient }) => {
    const physician = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const admin = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();
    const text = uniqueText();
    await startVisit(physician.page, patient.uuid);
    await consultWithNonCoded(physician.page, text);

    await expect(await openReport(admin.page, text)).toHaveCount(1);
  });

  test('lists the non-coded diagnosis of an ED note', async ({ loginAs, newScenarioPatient }) => {
    const physician = await loginAs('physician', IJANS_LOCATION_UUID);
    const admin = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();
    const text = uniqueText();
    await startVisit(physician.page, patient.uuid);
    await edNoteWithNonCoded(physician.page, text);

    await expect(await openReport(admin.page, text)).toHaveCount(1);
  });

  // "TODO unignore this once we get this functionality working again" in the Selenium suite
  test('replacing the diagnosis of a consult note with a coded one removes it from the report', async ({ loginAs, newScenarioPatient }) => {
    const physician = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const admin = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();
    const text = uniqueText();
    await startVisit(physician.page, patient.uuid);
    await consultWithNonCoded(physician.page, text);

    const rows = await openReport(admin.page, text);
    await expect(rows).toHaveCount(1);
    await replaceWithCodedDiagnosis(admin.page, rows);
    await expect(rows).toHaveCount(0);
  });

  test('replacing the diagnosis of an ED note with a coded one removes it from the report', async ({ loginAs, newScenarioPatient }) => {
    const physician = await loginAs('physician', IJANS_LOCATION_UUID);
    const admin = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();
    const text = uniqueText();
    await startVisit(physician.page, patient.uuid);
    await edNoteWithNonCoded(physician.page, text);

    const rows = await openReport(admin.page, text);
    await expect(rows).toHaveCount(1);
    await replaceWithCodedDiagnosis(admin.page, rows);
    await expect(rows).toHaveCount(0);
  });
});
