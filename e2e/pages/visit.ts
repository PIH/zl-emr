import { type APIRequestContext, type Page } from '@playwright/test';
import { EntryFormPage, pickEncounterDiagnosis } from '@pih/pihemr-e2e';
import { expect } from '../core/test';

// The physician's path to a visit, shared by the specs of the notes: the clinician dashboard of the patient, "Start Visit" (or "Add Past Visit"), the visit
// page and the "visit actions" menu, whose entries are the forms and apps the user may start (the ids are those of the extension: pih.form.consult ...).

// The visit page, whatever its query (the URL of a form carries it only encoded, in returnUrl).
export const ON_VISIT_PAGE = /\/pihcore\/visit\/visit\.page\?/;

export const FORM_ACTIONS = {
  consultNote: 'pih.form.consult',
  admit: 'pih.form.admission',
  vitals: 'pih.form.vitals',
  orderXRay: 'radiologyapp.orderXray',
} as const;

export const openClinicianDashboard = async (page: Page, patientUuid: string) => {
  await page.goto(`coreapps/clinicianfacing/patient.page?patientId=${patientUuid}`);
  await expect(page.locator('.patient-header')).toBeVisible();
};

// Dashboard -> Start Visit -> confirm: lands on the visit page of the new, active visit.
export const startVisit = async (page: Page, patientUuid: string) => {
  await openClinicianDashboard(page, patientUuid);
  await page.getByRole('link', { name: 'Start Visit' }).click();
  await page.locator('#quick-visit-creation-dialog .confirm').click();
  await expect(page.locator('#visit-details')).toBeVisible();
};

// Opens an entry of the visit actions menu of the visit page, e.g. FORM_ACTIONS.consultNote.
export const openVisitAction = async (page: Page, actionId: string) => {
  await page.locator('#visit-actions-button').click();
  await page.locator(`li[id="${actionId}"]`).click();
};

// What the server holds for a test patient's encounters, by encounter type name (the Selenium suite counted them by the Kreyòl name on the visit page).
export interface EncounterSummary {
  uuid: string;
  type: string;
  typeUuid: string;
  location: string | null;
  providers: string[];
}

export const encounterSummaries = async (api: APIRequestContext, patientUuid: string): Promise<EncounterSummary[]> => {
  const res = await api.get(
    `encounter?patient=${patientUuid}&v=custom:(uuid,encounterType:(uuid,name),location:(name),encounterProviders:(provider:(person:(display))))&limit=100`,
  );
  expect(res.ok(), `get encounters: ${res.status()}`).toBeTruthy();
  return (await res.json()).results.map((e: any) => ({
    uuid: e.uuid,
    type: e.encounterType.name,
    typeUuid: e.encounterType.uuid,
    location: e.location?.name ?? null,
    providers: e.encounterProviders.map((p: any) => p.provider.person.display),
  }));
};

const saveButton = (page: Page) => page.locator('#buttons .submitButton');

// The Consult Note (outpatientConsult.xml) from the visit page, with a diagnosis and a disposition. `ward` is the location the disposition asks for
// (Admission: the ward; Transfer within hospital: the location), when it asks for one. Ends back on the visit page.
export const addConsultNote = async (page: Page, opts: { disposition: string; ward?: string; transferTo?: string; diagnosis?: string }) => {
  await openVisitAction(page, FORM_ACTIONS.consultNote);
  await pickEncounterDiagnosis(page, opts.diagnosis ?? 'mal');
  await page.locator('#disposition select').first().selectOption({ label: opts.disposition });
  if (opts.ward) {
    await page.locator('#admissionLocation select').selectOption({ label: opts.ward });
  }
  if (opts.transferTo) {
    await page.locator('#transferInternalLocation select').selectOption({ label: opts.transferTo });
  }
  await expect(saveButton(page)).toBeEnabled();
  await saveButton(page).click();
  await new EntryFormPage(page, 'outpatientConsult.xml').expectSaved();
};

// The Admit action (admissionNote.xml): the admission location and a diagnosis. `location` is an option of the form's location select.
export const addAdmissionNote = async (page: Page, opts: { location?: string; diagnosis?: string } = {}) => {
  await openVisitAction(page, FORM_ACTIONS.admit);
  await fillAdmissionNote(page, opts);
};

// Saving an admission in an open visit asks "Print wristband?" at a ward that has a wristband printer (zl-ci's Sal Gason has one). "No" (the dialog's
// cancel button) saves without printing; Yes would print on a real printer, which no spec does. The handler answers it whenever it shows.
const answeredWristband = new WeakSet<Page>();
const answerNoToWristband = async (page: Page) => {
  if (!answeredWristband.has(page)) {
    answeredWristband.add(page);
    await page.addLocatorHandler(page.locator('#print-wristband-dialog .cancel'), async (no) => {
      await no.click();
    });
  }
};

// The admission form once it is open (from the Admit action, or from the Awaiting Admission app).
export const fillAdmissionNote = async (page: Page, opts: { location?: string; diagnosis?: string; savesTo?: RegExp } = {}) => {
  await answerNoToWristband(page);
  await expect(saveButton(page)).toBeDisabled();
  await page.locator('#where select').selectOption({ label: opts.location ?? 'Sal Gason' });
  await pickEncounterDiagnosis(page, opts.diagnosis ?? 'mal');
  await expect(saveButton(page)).toBeEnabled();
  await saveButton(page).click();
  if (opts.savesTo) {
    await expect(page).toHaveURL(opts.savesTo);
  } else {
    await new EntryFormPage(page, 'admissionNote.xml').expectSaved();
  }
};

// Dashboard -> "Add Past Visit" -> confirm with the dates the dialog proposes: lands on the visit page of the new, already ended visit.
export const addPastVisit = async (page: Page, patientUuid: string) => {
  await openClinicianDashboard(page, patientUuid);
  await page.getByRole('link', { name: 'Add Past Visit' }).click();
  // Each date input opens a date picker that covers the Confirm button; Tab leaves the input and closes it, keeping the date the dialog proposes
  await page.locator('#retrospectiveVisitStartDate-display').press('Tab');
  await page.locator('#retrospectiveVisitStopDate-display').press('Tab');
  await page.locator('#retrospective-visit-creation-dialog .confirm').click();
  await expect(page).toHaveURL(ON_VISIT_PAGE);
};
