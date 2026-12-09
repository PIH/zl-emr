import { CHECKIN_ENCOUNTER_TYPE_UUID, CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { getEncounterObs, getPatientEncounters } from '../../commands';
import { VisitPage } from '../../pages';
import { answerCheckIn, goToQuestion, openCheckInForm, visitTypeBoxes } from '../../pages/checkin';
import { expect, test } from '../../core/test';

// Ports of CheckInTest (createCheckInAndRemoveIt) and MultipleSubmitTest: the archivist's path through the Check-In app (home page, patient search, the
// "Check-in" action, the form, confirm), which the form specs of checkin.spec.ts skip by opening the form by URL. The archivist is a throwaway user logged in at
// "CDI Klinik Ekstèn Jeneral", the location of the Selenium login, which offers the app.
test.describe('check-in app', () => {
  test('checks a patient in, changes the answers before confirming, then deletes the encounter @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('archivistClerk', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient({ givenName: 'AutoCheckIn' });
    await openCheckInForm(page, patient.identifier);

    // Fill the form, go back from the confirmation screen ("No"), change the visit type and confirm: one encounter, with the second answer only.
    await answerCheckIn(page, 2);
    await page.locator('#save-form').click();
    await page.locator('#confirmationQuestion .cancel, #confirmationQuestion input.cancel').first().click();
    await goToQuestion(page, 1);
    await visitTypeBoxes(page).nth(2).uncheck();
    await visitTypeBoxes(page).nth(1).check();
    await page.locator('#save-form').click();
    await page.locator('button.submitButton:visible').click();

    // Back at the patient search of the app
    await expect(page.locator('#patient-search')).toBeVisible();
    const encounters = await getPatientEncounters(api, patient.uuid);
    expect(encounters.map((e) => e.encounterType.uuid)).toEqual([CHECKIN_ENCOUNTER_TYPE_UUID]);
    const obs = (await getEncounterObs(api, encounters[0].uuid)).map((o) => o.display);
    expect(obs).toEqual(expect.arrayContaining([expect.stringContaining('Pediatric'), 'Amount patient paid: 100']));
    expect(obs.filter((o) => o.startsWith('Type of outpatient visit'))).toHaveLength(1);

    // The visit page: an active visit with one Check-In encounter; deleting it leaves the visit active and no encounter.
    const visitUuid = await activeVisitUuid(api, patient.uuid);
    await VisitPage.open(page, visitUuid);
    await expect(page.locator('encounter')).toHaveCount(1);
    await page.locator('a.delete-encounter:visible').first().click();
    await page.locator('.delete-encounter-button:visible').click();
    await expect.poll(async () => (await getPatientEncounters(api, patient.uuid)).length).toBe(0);
    await activeVisitUuid(api, patient.uuid);
  });

  test('clicking Confirm many times creates one check-in encounter @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('archivistClerk', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient({ givenName: 'AutoMulti' });
    await openCheckInForm(page, patient.identifier);
    await answerCheckIn(page, 2);
    await page.locator('#save-form').click();

    // Rapid repeated submits (48, as the Selenium test): the page leaves for the app's search once the first goes through, and the later clicks hit a
    // stale button, so each click is `noWaitAfter` and a failure is expected.
    const confirm = page.locator('button.submitButton:visible, #confirmationQuestion .confirm').first();
    await confirm.waitFor();
    for (let i = 0; i < 48; i++) {
      await confirm.click({ timeout: 500, noWaitAfter: true }).catch(() => undefined);
    }
    await expect(page.locator('#patient-search')).toBeVisible();

    await expect.poll(async () => (await getPatientEncounters(api, patient.uuid)).length).toBeGreaterThan(0);
    await page.waitForTimeout(2000); // a duplicate, if any, is still being written
    const encounters = await getPatientEncounters(api, patient.uuid);
    expect(encounters.filter((e) => e.encounterType.uuid === CHECKIN_ENCOUNTER_TYPE_UUID)).toHaveLength(1);
  });
});

const activeVisitUuid = async (api: Parameters<typeof getPatientEncounters>[0], patientUuid: string): Promise<string> => {
  const res = await api.get(`visit?patient=${patientUuid}&includeInactive=false&v=custom:(uuid)`);
  const visits = (await res.json()).results as { uuid: string }[];
  expect(visits, 'the patient has one active visit').toHaveLength(1);
  return visits[0].uuid;
};
