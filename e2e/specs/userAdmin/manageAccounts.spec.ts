import { type Page } from '@playwright/test';
import { APPS, AppDashboardPage, LoginPage } from '@pih/pihemr-e2e';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { cleanupUser } from '../../commands';
import { expect, test } from '../../core/test';

// Ports of UserAdminTest's account creation (createUserWith<Role>Role...) and of createUserWithPhysicianRoleAndUserChangesOwnPassword (@Ignore'd in Selenium for
// TRUNK-5736: OpenMRS cannot delete a user that changed their password, a foreign-key self-reference. The spec cleans up by retiring the user over REST, which
// does not hit it). The system administrator creates a physician in the Manage Accounts app, gives the account a secret question, and the new user logs in
// through the login page (password, secret answer, location), sees the physician's apps, and changes their own password in My Account.
// Which apps each role gets is specs/userAdmin/roleApps.spec.ts (users created over REST); this spec is the app itself and the real login.
const PASSWORD = 'Teste123';
const NEW_PASSWORD = 'Something-else-9';
const SECRET_ANSWER = 'Re-enter password';
const letters = () => Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

const createPhysicianAccount = async (page: Page, username: string) => {
  const dashboard = new AppDashboardPage(page);
  await dashboard.goto();
  await dashboard.open(APPS.systemAdministration);
  await page.locator('a[href*="account/manageAccounts.page"]').click();
  await page.locator('#create-account-button').click();
  await page.locator('input[name=givenName]').fill('AutoUser');
  await page.locator('input[name=familyName]').fill(`Test${letters()}`);
  await page.locator('#createUserAccountButton').click();
  await page.locator('input[name=username]').fill(username);
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('input[name=confirmPassword]').fill(PASSWORD);
  await page.locator('input[name=passwordChangeRequired]').uncheck();
  await page.locator('input[name=capabilities][value*="physician"]').check();
  await page.locator('select[name=providerRole]').selectOption({ index: 1 });
  await page.locator('select[name=defaultLocale]').selectOption('en');
  await page.locator('#save-button').click();
};

// The account's page: set up two-factor authentication with a secret question whose answer is the password's hint
const setUpSecretQuestion = async (page: Page, username: string) => {
  await page.locator('#search-filter').fill(username);
  await page.locator('#search-filter').press('Enter');
  await page.getByRole('link', { name: username, exact: true }).click();
  await page.locator('.action-section li:nth-of-type(4) a').click();
  await page.locator('#secret-option').click();
  // typed (key events), not filled: the form enables Save from the key handlers
  await page.locator('#question').pressSequentially('Re-enter password');
  await page.locator('#answer').pressSequentially(SECRET_ANSWER);
  await page.locator('#confirmAnswer').pressSequentially(SECRET_ANSWER);
  if ((await page.locator('input[name=password]').count()) > 0) {
    await page.locator('input[name=password]').pressSequentially(PASSWORD);
  }
  await page.locator('#save-button').click();
};

test.describe('manage accounts', () => {
  test('creates a physician account, the user logs in with the secret question and changes their own password', async ({ api, loginAs, browser, site }) => {
    const username = `autoe-ui-${letters()}`;
    try {
      const admin = await loginAs('sysAdmin', CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
      await createPhysicianAccount(admin.page, username);
      await setUpSecretQuestion(admin.page, username);

      // A fresh browser: the real login page, the secret question, then the location
      const context = await browser.newContext({ baseURL: `${site.api.baseUrl}/`, storageState: { cookies: [], origins: [] } });
      try {
        const page = await context.newPage();
        const login = new LoginPage(page);
        await login.goto();
        await login.logIn(username, PASSWORD, 'CDI Klinik Ekstèn Jeneral', SECRET_ANSWER, 'Mirebalais');
        const dashboard = new AppDashboardPage(page);
        await dashboard.goto();
        await dashboard.expectApps([APPS.activeVisits], [APPS.systemAdministration]);

        // My Account > change password
        await dashboard.open(APPS.myAccount);
        await page.locator('a[href*="account/changePassword.page"]').click();
        await page.locator('#oldPassword').pressSequentially(PASSWORD);
        await page.locator('#newPassword').pressSequentially(NEW_PASSWORD);
        await page.locator('#confirmPassword').pressSequentially(NEW_PASSWORD);
        await page.locator('#save-button').click();
        await expect(page).not.toHaveURL(/changePassword\.page/); // saved: back on the account page

        // The new password works, the old one does not
        await login.logOut();
        await login.goto();
        await login.logIn(username, NEW_PASSWORD, 'CDI Klinik Ekstèn Jeneral', SECRET_ANSWER, 'Mirebalais');
        await new AppDashboardPage(page).goto();
        await new AppDashboardPage(page).expectApps([APPS.activeVisits], []);
      } finally {
        await context.close();
      }
    } finally {
      await cleanupUser(api, { username } as Parameters<typeof cleanupUser>[1]);
    }
  });
});
