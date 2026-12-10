import { type Page } from '@playwright/test';
import { EntryFormPage, isoDate, pickDate, pickEncounterDiagnosis } from '@pih/pihemr-e2e';
import { SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { getEncounterObs, getPatientEncounters } from '../../commands';
import { FORM_ACTIONS, openVisitAction, startVisit } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Ports of ConsultNoteTest: the physician's path (patient dashboard, Start Visit, the visit page's Consult Note action, the form, save) and what the save does
// to the visit, which specs/outpatientConsult does not save (its tests use "ED Observation", a disposition with no actions). The physician logs in at "Sal Gason",
// the Selenium login location.
const save = (page: Page) => page.locator('#buttons button.submitButton');
const disposition = (page: Page) => page.locator('#disposition select').first();

test.describe('consult note', () => {
  test('adds a consult note with an admission to a ward @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await openVisitAction(page, FORM_ACTIONS.consultNote);

    await pickEncounterDiagnosis(page, 'mal');
    await expect(save(page)).toBeDisabled(); // no disposition yet
    await disposition(page).selectOption({ label: 'Admission' });
    await page.locator('#admissionLocation select').selectOption({ label: 'Sal Gason' });
    await expect(save(page)).toBeEnabled();
    await save(page).click();

    await new EntryFormPage(page, 'outpatientConsult.xml').expectSaved();
    const encounters = await getPatientEncounters(api, patient.uuid);
    expect(encounters).toHaveLength(1);
    const displays = (await getEncounterObs(api, encounters[0].uuid)).map((o) => o.display);
    expect(displays.some((d) => d.startsWith('Disposition categories: Admit'))).toBe(true);
    await expect(page.locator('encounter')).toHaveCount(1);
  });

  test('edits the diagnosis of a saved consult note', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await openVisitAction(page, FORM_ACTIONS.consultNote);
    await pickEncounterDiagnosis(page, 'mal');
    await disposition(page).selectOption({ label: 'Admission' });
    await page.locator('#admissionLocation select').selectOption({ label: 'Sal Gason' });
    await save(page).click();
    await new EntryFormPage(page, 'outpatientConsult.xml').expectSaved();
    const diagnosisOf = async () => {
      const [encounter] = await getPatientEncounters(api, patient.uuid);
      return (await getEncounterObs(api, encounter.uuid)).map((o) => o.display).filter((d) => d.startsWith('Diagnosis: '));
    };
    const [before] = await diagnosisOf();

    // Edit: the pencil of the encounter on the visit page, replace the diagnosis, save again
    await page.locator('a.edit-encounter:visible').first().click();
    await page.locator('#display-encounter-diagnoses-container .delete-item').click();
    await pickEncounterDiagnosis(page, 'asth');
    await save(page).click();
    await new EntryFormPage(page, 'outpatientConsult.xml').expectSaved();

    expect(await getPatientEncounters(api, patient.uuid)).toHaveLength(1);
    const after = await diagnosisOf();
    expect(after).toHaveLength(1);
    expect(after[0]).toContain('Asthma');
    expect(after[0]).not.toBe(before);
  });

  // UHM-8907: the Selenium test was @Ignore'd with this ticket (no description, ignored during the core 2.8 upgrade). It passes on zl-ci, so it runs.
  test('a consult note with Death as the disposition closes the visit and marks the patient dead', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await openVisitAction(page, FORM_ACTIONS.consultNote);
    await pickEncounterDiagnosis(page, 'mal');
    await disposition(page).selectOption({ label: 'Death' });
    await pickDate(page.locator('#dateOfDeath input.hasDatepicker'), isoDate(-1));
    await expect(save(page)).toBeEnabled();
    await save(page).click();
    await new EntryFormPage(page, 'outpatientConsult.xml').expectSaved();

    const person = (await (await api.get(`patient/${patient.uuid}?v=custom:(person:(dead,deathDate))`)).json()).person;
    expect(person.dead).toBe(true);
    const visits = (await (await api.get(`visit?patient=${patient.uuid}&includeInactive=true&v=custom:(uuid,stopDatetime)`)).json()).results;
    expect(visits).toHaveLength(1);
    expect(visits[0].stopDatetime).not.toBeNull();
  });
});
