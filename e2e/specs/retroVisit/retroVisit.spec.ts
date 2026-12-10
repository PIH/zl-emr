import { SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { addConsultNote, addPastVisit, encounterSummaries, startVisit } from '../../pages/visit';
import { getEncounterObs } from '../../commands';
import { expect, test } from '../../core/test';

// Ports of RetroVisitTest and RetroConsultNoteTest: a past visit added from the dashboard, and consult notes written in an active visit and in a past one.
// (The consult form is the same outpatientConsult.xml in both. The Selenium retro form also picked a provider and a location; here the physician's own are preselected.)
const visitsOf = async (api: any, patientUuid: string) =>
  (await (await api.get(`visit?patient=${patientUuid}&includeInactive=true&v=custom:(uuid,startDatetime,stopDatetime)`)).json()).results as {
    uuid: string;
    startDatetime: string;
    stopDatetime: string | null;
  }[];

test.describe('retrospective visits and notes', () => {
  test('adds a past visit @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await addPastVisit(page, patient.uuid);
    const visits = await visitsOf(api, patient.uuid);
    expect(visits).toHaveLength(1);
    expect(visits[0].stopDatetime).not.toBeNull();
  });

  test('adds a consult note with an admission to an active visit', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Admission', ward: 'Sal Gason', diagnosis: 'mal' });
    expect((await encounterSummaries(api, patient.uuid)).map((e) => e.type)).toEqual(['Consultation']);
  });

  test('adds a consult note with a discharge to a past visit', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await addPastVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Discharge', diagnosis: 'mal' });
    expect((await encounterSummaries(api, patient.uuid)).map((e) => e.type)).toEqual(['Consultation']);
  });

  test('edits the diagnosis of a consult note in a past visit', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await addPastVisit(page, patient.uuid);
    await addConsultNote(page, { disposition: 'Discharge', diagnosis: 'mal' });
    await page.locator('a.edit-encounter:visible').first().click();
    await page.locator('#display-encounter-diagnoses-container .delete-item').click();
    await page.locator('#diagnosis-search').fill('asth');
    await page.locator('ul.ui-autocomplete:visible li').first().click();
    await page.locator('#buttons .submitButton').click();
    await expect(page).toHaveURL(/\/pihcore\/visit\/visit\.page\?/);

    const encounters = await encounterSummaries(api, patient.uuid);
    expect(encounters).toHaveLength(1);
    const diagnoses = (await getEncounterObs(api, encounters[0].uuid)).map((o) => o.display).filter((d) => d.startsWith('Diagnosis: '));
    expect(diagnoses).toHaveLength(1);
    expect(diagnoses[0]).toContain('Asthma');
  });
});
