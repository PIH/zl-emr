import { APPS, AppDashboardPage } from '@pih/pihemr-e2e';
import { SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { startVisit } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Port of ActiveVisitsTest: a patient shows in the Active Visits app once a visit has started. The list is global on a shared server, so the assertions are about
// the row of this run's patient only.
test.describe('active visits', () => {
  test('lists a patient after a visit is started @smoke', async ({ loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    const dashboard = new AppDashboardPage(page);
    const row = page.locator('#activeVisitsTable tr', { hasText: patient.identifier });

    await dashboard.goto();
    await dashboard.open(APPS.activeVisits);
    await expect(page.locator('#activeVisitsTable')).toBeVisible();
    await expect(row).toHaveCount(0);

    await startVisit(page, patient.uuid);

    await dashboard.goto();
    await dashboard.open(APPS.activeVisits);
    await expect(row).toBeVisible();
    await expect(row).toContainText(patient.name);
  });
});
