import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Seeded demo accounts (see backend/database/seeders/DatabaseSeeder.php). Local test data only.
const PASSWORD = 'password123';
const API = process.env.E2E_API_URL ?? 'http://localhost:8000';

async function signIn(page: Page, id: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('ID number').fill(id);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** First sign-in shows the privacy notice; acknowledge it if asked. */
async function passPrivacy(page: Page) {
  const notice = page.getByRole('heading', { name: 'Privacy notice', level: 1 });
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(notice.or(nav)).toBeVisible();
  if (await notice.isVisible()) {
    await page.getByLabel('I have read and understood this privacy notice.').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(nav).toBeVisible();
  }
}

/** Signs in to the API directly (cookie session) for setup steps; returns fresh headers per call. */
async function apiSession(request: APIRequestContext, id: string) {
  const site = { Origin: 'http://localhost:5173', Referer: 'http://localhost:5173/' };
  const headers = async () => ({
    ...site, Accept: 'application/json',
    'X-XSRF-TOKEN': decodeURIComponent((await request.storageState()).cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''),
  });
  await request.get(`${API}/sanctum/csrf-cookie`, { headers: site });
  const res = await request.post(`${API}/api/v1/auth/login`, { headers: await headers(), data: { id_number: id, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return headers;
}

test('a student signs in, acknowledges the privacy notice and sees weighted grades', async ({ page }) => {
  await signIn(page, '2026-00007');
  await passPrivacy(page);
  await page.getByRole('link', { name: 'My grades' }).click();
  await expect(page.getByRole('heading', { name: 'My grades' })).toBeVisible();
  await expect(page.getByText(/Current grade:/).first()).toBeVisible();
  await expect(page.getByText('Lab 1: ER diagram').first()).toBeVisible();
});

test('a student submits an assignment and the server records the time', async ({ page }) => {
  await signIn(page, '2026-00004');
  await passPrivacy(page);
  await page.goto('/courses');
  await page.getByRole('link', { name: /IT 221/ }).first().click();
  await page.getByRole('tab', { name: 'Assignments' }).click();
  await page.getByRole('link', { name: 'Lab 2: Normalization' }).click();
  await page.getByLabel(/Files \(up to/).setInputFiles({ name: 'lab2.txt', mimeType: 'text/plain', buffer: Buffer.from('3NF answer') });
  await page.getByRole('button', { name: /^(Submit|Resubmit)$/ }).click();
  await expect(page.getByText('Submitted. Your submission time was recorded by the server.')).toBeVisible();
  await expect(page.getByText(/Submitted .* \(server time\)/)).toBeVisible();
  await expect(page.getByRole('link', { name: /lab2\.txt/ })).toBeVisible();
});

test('three wrong passwords lock the account; an admin can unlock it (acceptance 1)', async ({ page, playwright }) => {
  const id = '2026-00059';
  for (let i = 0; i < 3; i++) {
    await signIn(page, id, `wrong-${i}`);
    await expect(page.getByRole('alert').or(page.getByRole('status')).first()).toBeVisible();
  }
  await signIn(page, id);
  await expect(page.getByText(/Too many failed attempts/)).toBeVisible();

  const admin = await playwright.request.newContext();
  const headers = await apiSession(admin, 'ADMIN-001');
  const version = (await (await admin.get(`${API}/api/v1/privacy`)).json()).version;
  expect((await admin.post(`${API}/api/v1/privacy/acknowledge`, { headers: await headers(), data: { version } })).ok()).toBeTruthy();
  const users = await (await admin.get(`${API}/api/v1/admin/users?q=${id}`, { headers: await headers() })).json();
  const unlock = await admin.post(`${API}/api/v1/admin/users/${users.data[0].id}/unlock`, { headers: await headers() });
  expect(unlock.ok()).toBeTruthy();
  await admin.dispose();

  await signIn(page, id);
  await page.waitForURL((u) => u.pathname !== '/login');
});

test('the teacher sees the gradebook with category weights', async ({ page }) => {
  await signIn(page, 'T-0001');
  await passPrivacy(page);
  await page.goto('/courses');
  await page.getByRole('link', { name: /IT 221/ }).first().click();
  await page.getByRole('tab', { name: 'Gradebook' }).click();
  await expect(page.getByText('Quizzes 30% · Laboratory 50% · Attendance 20%')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
});
