import { type APIRequestContext, type Page } from '@playwright/test';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID, SAL_GASON_LOCATION_UUID } from '../../core/constants';
import { FORM_ACTIONS, addPastVisit, encounterSummaries, openVisitAction, startVisit } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Ports of RadiologyOrdersTest: the physician orders two X-ray studies from the visit page ("Order X-Ray", radiologyapp), in an active visit and (as the system
// administrator) in a past one. The Selenium test asserted one "Radiology Order" encounter; the spec also counts the orders it placed.
const orderXRay = async (page: Page) => {
  await page.locator('textarea[name=clinicalHistory]').fill('Lorem ipsum dolor sit amet, consectetur adipiscing elit.');
  for (const [search, study] of [
    ['hip', 'Hip - Left (X-ray)'],
    ['humer', 'Humerus - Left (X-ray)'],
  ]) {
    await page.locator('#study-search').fill(search);
    await page.locator('ul.ui-autocomplete:visible li', { hasText: study }).first().click();
  }
  await expect(page.locator('#next')).toBeEnabled();
  await page.locator('#next').click();
};

const radiologyOrders = async (api: APIRequestContext, patientUuid: string): Promise<number> => {
  const res = await api.get(`order?patient=${patientUuid}&v=custom:(uuid,orderType:(name))&limit=50`);
  expect(res.ok(), `get orders: ${res.status()}`).toBeTruthy();
  return (await res.json()).results.length;
};

test.describe('radiology orders', () => {
  test('orders two X-ray studies in an active visit @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('physician', SAL_GASON_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await startVisit(page, patient.uuid);
    await openVisitAction(page, FORM_ACTIONS.orderXRay);
    await orderXRay(page);

    await expect.poll(async () => (await encounterSummaries(api, patient.uuid)).map((e) => e.type)).toEqual(['Radiology Order']);
    expect(await radiologyOrders(api, patient.uuid)).toBe(2);
  });

  test('orders two X-ray studies in a past visit as the administrator', async ({ api, loginAs, newScenarioPatient }) => {
    const { page } = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();
    await addPastVisit(page, patient.uuid);
    await openVisitAction(page, FORM_ACTIONS.orderXRay);
    await orderXRay(page);

    await expect.poll(async () => (await encounterSummaries(api, patient.uuid)).map((e) => e.type)).toEqual(['Radiology Order']);
    expect(await radiologyOrders(api, patient.uuid)).toBe(2);
  });
});
