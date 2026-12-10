import { type Page } from '@playwright/test';
import { VisitPage, pickEncounterDiagnosis } from '@pih/pihemr-e2e';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { checkIn } from '../../pages/checkin';
import { fillVitals, openVitalsForm, submitVitals } from '../../pages/vitals';
import { ON_VISIT_PAGE, encounterSummaries, openVisitAction } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Ports of VisitNoteTest / VisitNoteZlCentralTest (adult initial and followup outpatient): the archivist checks the patient in, the physician captures the vitals,
// opens the visit and adds the outpatient note (its sections are edited one by one from the visit page). The section forms themselves are covered by specs/section-*;
// this is the path through the apps and the visit page, and what shows on the visit page after each section is saved.
const sectionSave = (page: Page) => page.getByRole('button', { name: 'Save' });

// Edit one section of the note from the pencil on the visit page; `fill` answers the form; the section's expanded view then holds `expected`.
const editSection = async (page: Page, sectionId: string, fill: () => Promise<void>, expected: string) => {
  await page.locator(`#${sectionId} .edit-encounter:visible`).click();
  await fill();
  await sectionSave(page).click();
  await expect(page).toHaveURL(ON_VISIT_PAGE);
  await page.locator('encounter').first().waitFor();
  await page.waitForLoadState('networkidle'); // Angular fetches each encounter and its sections after building the elements
  const visit = new VisitPage(page);
  const long = await visit.expand(await visit.expandableSection(sectionId));
  await expect(long).toContainText(expected);
};

const sections = (page: Page) => ({
  history: () => editSection(page, 'pihcore-history', async () => page.locator('#presenting-history textarea').fill('Some history'), 'Some history'),
  chiefComplaint: () =>
    editSection(page, 'pihcore-chief-complaint', async () => page.locator('#chief-complaint textarea').fill('some complaint'), 'some complaint'),
  exam: () =>
    editSection(
      page,
      'physical-exam',
      async () => {
        await page.locator('#general').click(); // expand the collapsed "General Exam"
        await page.locator('#general-exam-comments textarea').fill('Some comment');
      },
      'Some comment',
    ),
  diagnosis: () => editSection(page, 'pihcore-diagnosis', async () => void (await pickEncounterDiagnosis(page, 'malaria')), 'Malaria'),
  plan: () =>
    editSection(
      page,
      'pihcore-plan',
      async () => {
        await page.locator('#clinical-management-plan textarea').fill('Some plan');
        await page.locator('#disposition select').first().selectOption({ label: 'Discharge' });
      },
      'Some plan',
    ),
});

test.describe('outpatient visit note', () => {
  // The peds notes are for a newborn (20 days old) with the infant vitals (arm and head circumference). The Selenium test also added and removed a vaccination in the
  // peds notes; the vaccination section is not ported (its own comments call the neighbouring sections "very flaky"): specs/section-peds covers the peds sections.
  for (const [name, action, sectionNames, infant] of [
    ['adult initial', 'pih.primaryCare.adultInitial', ['history', 'exam', 'diagnosis', 'plan'], false],
    ['adult followup', 'pih.primaryCare.adultFollowup', ['chiefComplaint', 'exam', 'diagnosis', 'plan'], false],
    ['peds initial', 'pih.primaryCare.pedsInitial', ['history', 'exam', 'diagnosis', 'plan'], true],
    ['peds followup', 'pih.primaryCare.pedsFollowup', ['chiefComplaint', 'exam', 'diagnosis', 'plan'], true],
  ] as const) {
    test(`${name}: check-in, vitals, then the note's sections${infant ? '' : ' @smoke'}`, async ({ api, loginAs, newScenarioPatient }) => {
      const archivist = await loginAs('archivistClerk', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
      const physician = await loginAs('physician', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
      const patient = await newScenarioPatient(infant ? { birthdate: new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10) } : {});
      const page = physician.page;

      await checkIn(archivist.page, patient.identifier);
      await openVitalsForm(page, patient.identifier);
      await fillVitals(page, { infant });
      await submitVitals(page);
      await expect(page.locator('#patient-search')).toBeVisible();

      const visits = (await (await api.get(`visit?patient=${patient.uuid}&includeInactive=false&v=custom:(uuid)`)).json()).results as { uuid: string }[];
      await page.goto(`pihcore/visit/visit.page?patient=${patient.uuid}&visit=${visits[0].uuid}`);
      await openVisitAction(page, action);
      await expect(page.locator('#pihcore-diagnosis')).toBeVisible();

      const before = (await encounterSummaries(api, patient.uuid)).length; // check-in, vitals and the note
      expect(before).toBe(3);
      const s = sections(page);
      for (const sectionName of sectionNames) {
        await s[sectionName]();
      }
      expect(await encounterSummaries(api, patient.uuid)).toHaveLength(3);
    });
  }
});
