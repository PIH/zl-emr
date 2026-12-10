import { APPS, AppDashboardPage } from '@pih/pihemr-e2e';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { expect, test } from '../../core/test';

// Port of MergePatientTest: the system administrator merges two patients from System Administration > Merge Patient Electronic Records, keeping the first as
// the preferred record. What the Selenium test asserted was the success icon; the spec also checks the server: the second patient is voided into the first, which
// then holds both identifiers.
test.describe('merge patients', () => {
  test('merges two patients by identifier @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const first = await newScenarioPatient({ givenName: 'AutoMergeFirst' });
    const second = await newScenarioPatient({ givenName: 'AutoMergeSecond' });
    const dashboard = new AppDashboardPage(page);
    await dashboard.goto();
    await dashboard.open(APPS.systemAdministration);
    await page.locator('a[href*="datamanagement/mergePatients.page"]').click();

    // The page resolves a typed identifier to a patient when the field loses focus (the hidden #patient1 / #patient2 hold the ids)
    await page.locator('#patient1-text').pressSequentially(first.identifier, { delay: 40 });
    await page.locator('#patient1-text').press('Tab');
    await expect(page.locator('#patient1')).not.toHaveValue('');
    await page.locator('#patient2-text').pressSequentially(second.identifier, { delay: 40 });
    await page.locator('#patient2-text').press('Tab');
    await expect(page.locator('#patient2')).not.toHaveValue('');
    await expect(page.locator('#confirm-button')).toBeEnabled();
    await page.locator('#confirm-button').click(); // Continue: the side-by-side comparison

    await page.locator('#first-patient').click(); // keep the left one
    await page.locator('.confirm').click(); // the same button, now "Merge"

    // The merge ends on the registration summary of the surviving patient, whose header lists both identifiers. (The Selenium test looked for an `.icon-ok`
    // element, which the page has hidden in a template whether or not the merge worked.)
    await expect(page).toHaveURL(new RegExp(`registrationSummary\\.page\\?patientId=`));
    await expect(page.locator('.patient-header')).toContainText(first.identifier);
    await expect(page.locator('.patient-header')).toContainText(second.identifier);

    const survivor = await (await api.get(`patient/${first.uuid}?v=custom:(voided,identifiers:(identifier))`)).json();
    expect(survivor.voided).toBe(false);
    expect(survivor.identifiers.map((i: { identifier: string }) => i.identifier)).toEqual(expect.arrayContaining([first.identifier, second.identifier]));
    const merged = await api.get(`patient/${second.uuid}?v=custom:(voided)&includeAll=true`);
    expect((await merged.json()).voided).toBe(true);
  });
});
