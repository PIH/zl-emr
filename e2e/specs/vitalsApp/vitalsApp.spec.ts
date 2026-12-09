import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID, CHECKIN_ENCOUNTER_TYPE_UUID, VITALS_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { checkIn } from '../../pages/checkin';
import { fillVitals, openVitalsForm, submitVitals } from '../../pages/vitals';
import { encounterSummaries } from '../../pages/visit';
import { expect, test } from '../../core/test';

// Port of CaptureVitalsTest / CaptureVitalsZlCentralTest (checkInAndCaptureVitalsThruVitalsApp): the archivist checks the patient in through the Check-In app, then
// the physician finds the patient in the Capture Vitals app and saves the vitals. The form itself is covered by specs/vitals; this is the two-role path through the
// apps, ending (as the Selenium test did) on the app's search page with a Vitals encounter in the visit the check-in started.
test.describe('capture vitals through the apps', () => {
  test('check-in by the archivist, vitals by the physician @smoke', async ({ api, loginAs, newScenarioPatient }) => {
    const archivist = await loginAs('archivistClerk', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const physician = await loginAs('physician', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
    const patient = await newScenarioPatient();

    await checkIn(archivist.page, patient.identifier);

    await openVitalsForm(physician.page, patient.identifier);
    await fillVitals(physician.page);
    await submitVitals(physician.page);
    await expect(physician.page.locator('#patient-search')).toBeVisible();

    const types = (await encounterSummaries(api, patient.uuid)).map((e) => e.typeUuid).sort();
    expect(types).toEqual([CHECKIN_ENCOUNTER_TYPE_UUID, VITALS_ENCOUNTER_TYPE_UUID].sort());
  });
});
