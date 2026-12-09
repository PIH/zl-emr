import { AppDashboardPage } from '@pih/pihemr-e2e';
import { KLINIK_EKSTEN_LOCATION_UUID } from '../../core/constants';
import { expect, test } from '../../core/test';

// Port of HeaderTest.shouldChangeLocation: the location in the header opens the "Choose login location" page, and choosing a location there puts it in the
// header. The Selenium test picked the 5th entry of a menu; the header is now a link to pihapps/loginLocation.page, so the spec picks "Sal Gason". The user is
// a throwaway one with its own login: the session location belongs to the session, and the shared harness session must keep its location.
test.describe('header', () => {
  test('changes the session location @smoke', async ({ loginAs }) => {
    const { page } = await loginAs('physician', KLINIK_EKSTEN_LOCATION_UUID);
    await new AppDashboardPage(page).goto();
    const locationLink = page.locator('a[href$="pihapps/loginLocation.page"]');
    await expect(locationLink).not.toContainText('Sal Gason');

    await locationLink.click();
    await page
      .getByRole('listitem')
      .filter({ hasText: /^Sal Gason$/ })
      .click();

    await expect(locationLink).toContainText('Sal Gason');
  });
});
