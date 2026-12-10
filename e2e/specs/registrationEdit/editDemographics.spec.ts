import { APPS, AppDashboardPage } from '@pih/pihemr-e2e';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { expect, test } from '../../core/test';

// Port of PatientRegistrationZlCentralFlowTest.editExistingPatient (the demographics part: the contact, registration and contact-person edits are covered by
// specs/patientRegistration-*): the archivist finds a registered patient in the Registration app, edits the demographics (names, gender, birthdate, the mother's first
// name), and finds the patient again by the new name, which opens the clinician dashboard. specs/registration covers registering a new patient.
const letters = () => Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

test.describe('edit a registered patient', () => {
  test('edits the demographics and finds the patient by the new name @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('archivistClerk', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient({ gender: 'M' });
    const givenName = `Billy${letters()}`;
    const familyName = `Thorton${letters()}`;

    const dashboard = new AppDashboardPage(page);
    await dashboard.goto();
    await dashboard.open(APPS.patientRegistration);
    await page.locator('#patient-search').fill(patient.identifier);
    await page.locator('#patient-search').press('Enter');
    await page.locator('#demographics-edit-link').click();

    // The wizard shows one question at a time; the navigator on the left moves between them (the name question ends with an optional nickname)
    const goTo = (label: string) =>
      page
        .locator('#formBreadcrumb li.question-legend > span')
        .filter({ hasText: new RegExp(`^${label}$`) })
        .click();
    const fill = async (name: string, value: string) => {
      const field = page.locator(`input[name=${name}]`);
      await field.click();
      await field.fill(value);
      await field.press('Tab');
    };
    await fill('familyName', familyName);
    await fill('givenName', givenName);
    await goTo('Gender');
    await page.locator('select[name=gender]').selectOption({ index: 1 });
    await goTo('Birthdate');
    await fill('birthdateDay', '10');
    await page.locator('select[name=birthdateMonth]').selectOption({ label: 'October' });
    await fill('birthdateYear', '1950');
    await goTo("Mother's First Name");
    await fill('mothersFirstName', 'Cathy');
    await page.locator('#registration-submit').click();
    await expect(page.locator('#demographics-edit-link')).toBeVisible(); // back on the registration summary

    const saved = await (await api.get(`patient/${patient.uuid}?v=custom:(person:(gender,birthdate,preferredName:(givenName,familyName)))`)).json();
    expect(saved.person.preferredName).toMatchObject({ givenName, familyName });
    expect(saved.person.birthdate).toMatch(/^1950-10-10/);

    // Find by the new name from the home page: the search lists the patient, and its identifier opens the clinician dashboard
    await dashboard.goto();
    await page.locator('#patient-search').fill(`${givenName} ${familyName}`);
    await page.locator('#patient-search').press('Enter');
    const results = page.locator('#patient-search-results-table');
    await expect(results).toContainText(patient.identifier);
    await results.getByText(patient.identifier).first().click();
    await expect(page.locator('.patient-header')).toContainText(familyName);
  });
});
