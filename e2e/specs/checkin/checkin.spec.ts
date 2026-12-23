import { type Locator, type Page } from '@playwright/test';
import { test as baseTest, expect, birthdateYearsAgo, type CustomTestFixtures, type EntryContext } from '../../core';
import { CHECKIN_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { cleanupPatient, createPatient, createVisit, getEncounterObs, getPatientEncounters } from '../../commands';
import { EntryFormPage, VisitPage, VISIT_PAGE_URL, visitPagePath } from '../../pages';

// checkin.xml v4.2: "Checkin" (Check-In encounter: type(s) of visit, payment amount, receipt number). Opened in the
// Simple UI (one question per screen, as production does) with a synthetic patient who has an active visit, through
// the direct URL (local helper openSimple). Who offers it: HSN and CEN (enableCheckIn, visit action + registration
// action; the other Haiti sites get checkin_v3.5.xml, see _availability.e2e.md). Availability is not exercised.
//
// Conditions in the form, from documentation inventory (checkin.inv.md):
//   macros checkinSiteCange / checkinSiteSspe :28-29  true when the visit's location is Cange / Saint-Marc (SSPE) or below it; with no
//     visit, when the session location is (Location.isInHierarchy: any ancestor) (HAI-1323)
//   includeIf currentAppId == 'mirebalais.liveCheckin'  :33   redirectOnSave back to the check-in app (archives :35 / :39 pick the target)
//   ifMode VIEW include=false :46  the whole entry form (details, visit types, payment, receipt, script, <submit/>)
//   includeIf $checkinSiteSspe :105  SSPE's type-of-visit list (17 checkboxes, 2 of them only for a female over 10, :124) (HAI-1325)
//   includeIf $checkinSiteCange :188  Cange's grouped list (39 checkboxes, the 6 of "Clinique Ambulatoire Sante Fanm" only for a female over 10, :225) (HAI-1325)
//   includeIf neither site :425  every other site's list (unchanged by HAI-1323 and HAI-1325)
//   includeIf age at encounter > 10 and female :474  "Women's health" block of that list (7 type-of-visit checkboxes)
//   ifMode ENTER :641 + includeIf wristband printer configured :644  "print wristband" question
//   ifMode VIEW :672  read-only display (12 repeated typeOfVisit obs, payment, receipt): NOT tested, nobody sees it (see Visit-page display)
// Scripts (:53-65, page load): getField('encounterDate.value').datepicker('show') pops the date picker open when the
//   form opens; restrictInputOnlyNumber("receiptNumber") (zl.js, see _shared) makes the receipt input type=number.
// Required: fieldset#payment-amount-question has class="required" (Simple UI navigator: Required), the rest is optional.
// Side effects on save: one Check-In encounter (type 55a0d3ea-...) with Type of HUM visit obs and a Payment construct
//   group; no program, order or disposition. Without the live check-in app session no redirectOnSave: returnUrl is used.
// Visit-page display: the visit page does NOT show this form's VIEW. The Check-In entry of encounterTypeConfig.js (`// checkIn`, :818) has
//   no templateModelUrl naming the form: it is `templateModelUrl: /module/htmlformentry/encounter.json?...` (HFE's field list, not
//   getAsHtml.action) with `shortTemplate: checkInShort.page` (a card with the type(s) of visit) and `longTemplate:
//   defaultHtmlFormEncounterLong.page` (one label + .obs-value row per saved field: visit types, payment amount, receipt number).
//   So the VIEW tests below assert that card and its expanded rows (VisitPage), and the form's own VIEW (ifMode VIEW :672) is
//   therefore not tested.
// Not covered here: the check-in-app redirect (:33-43: needs the session attribute set by the circular app), the
//   wristband question (:644: needs a configured wristband printer),
//   provider/location/date widgets (_shared.e2e.md).

const FORM = 'checkin.xml';
const CANGE_VISIT_LOCATION_UUID = '328f68e4-0370-102d-b0e3-001ec94a0cc1';
const SSPE_VISIT_LOCATION_UUID = '209c84cf-4cd7-4908-a946-030499c1ff75';
const SANTE_FANM_CANGE_LOCATION_UUID = '9aab3f94-eef5-4269-83a8-97cfe0679828';

// createEntryContextAt: like createEntryContext, but the visit is at the given visit location (the shared fixture uses the site's,
// Mirebalais). The session location stays Klinik Ekstèn (Mirebalais), so these tests also show that the visit location decides.
const test = baseTest.extend<{
  createEntryContextAt: (visitLocationUuid: string, gender: 'M' | 'F', age: number) => Promise<EntryContext>;
}>({
  createEntryContextAt: async ({ api, site }, use) => {
    const created: string[] = [];
    await use(async (visitLocationUuid, gender, age) => {
      const patient = await createPatient(api, site, { givenName: 'AutoCheckin', familyName: 'Tester', gender, birthdate: birthdateYearsAgo(age) });
      created.push(patient.uuid);
      const visitUuid = await createVisit(api, { ...site, visitLocationUuid }, patient.uuid);
      return { patient, visitUuid };
    });
    for (const uuid of created) {
      await cleanupPatient(api, uuid);
    }
  },
});

// Local helpers.
const openSimple = async (page: Page, context: EntryContext, form = FORM) => {
  await page.goto(EntryFormPage.enterUrl(form, context).replace('enterHtmlFormWithStandardUi', 'enterHtmlFormWithSimpleUi'));
  await expect(page.locator('#save-form')).toBeVisible();
};
// The Simple UI shows one question at a time: 0 details, 1 visit types, 2 payment amount, 3 receipt number.
const goToQuestion = async (page: Page, index: number) => {
  await page.locator('li.question-legend').nth(index).click();
};
const typeOfVisit = (page: Page) => page.locator('#type-of-visit-question input[type=checkbox]');
// The bold group headings of the type-of-visit list
const groupHeadings = (page: Page) => page.locator('#type-of-visit-question b > label');
// The Check-In entry of the visit page: the collapsed card (`.row.col-12 .encounter-card-summary` is its type-of-visit line, shown
// by checkInShort.page) and, expanded, one `p` per saved field (defaultHtmlFormEncounterLong.page: label + .obs-value).
const CARD_VISIT_TYPE = '.row.col-12 .encounter-card-summary:visible';
const openCheckIn = async (page: Page, visitUuid: string) => {
  const visit = await VisitPage.open(page, visitUuid);
  const card = visit.encounterOfType(CHECKIN_ENCOUNTER_TYPE_UUID);
  return { card, expand: () => visit.expand(card) };
};
const shownValue = (long: Locator, label: string) => long.locator(`p:visible:has(> label:text-is("${label}")) > .obs-value`);
const newPatient = (createEntryContext: CustomTestFixtures['createEntryContext'], gender: 'M' | 'F', age: number) =>
  createEntryContext({ givenName: 'AutoCheckin', familyName: 'Tester', gender, birthdate: birthdateYearsAgo(age) });

test.describe('checkin', () => {
  // includeIf :474 (sites other than SSPE and Cange): ($patient.getAge(encounter date) > 10) && gender == 'F' adds 7 checkboxes to the 29 others
  const profiles = [
    { name: 'adult woman', gender: 'F', age: 30, boxes: 36 },
    { name: '11 year old girl', gender: 'F', age: 11, boxes: 36 },
    { name: '10 year old girl', gender: 'F', age: 10, boxes: 29 },
    { name: 'adult man', gender: 'M', age: 30, boxes: 29 },
  ] as const;

  for (const p of profiles) {
    test(`women's health visit types for the ${p.name}`, async ({ page, createEntryContext }) => {
      const context = await newPatient(createEntryContext, p.gender, p.age);
      await openSimple(page, context);
      await expect(typeOfVisit(page)).toHaveCount(p.boxes);
    });
  }

  test('page-load script: the date picker opens and the receipt number accepts digits only', async ({ page, createEntryContext }) => {
    // :58 datepicker('show'), :61 restrictInputOnlyNumber
    const context = await newPatient(createEntryContext, 'F', 30);
    await openSimple(page, context);
    await expect(page.locator('#ui-datepicker-div')).toBeVisible();
    await expect(page.locator('#receiptNumber input')).toHaveAttribute('type', 'number');
  });

  test('Save Form is refused while the required payment amount is blank', async ({ page, api, createEntryContext }) => {
    // fieldset#payment-amount-question class="required" :570
    const context = await newPatient(createEntryContext, 'F', 30);
    await openSimple(page, context);
    await page.locator('#save-form').click();
    await expect(page.locator('span.field-error', { hasText: 'Required' }).first()).toBeVisible();
    expect(await getPatientEncounters(api, context.patient.uuid)).toHaveLength(0);
  });

  test('saves the visit types, payment and receipt as one Check-In encounter', async ({ page, api, createEntryContext }) => {
    const context = await newPatient(createEntryContext, 'F', 30);
    await openSimple(page, context);
    await goToQuestion(page, 1);
    await typeOfVisit(page).nth(0).check(); // General consult
    await typeOfVisit(page).nth(1).check(); // Pediatric consult
    await goToQuestion(page, 2);
    await page.locator('#paymentAmount input').fill('50');
    await goToQuestion(page, 3);
    await page.locator('#receiptNumber input').fill('12345');
    await page.locator('#save-form').click(); // confirmation screen
    await page.locator('button.submitButton:visible').click();
    await new EntryFormPage(page, FORM).expectSaved();

    const encounters = await getPatientEncounters(api, context.patient.uuid);
    expect(encounters.map((e) => e.encounterType.uuid)).toEqual([CHECKIN_ENCOUNTER_TYPE_UUID]);
    const displays = (await getEncounterObs(api, encounters[0].uuid)).map((o) => o.display);
    expect(displays).toEqual(
      expect.arrayContaining([
        'Type of outpatient visit: Standard outpatient visit',
        'Type of outpatient visit: Pediatrics',
        'Amount patient paid: 50',
        'Receipt number (text): 12345',
      ]),
    );
    expect(displays.filter((d) => d.startsWith('Type of outpatient visit'))).toHaveLength(2);

    // Visit-page display (header): the card lists both visit types; expanded, the rows show them, the payment and the receipt number
    const { card, expand } = await openCheckIn(page, context.visitUuid);
    await expect(card.locator(CARD_VISIT_TYPE)).toContainText('Standard outpatient visit');
    await expect(card.locator(CARD_VISIT_TYPE)).toContainText('Pediatrics');
    const long = await expand();
    await expect(shownValue(long, 'Type of outpatient visit')).toContainText('Standard outpatient visit');
    await expect(shownValue(long, 'Type of outpatient visit')).toContainText('Pediatrics');
    await expect(shownValue(long, 'Amount patient paid')).toHaveText(/^50(\.0)?$/);
    await expect(shownValue(long, 'Receipt number (text)')).toHaveText('12345');
  });

  test('EDIT starts from the saved values and a re-save replaces the payment', async ({ page, api, createEntryContext }) => {
    // ifMode VIEW include=false :46 also covers EDIT (Simple UI, as the registration summary's edit link opens it)
    const context = await newPatient(createEntryContext, 'F', 30);
    await openSimple(page, context);
    await goToQuestion(page, 1);
    await typeOfVisit(page).nth(0).check();
    await goToQuestion(page, 2);
    await page.locator('#paymentAmount input').fill('50');
    await page.locator('#save-form').click();
    await page.locator('button.submitButton:visible').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
    const [encounter] = await getPatientEncounters(api, context.patient.uuid);

    const params = new URLSearchParams({
      patientId: context.patient.uuid,
      encounterId: encounter.uuid,
      definitionUiResource: `file:configuration/pih/htmlforms/${FORM}`,
      returnUrl: visitPagePath(context.visitUuid),
    });
    await page.goto(`htmlformentryui/htmlform/editHtmlFormWithSimpleUi.page?${params.toString()}`);
    await expect(page.locator('#save-form')).toBeVisible();
    await expect(page.locator('#type-of-visit-question input[type=checkbox]:checked')).toHaveCount(1);
    await expect(page.locator('#paymentAmount input')).toHaveValue('50');

    await goToQuestion(page, 2);
    await page.locator('#paymentAmount input').fill('75');
    await page.locator('#save-form').click();
    await page.locator('button.submitButton:visible').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
    await expect
      .poll(async () => (await getEncounterObs(api, encounter.uuid)).map((o) => o.display))
      .toEqual(expect.arrayContaining(['Amount patient paid: 75']));
    const displays = (await getEncounterObs(api, encounter.uuid)).map((o) => o.display);
    expect(displays).not.toContain('Amount patient paid: 50');

    // Visit-page display after the re-save: the new payment and the first visit type; the receipt number was never entered, so no row
    const { card, expand } = await openCheckIn(page, context.visitUuid);
    await expect(card.locator(CARD_VISIT_TYPE)).toContainText('Standard outpatient visit');
    const long = await expand();
    await expect(shownValue(long, 'Amount patient paid')).toHaveText(/^75(\.0)?$/);
    await expect(shownValue(long, 'Type of outpatient visit')).toHaveText('Standard outpatient visit');
    await expect(long.locator('p:visible', { hasText: 'Receipt number' })).toHaveCount(0);
  });

  // HAI-1323, HAI-1325: SSPE and Cange get their own list; the visit's location picks it, whatever the session location
  const siteProfiles = [
    { site: 'SSPE', location: SSPE_VISIT_LOCATION_UUID, name: 'adult woman', gender: 'F', age: 30, boxes: 17, headings: 1 },
    { site: 'SSPE', location: SSPE_VISIT_LOCATION_UUID, name: 'adult man', gender: 'M', age: 30, boxes: 15, headings: 1 },
    { site: 'Cange', location: CANGE_VISIT_LOCATION_UUID, name: 'adult woman', gender: 'F', age: 30, boxes: 39, headings: 9 },
    { site: 'Cange', location: CANGE_VISIT_LOCATION_UUID, name: '10 year old girl', gender: 'F', age: 10, boxes: 33, headings: 8 },
    { site: 'Cange', location: CANGE_VISIT_LOCATION_UUID, name: 'adult man', gender: 'M', age: 30, boxes: 33, headings: 8 },
  ] as const;

  for (const p of siteProfiles) {
    test(`${p.site} visit types for the ${p.name}`, async ({ page, createEntryContextAt }) => {
      const context = await createEntryContextAt(p.location, p.gender, p.age);
      await openSimple(page, context);
      await expect(typeOfVisit(page)).toHaveCount(p.boxes);
      // sections with no options for the site have no heading; every label is translated (no raw message code)
      await expect(groupHeadings(page)).toHaveCount(p.headings);
      await expect(page.locator('#type-of-visit-question')).not.toContainText('zl.checkin.');
      await expect(page.locator('#type-of-visit-question')).not.toContainText('pihcore.');
    });
  }

  test('other sites keep the v4.0 group headings', async ({ page, createEntryContext }) => {
    const context = await newPatient(createEntryContext, 'F', 30);
    await openSimple(page, context);
    // Consultations chirurgicales, Santé des femmes, Interventions chirurgicales, Hospitalisation, Autres services non médicaux
    await expect(groupHeadings(page)).toHaveCount(5);
  });

  test('a Cange check-in saves, and editing it shows the Cange list', async ({ page, api, createEntryContextAt }) => {
    const context = await createEntryContextAt(CANGE_VISIT_LOCATION_UUID, 'M', 30);
    await openSimple(page, context);
    // The location list offers only the visit location's check-in locations, so the session's (Mirebalais) is not preselected
    await page.locator('p:has-text("Location") select').selectOption({ label: 'Klinik Ekstèn' });
    await goToQuestion(page, 1);
    await typeOfVisit(page).nth(0).check(); // Urgences
    await goToQuestion(page, 2);
    await page.locator('#paymentAmount input').fill('50');
    await page.locator('#save-form').click();
    await page.locator('button.submitButton:visible').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
    const [encounter] = await getPatientEncounters(api, context.patient.uuid);
    const displays = (await getEncounterObs(api, encounter.uuid)).map((o) => o.display);
    expect(displays.filter((d) => d.startsWith('Type of outpatient visit'))).toEqual(['Type of outpatient visit: Emergency visit']);

    // EDIT from a session at Mirebalais: still the Cange list (33 boxes for a man), with the saved answer checked
    const params = new URLSearchParams({
      patientId: context.patient.uuid,
      encounterId: encounter.uuid,
      definitionUiResource: `file:configuration/pih/htmlforms/${FORM}`,
      returnUrl: visitPagePath(context.visitUuid),
    });
    await page.goto(`htmlformentryui/htmlform/editHtmlFormWithSimpleUi.page?${params.toString()}`);
    await expect(page.locator('#save-form')).toBeVisible();
    await expect(typeOfVisit(page)).toHaveCount(33);
    await expect(page.locator('#type-of-visit-question input[type=checkbox]:checked')).toHaveCount(1);
    await expect(typeOfVisit(page).nth(0)).toBeChecked();
  });

  // Without a visit the session location decides, at any depth below the site: Sante Fanm | Cange is a child of Cange; the
  // second case creates two locations below it, so Cange is the session location's great-grandparent.
  for (const depth of ['child', 'great-grandchild'] as const) {
    test(`with no visit, a session at a ${depth} of Cange shows the Cange list`, async ({ browser, baseURL, site, api }) => {
      const patient = await createPatient(api, site, { givenName: 'AutoCheckin', familyName: 'Tester', gender: 'F', birthdate: birthdateYearsAgo(30) });
      const created: string[] = [];
      // A separate browser context with its own server session, so changing its session location leaves the shared login alone
      const auth = Buffer.from(`${site.api.username}:${site.api.password}`).toString('base64');
      const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
      try {
        let sessionLocation = SANTE_FANM_CANGE_LOCATION_UUID;
        if (depth === 'great-grandchild') {
          for (const name of ['AutoCheckin child', 'AutoCheckin grandchild']) {
            const res = await api.post('location', { data: { name: `${name} ${Date.now()}`, parentLocation: sessionLocation } });
            expect(res.ok(), `create location: ${res.status()}`).toBeTruthy();
            sessionLocation = (await res.json()).uuid;
            created.unshift(sessionLocation);
          }
        }
        const session = await context.request.get('ws/rest/v1/session', { headers: { Authorization: `Basic ${auth}` } });
        expect(session.ok()).toBeTruthy();
        const located = await context.request.post('ws/rest/v1/session', { data: { sessionLocation } });
        expect(located.ok()).toBeTruthy();
        const page = await context.newPage();
        const params = new URLSearchParams({ patientId: patient.uuid, definitionUiResource: `file:configuration/pih/htmlforms/${FORM}` });
        await page.goto(`htmlformentryui/htmlform/enterHtmlFormWithSimpleUi.page?${params.toString()}`);
        await expect(page.locator('#save-form')).toBeVisible();
        await expect(typeOfVisit(page)).toHaveCount(39);
      } finally {
        await context.close();
        await cleanupPatient(api, patient.uuid);
        for (const uuid of created) {
          await api.delete(`location/${uuid}?purge=true`);
        }
      }
    });
  }
});
