import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'Password123!'; // the accounts of apps/api/prisma/seed.ts

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByTestId('auth-login-submit').click();
}

const column = (page: Page, name: string) =>
  page.getByTestId('kanban-column').filter({ has: page.getByRole('heading', { name }) });
const card = (page: Page, title: string) =>
  page.getByTestId('kanban-card').filter({ hasText: title });

/** Opens the seeded board of Acme Corp. */
async function openSprintBoard(page: Page) {
  await page.goto('/acme/projects');
  await page.getByTestId('project-list').getByRole('link', { name: 'Sprint 12' }).click();
  await expect(page.getByTestId('board-title')).toHaveText('Sprint 12');
}

async function addTask(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add task to To Do' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByTestId('add-task-submit').click();
  await expect(card(page, title)).toBeVisible();
}

test('sends visitors to the sign-in page and reports a wrong password', async ({ page }) => {
  await page.goto('/acme');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill('alice@acme.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByTestId('auth-login-submit').click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();
});

test('a new user gets from sign-up to a moved task that survives a reload', async ({ page }) => {
  const unique = `${Date.now()}-${test.info().workerIndex}`;
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Nora New');
  await page.getByLabel('Email').fill(`nora-${unique}@example.com`);
  await page.getByLabel('Password (8 or more characters)').fill(PASSWORD);
  await page.getByLabel('Repeat password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.getByLabel('New workspace').fill(`Nora ${unique}`);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(new RegExp(`/nora-${unique}$`));

  await page.getByRole('link', { name: 'Open projects' }).click();
  await page.getByTestId('project-create').click();
  await page.getByLabel('Name').fill('Launch');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByLabel('Name').fill('Week 1');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByTestId('kanban-column')).toHaveCount(4);

  await addTask(page, 'Write the announcement');
  // The keyboard way of dragging, which is also how it works without a mouse.
  await card(page, 'Write the announcement').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const saved = page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());
  await page.keyboard.press('Space');
  await saved;
  await page.reload();
  await expect(column(page, 'In Progress')).toContainText('Write the announcement');
});

test('changes appear live for others who view the board', async ({ browser }) => {
  const alice = await (await browser.newContext()).newPage();
  const bob = await (await browser.newContext()).newPage();
  await signIn(alice, 'alice@acme.com');
  await expect(alice).toHaveURL(/\/acme$/);
  await openSprintBoard(alice);
  await signIn(bob, 'bob@acme.com');
  await expect(bob).toHaveURL(/\/acme$/);
  await openSprintBoard(bob);
  await expect(alice.getByTestId('presence').getByRole('listitem')).toHaveCount(2);

  const title = `Live ${Date.now()}-${test.info().workerIndex}`;
  await addTask(alice, title);
  await expect(card(bob, title)).toBeVisible();

  await card(bob, title).click();
  const sheet = bob.getByTestId('task-sheet');
  await card(alice, title).click();
  await sheet.getByLabel('Write a comment').pressSequentially('Nice', { delay: 50 });
  await expect(alice.getByText('Bob Martinez is typing…')).toBeVisible();
  await sheet.getByRole('button', { name: 'Send' }).click();
  await expect(alice.getByTestId('task-sheet')).toContainText('Nice');
  // Alice reported the task, so she is notified about the comment.
  await alice.keyboard.press('Escape');
  await expect(alice.getByTestId('notif-badge-count')).toBeVisible();
});

test('finds a task from the search and opens it', async ({ page }) => {
  await signIn(page, 'alice@acme.com');
  await page.getByTestId('search-input').click();
  await page.getByTestId('cmd-palette-input').fill('tenant isolation');
  await page.getByRole('option', { name: /Set up RLS policies/ }).click();
  await expect(page.getByTestId('task-sheet').getByLabel('Title')).toHaveValue(
    'Set up RLS policies for all tables',
  );
});

test('hides what a role may not do', async ({ page }) => {
  await signIn(page, 'diana@startup.com'); // a member of Acme, an admin of Startup
  await expect(page).toHaveURL(/\/(acme|startup)$/);
  await page.goto('/acme');
  await expect(page.getByRole('heading', { name: 'Acme Corp' })).toBeVisible();
  await page.goto('/acme/settings/members');
  await expect(page.getByText('alice@acme.com')).toBeVisible();
  await expect(page.getByText('Invite someone')).toBeHidden();
  await page.goto('/startup/settings/members');
  await expect(page.getByText('Invite someone')).toBeVisible();
});

test('no page is wider than the screen', async ({ page }) => {
  await signIn(page, 'alice@acme.com');
  await expect(page).toHaveURL(/\/acme$/);
  for (const path of [
    '/',
    '/acme',
    '/acme/projects',
    '/acme/settings',
    '/acme/settings/members',
    '/acme/settings/billing',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    const overflow = await page.evaluate(() => {
      // The pages scroll inside <main>, which hides overflow from the document.
      const boxes = [document.documentElement, ...document.querySelectorAll('main')];
      return Math.max(...boxes.map((box) => box.scrollWidth - box.clientWidth));
    });
    expect({ path, overflow }).toEqual({ path, overflow: 0 });
  }
});
