import type { BrowserContext, Page } from '@playwright/test';
import { test as pihemrTest, type PihemrFixtures, type PihemrWorkerFixtures, type TestPatient, type UserRole, type TestUser } from '@pih/pihemr-e2e';
import { cleanupPatient, cleanupUser, createPatient, createUserWithRole, newLoggedInContext } from '../commands';

// The fixtures (api, createSectionEncounter, createEntryContext, attachDiagnostics, failOnJsError, allowedJsErrors) are implemented once, in pihemr
// (e2e/src/fixtures/test.ts). The site they act on is ZL's: core/site.ts, set in playwright.config.ts (`use: { siteConfig: { getSite } }`).
export { expect } from '@pih/pihemr-e2e';
export type CustomWorkerFixtures = PihemrWorkerFixtures;
export type { EntryContext, SectionEncounter, SectionEncounterOptions } from '@pih/pihemr-e2e';
export { birthdateYearsAgo } from '@pih/pihemr-e2e';

// A synthetic patient (names without digits: the harness's createPatient rule) and the identifier the server issued it.
export interface ScenarioPatient {
  uuid: string;
  identifier: string;
  givenName: string;
  familyName: string;
  // "Family, Given", as the patient search and the dashboards list the name
  name: string;
}

// What a role-based scenario spec gets: a throwaway user of the given role, logged in (its own browser session, so a location change or a logout never
// touches the harness's shared one) at the given login location.
export interface Session {
  page: Page;
  context: BrowserContext;
  user: TestUser;
}

export interface ScenarioFixtures {
  // `loginAs(role, locationUuid)`: creates the user over REST, logs it in at the location, opens a page. User and context are removed after the test.
  loginAs: (role: UserRole, locationUuid: string) => Promise<Session>;
  // `newScenarioPatient(opts)`: a synthetic patient with a family name that is unique to this run, so that a search for it finds only this patient (the
  // server is shared and its lists are global: assert on the patient's own row, never on counts). Voided after the test.
  newScenarioPatient: (opts?: { givenName?: string; gender?: 'M' | 'F'; birthdate?: string }) => Promise<ScenarioPatient>;
}

// Letters only (patient names take no digits), random so that parallel workers and repeated runs never share a name.
const uniqueLetters = (): string => Array.from({ length: 12 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

// Cleanup steps run in reverse order and each runs even when an earlier one fails; failures are collected and thrown, because a silent one leaves test
// users and patients on a shared server.
const runCleanups = async (cleanups: (() => Promise<unknown>)[]) => {
  const errors: unknown[] = [];
  for (const cleanup of cleanups.reverse()) {
    try {
      await cleanup();
    } catch (e) {
      errors.push(e);
    }
  }
  if (errors.length > 0) {
    throw new Error(`cleanup failed (${errors.length}): ${errors.map(String).join('; ')}`);
  }
};

export const test = pihemrTest.extend<ScenarioFixtures>({
  loginAs: async ({ api, site, playwright, browser }, use) => {
    const cleanups: (() => Promise<unknown>)[] = [];
    await use(async (role, locationUuid) => {
      const user = await createUserWithRole(api, role);
      cleanups.push(() => cleanupUser(api, user));
      const context = await newLoggedInContext(playwright, browser, site, user, locationUuid);
      cleanups.push(() => context.close());
      return { page: await context.newPage(), context, user };
    });
    await runCleanups(cleanups);
  },
  newScenarioPatient: async ({ api, site }, use) => {
    const cleanups: (() => Promise<unknown>)[] = [];
    await use(async (opts = {}) => {
      const givenName = opts.givenName ?? 'AutoScenario';
      const familyName = `Z${uniqueLetters()}`;
      const patient: TestPatient = await createPatient(api, site, { givenName, familyName, gender: opts.gender, birthdate: opts.birthdate });
      cleanups.push(() => cleanupPatient(api, patient.uuid));
      const res = await api.get(`patient/${patient.uuid}?v=custom:(identifiers:(identifier))`);
      const identifier: string = (await res.json()).identifiers[0].identifier;
      return { uuid: patient.uuid, identifier, givenName, familyName, name: `${familyName}, ${givenName}` };
    });
    await runCleanups(cleanups);
  },
});

export type CustomTestFixtures = PihemrFixtures & ScenarioFixtures;
