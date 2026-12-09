import { type Page } from '@playwright/test';
import { APPS, AppDashboardPage } from '@pih/pihemr-e2e';
import { expect } from '../core/test';

// The archivist's path through the Check-In app, shared by the specs that start with a check-in (specs/checkin/checkinApp.spec.ts, the visit note specs).

// Home page, the Check-In app, search by the identifier, the patient's "Check-in" action: the check-in form, in the Simple UI.
export const openCheckInForm = async (page: Page, identifier: string) => {
  const dashboard = new AppDashboardPage(page);
  await dashboard.goto();
  await dashboard.open(APPS.checkIn);
  await page.locator('#patient-search').fill(identifier);
  await page.locator('#patient-search').press('Enter');
  await page.locator('[id="pih.checkin.registrationAction"]').click();
  await expect(page.locator('#save-form')).toBeVisible();
};

// The Simple UI shows one question at a time: 0 details, 1 type of visit, 2 amount, 3 receipt number (4 wristband, when the site has a printer).
export const goToQuestion = async (page: Page, index: number) => {
  await page.locator('li.question-legend').nth(index).click();
};

export const visitTypeBoxes = (page: Page) => page.locator('#type-of-visit-question input[type=checkbox]');

export const answerCheckIn = async (page: Page, visitTypeIndex: number) => {
  await goToQuestion(page, 1);
  await visitTypeBoxes(page).nth(visitTypeIndex).check();
  await goToQuestion(page, 2);
  await page.locator('#paymentAmount input').fill('100');
  await goToQuestion(page, 3);
  await page.locator('#receiptNumber input').fill('12345');
  // Where the session location has a wristband printer the form asks "Print Wristband", defaulting to Yes, and a failed print blocks the save. Answer No.
  if ((await page.locator('#print-wristband').count()) > 0) {
    await goToQuestion(page, 4);
    await page.locator('#print-wristband').selectOption('false');
  }
};

// The whole check-in: open the form, answer it, confirm. Leaves the browser at the app's patient search.
export const checkIn = async (page: Page, identifier: string, visitTypeIndex = 0) => {
  await openCheckInForm(page, identifier);
  await answerCheckIn(page, visitTypeIndex);
  await page.locator('#save-form').click();
  await page.locator('button.submitButton:visible').click();
  await expect(page.locator('#patient-search')).toBeVisible();
};
