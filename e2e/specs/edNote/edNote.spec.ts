import { type Page } from '@playwright/test';
import { EntryFormPage, pickEncounterDiagnosis } from '@pih/pihemr-e2e';
import { IJANS_LOCATION_UUID } from '../../core/constants';
import { encounterSummaries, openVisitAction, startVisit } from '../../pages/visit';
import { getEncounterObs } from '../../commands';
import { expect, test } from '../../core/test';

// Ports of EDNoteTest: the physician at "Ijans" (the emergency department) starts a visit and writes the ED Note from the visit page. The form itself is covered by
// the shared edNote spec; this one covers the path and the saved effects, with the Discharge disposition the Selenium test used.
const save = (page: Page) => page.locator('#buttons .submitButton');

const writeEdNote = async (page: Page, diagnosis: string) => {
  await openVisitAction(page, 'pih.form.edConsult');
  // The location select starts empty when the session location is not the ED location; at Ijans it is preselected
  if ((await page.locator('#where select').inputValue()) === '') {
    await page.locator('#where select').selectOption({ label: 'Ijans' });
  }
  await pickEncounterDiagnosis(page, diagnosis);
  await page.locator('#disposition select').first().selectOption({ label: 'Discharge' });
  await page.locator('#no-goes-here input[type=radio]').check(); // occurrence of trauma: No
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await new EntryFormPage(page, 'edNote.xml').expectSaved();
};

test.describe('ED note', () => {
  test('adds an ED note to a new visit @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', IJANS_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await writeEdNote(page, 'mal');
    const encounters = await encounterSummaries(api, patient.uuid);
    expect(encounters.map((e) => e.type)).toEqual(['Consultation']);
    await expect(page.locator('encounter')).toHaveCount(1);
  });

  test('edits the diagnosis of a saved ED note', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', IJANS_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await writeEdNote(page, 'mal');
    const diagnoses = async () => {
      const [encounter] = await encounterSummaries(api, patient.uuid);
      return (await getEncounterObs(api, encounter.uuid)).map((o) => o.display).filter((d) => d.startsWith('Diagnosis: '));
    };
    const [before] = await diagnoses();

    await page.locator('a.edit-encounter:visible').first().click();
    await page.locator('#display-encounter-diagnoses-container .delete-item').click();
    await pickEncounterDiagnosis(page, 'asth');
    await save(page).click();
    await new EntryFormPage(page, 'edNote.xml').expectSaved();

    expect(await encounterSummaries(api, patient.uuid)).toHaveLength(1);
    const after = await diagnoses();
    expect(after).toHaveLength(1);
    expect(after[0]).toContain('Asthma');
    expect(after[0]).not.toBe(before);
  });
});
