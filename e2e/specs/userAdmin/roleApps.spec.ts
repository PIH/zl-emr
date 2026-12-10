import { APPS, AppDashboardPage, type UserRole } from '@pih/pihemr-e2e';
import { cleanupUser, createUserWithRole, newLoggedInContext, type TestUser } from '../../commands';
import { CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID } from '../../core/constants';
import { expect, test } from '../../core/test';

// Port of UserAdminTest (createUserWith<Role>Role...): which apps the home page offers to a user of each role. The Selenium tests created the user through the Manage
// Accounts app and then logged in; here the user is created over REST (createUserWithRole), and specs/userAdmin/manageAccounts.spec.ts covers the app itself.
// "scheduling" is not checked: appointment scheduling was removed (a02ba0b).
const EXPECTED: Record<string, { role: UserRole; present: string[]; absent: string[] }> = {
  physician: {
    role: 'physician',
    present: [APPS.activeVisits, APPS.captureVitals, APPS.awaitingAdmission, APPS.inpatients],
    absent: [APPS.systemAdministration, APPS.patientRegistration, APPS.reports, APPS.checkIn, APPS.legacyAdmin],
  },
  archivistClerk: {
    role: 'archivistClerk',
    present: [APPS.patientRegistration, APPS.checkIn, APPS.reports],
    absent: [APPS.captureVitals, APPS.activeVisits, APPS.systemAdministration, APPS.legacyAdmin, APPS.awaitingAdmission, APPS.inpatients],
  },
  scheduleManager: {
    role: 'scheduleManager',
    present: [APPS.activeVisits, APPS.awaitingAdmission, APPS.inpatients, APPS.patientRegistration, APPS.reports],
    absent: [APPS.checkIn, APPS.captureVitals, APPS.systemAdministration, APPS.legacyAdmin],
  },
  sysAdmin: {
    role: 'sysAdmin',
    present: [APPS.activeVisits, APPS.systemAdministration, APPS.reports, APPS.inpatients, APPS.patientRegistration, APPS.checkIn, APPS.captureVitals],
    absent: [APPS.legacyAdmin],
  },
};

test.describe('user roles: the apps each role is offered', () => {
  for (const [name, expected] of Object.entries(EXPECTED)) {
    test(`${name} @smoke`, async ({ loginAs }) => {
      const { page } = await loginAs(expected.role, CDI_KLINIK_EKSTEN_JENERAL_LOCATION_UUID);
      const dashboard = new AppDashboardPage(page);
      await dashboard.goto();
      await dashboard.expectApps(expected.present, expected.absent);
    });
  }
});
