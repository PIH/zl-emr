import { type APIRequestContext, type Page } from '@playwright/test';
import { APPS, AppDashboardPage, pickEncounterDiagnosis, visitPagePath } from '@pih/pihemr-e2e';
import { SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { ON_VISIT_PAGE, addAdmissionNote, addConsultNote, encounterSummaries, fillAdmissionNote, startVisit } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Ports of AdmissionDischargeTransferTest, AdmissionDischargeTransferRetroTest and InPatientTest: the physician at "Sal Gason" admits, transfers and discharges a
// patient from the visit page, admits from the Awaiting Admission app, and finds the patient in the Inpatients app. The form specs (admissionNote, edNote,
// outpatientConsult) do not save these dispositions, so the effects asserted here are the ones they leave out: the encounters, the location, the lists.
// The Awaiting Admission and Inpatients lists are global on a shared server: every assertion is about the row of this run's patient (found by its identifier).

const encounterTypes = async (api: APIRequestContext, patientUuid: string) => (await encounterSummaries(api, patientUuid)).map((e) => e.type);

const openApp = async (page: Page, appId: string) => {
  const dashboard = new AppDashboardPage(page);
  await dashboard.goto();
  await dashboard.open(appId);
};

const awaitingAdmissionRow = (page: Page, identifier: string) => page.locator('#awaiting-admission tr', { hasText: identifier });

test.describe('admission, transfer and discharge', () => {
  test('enters and edits an admission note @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addAdmissionNote(page, { location: 'Sal Gason', diagnosis: 'mal' });
    expect(await encounterTypes(api, patient.uuid)).toEqual(['Admission']);

    // Edit: replace the diagnosis; still one admission encounter
    await page.locator('a.edit-encounter:visible').first().click();
    await page.locator('#display-encounter-diagnoses-container .delete-item').click();
    await pickEncounterDiagnosis(page, 'asth');
    await page.locator('#buttons .submitButton').click();
    await expect(page).toHaveURL(ON_VISIT_PAGE);
    expect(await encounterTypes(api, patient.uuid)).toEqual(['Admission']);
  });

  test('a consult note that transfers the patient inside the hospital creates a transfer encounter', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addAdmissionNote(page);
    await addConsultNote(page, { disposition: 'Transfer within hospital', transferTo: 'Ijans', diagnosis: 'rub' });
    const types = await encounterTypes(api, patient.uuid);
    expect(types.filter((t) => t === 'Transfer')).toHaveLength(1);
    expect(types.filter((t) => t === 'Admission')).toHaveLength(1);
  });

  test('a consult note that discharges the patient creates an exit-from-care encounter', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addAdmissionNote(page);
    await addConsultNote(page, { disposition: 'Discharge', diagnosis: 'anem' });
    const types = await encounterTypes(api, patient.uuid);
    expect(types.filter((t) => t !== 'Admission' && t !== 'Consultation')).toEqual(['Exit from Inpatient Care']);
  });

  test('admits a patient from the Awaiting Admission app @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Admission', ward: 'Sal Gason' });

    await openApp(page, APPS.awaitingAdmission);
    const row = awaitingAdmissionRow(page, patient.identifier);
    await expect(row).toBeVisible();
    await row.locator('.fa-hospital-symbol').click();
    await fillAdmissionNote(page, { savesTo: /\/pihcore\/adt\/awaitingAdmission\.page/ });

    await openApp(page, APPS.awaitingAdmission);
    await expect(page.locator('#awaiting-admission')).toBeVisible();
    await expect(awaitingAdmissionRow(page, patient.identifier)).toHaveCount(0);
    expect(await encounterTypes(api, patient.uuid)).toContain('Admission');
  });

  test('cancels an admission from the Awaiting Admission app', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Admission', ward: 'Sal Gason' });

    await openApp(page, APPS.awaitingAdmission);
    const row = awaitingAdmissionRow(page, patient.identifier);
    await expect(row).toBeVisible();
    await row.locator('.fa-user-minus').click();
    await page.locator('#cancel-reason select').selectOption({ index: 1 });
    // When the latest disposition is not the admission the form asks "are you sure" first; here it is the admission, so it saves and returns to the list.
    // The Selenium test waited for that dialog. A handler confirms it if it ever shows.
    await page.addLocatorHandler(page.locator('#confirm-cancel-admission-button'), async (confirm) => {
      await confirm.click();
    });
    await page.locator('.submitButton:visible').click();
    await expect(page).toHaveURL(/\/pihcore\/adt\/awaitingAdmission\.page/);

    await expect(awaitingAdmissionRow(page, patient.identifier)).toHaveCount(0);
    expect(await encounterTypes(api, patient.uuid)).not.toContain('Admission');
  });

  test('the provider and location of an admission note can be chosen and edited', async ({ api, loginAs, newScenarioPatient }) => {
    // AdmissionDischargeTransferRetroTest: the form's provider and location selects (the "who" and "where" of a retrospective entry)
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addAdmissionNote(page, { location: 'Sal Gason' });
    const [before] = await encounterSummaries(api, patient.uuid);
    expect(before.location).toBe('Sal Gason');

    await page.locator('a.edit-encounter:visible').first().click();
    await page.locator('#where select').selectOption({ index: 3 }); // another location than the first choice (the Selenium test took the 3rd entry too)
    await page.locator('#buttons .submitButton').click();
    await expect(page).toHaveURL(ON_VISIT_PAGE);
    const [after] = await encounterSummaries(api, patient.uuid);
    expect(after.uuid).toBe(before.uuid);
    expect(after.location).not.toBe(before.location);
  });
});

test.describe('inpatient list', () => {
  test('shows the first ward and the current ward of an admitted patient, and filters by ward @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Admission', ward: 'Sal Gason' });
    await addAdmissionNote(page);

    const inpatientRow = async () => {
      await openApp(page, APPS.inpatients);
      return page.locator('#active-visits tr', { hasText: patient.identifier });
    };
    let row = await inpatientRow();
    await expect(row).toBeVisible();
    // columns: id, name, ?, first admitted, current ward (the cell's first line is the ward)
    const wards = async () => (await row.locator('td').allInnerTexts()).slice(-2).map((t) => t.split('\n')[0].trim());
    expect(await wards()).toEqual(['Sal Gason', 'Sal Gason']);

    // transfer inside the hospital to Ijans: the current ward changes, the first one does not
    const visits = (await (await api.get(`visit?patient=${patient.uuid}&includeInactive=false&v=custom:(uuid)`)).json()).results as { uuid: string }[];
    await page.goto(visitPagePath(visits[0].uuid));
    await addConsultNote(page, { disposition: 'Transfer within hospital', transferTo: 'Ijans' });
    row = await inpatientRow();
    await expect(row).toBeVisible();
    expect(await wards()).toEqual(['Sal Gason', 'Ijans']);

    // filter by the ward: this patient is listed under Ijans and not under Sal Gason
    await page.locator('#inpatients-filterByLocation-field').selectOption({ label: 'Ijans' });
    await expect(page.locator('#active-visits tr', { hasText: patient.identifier })).toBeVisible();
    await page.locator('#inpatients-filterByLocation-field').selectOption({ label: 'Sal Gason' });
    await expect(page.locator('#active-visits tr', { hasText: patient.identifier })).toHaveCount(0);
  });
});
