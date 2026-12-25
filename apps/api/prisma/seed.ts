import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'bcryptjs';
import { existsSync } from 'node:fs';
import { setLocal, type Tx } from '../src/common/prisma/prisma.service';
import { PrismaClient } from '../src/generated/prisma/client';
import { indexComment, indexTask } from '../src/modules/ai/search-index';
import { POSITION_GAP } from '../src/modules/task/task.shared';

// Two workspaces for local development. Running it again changes nothing.

const PASSWORD = 'Password123!';

const id = (group: number, n: number) =>
  `${group}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const USERS = {
  alice: { id: id(1, 1), email: 'alice@acme.com', name: 'Alice Johnson' },
  bob: { id: id(1, 2), email: 'bob@acme.com', name: 'Bob Martinez' },
  charlie: { id: id(1, 3), email: 'charlie@startup.com', name: 'Charlie Kim' },
  diana: { id: id(1, 4), email: 'diana@startup.com', name: 'Diana Patel' },
};
type UserKey = keyof typeof USERS;

const COLUMNS = [
  { name: 'To Do', color: '#94a3b8', taskStatus: 'todo' },
  { name: 'In Progress', color: '#3b82f6', taskStatus: 'in_progress' },
  { name: 'In Review', color: '#f59e0b', taskStatus: 'in_review' },
  { name: 'Done', color: '#22c55e', taskStatus: 'done' },
];

interface SeedTask {
  column: number;
  title: string;
  description: string;
  priority: string;
  assignee: UserKey;
  reporter: UserKey;
  labels: string[];
  subtasks?: string[];
  comments?: Array<[UserKey, string]>;
}

interface SeedWorkspace {
  id: string;
  name: string;
  slug: string;
  plan: string;
  members: Array<[UserKey, string]>;
  labels: Record<string, string>;
  projects: Array<{
    name: string;
    description: string;
    color: string;
    board: { name: string; description: string; tasks: SeedTask[] };
  }>;
}

const WORKSPACES: SeedWorkspace[] = [
  {
    id: id(2, 1),
    name: 'Acme Corp',
    slug: 'acme',
    plan: 'pro',
    members: [
      ['alice', 'owner'],
      ['bob', 'admin'],
      ['diana', 'member'],
    ],
    labels: {
      bug: '#EF4444',
      feature: '#3B82F6',
      urgent: '#F59E0B',
      frontend: '#8B5CF6',
      backend: '#10B981',
    },
    projects: [
      {
        name: 'Engineering',
        description: 'Core product development and infrastructure',
        color: '#6d5ce7',
        board: {
          name: 'Sprint 12',
          description: 'Jan 15 - Jan 29',
          tasks: [
            {
              column: 0,
              title: 'Implement user registration flow',
              description:
                'Build the full registration flow including email verification, password strength validation, and welcome email.',
              priority: 'high',
              assignee: 'bob',
              reporter: 'alice',
              labels: ['feature', 'frontend'],
              subtasks: [
                'Create registration form component',
                'Implement email verification endpoint',
                'Design and send welcome email template',
                'Add password strength meter',
              ],
              comments: [
                [
                  'bob',
                  'I started working on the form validation. Using Zod for schema validation on both client and server.',
                ],
                [
                  'alice',
                  'Looks good. Make sure to add rate limiting on the registration endpoint as well.',
                ],
                [
                  'diana',
                  'I can help with the email template. Will have a draft ready by tomorrow.',
                ],
              ],
            },
            {
              column: 0,
              title: 'Fix session timeout not redirecting',
              description:
                'Users report that expired sessions show a blank page instead of redirecting to login.',
              priority: 'urgent',
              assignee: 'bob',
              reporter: 'diana',
              labels: ['bug', 'urgent'],
            },
            {
              column: 1,
              title: 'Set up RLS policies for all tables',
              description:
                'Apply Row-Level Security policies to enforce tenant isolation at the database level.',
              priority: 'high',
              assignee: 'alice',
              reporter: 'alice',
              labels: ['backend'],
            },
            {
              column: 2,
              title: 'Add rate limiting to auth endpoints',
              description:
                'Implement per-IP rate limiting on login, register, and magic link endpoints to prevent brute force attacks.',
              priority: 'medium',
              assignee: 'diana',
              reporter: 'bob',
              labels: ['backend'],
            },
            {
              column: 3,
              title: 'Configure CI pipeline with GitHub Actions',
              description: 'Set up lint, typecheck, unit test, integration test, and build jobs.',
              priority: 'medium',
              assignee: 'alice',
              reporter: 'alice',
              labels: ['backend'],
            },
          ],
        },
      },
      {
        name: 'Marketing',
        description: 'Marketing campaigns and content',
        color: '#e17055',
        board: { name: 'Q1 Campaign', description: 'Q1 2025 marketing campaigns', tasks: [] },
      },
    ],
  },
  {
    id: id(2, 2),
    name: 'Startup Inc',
    slug: 'startup',
    plan: 'free',
    members: [
      ['charlie', 'owner'],
      ['diana', 'admin'],
    ],
    labels: { bug: '#EF4444', feature: '#3B82F6', design: '#EC4899' },
    projects: [
      {
        name: 'MVP Build',
        description: 'Building the minimum viable product',
        color: '#00b894',
        board: {
          name: 'Product Backlog',
          description: 'All MVP features',
          tasks: [
            {
              column: 0,
              title: 'Design onboarding wizard',
              description:
                'Create a 3-step onboarding flow: create workspace, invite team, create first board.',
              priority: 'high',
              assignee: 'diana',
              reporter: 'charlie',
              labels: ['design', 'feature'],
              comments: [
                [
                  'diana',
                  'Sharing the Figma link for the onboarding flow: https://figma.com/file/example',
                ],
                [
                  'charlie',
                  'Thanks! I will review the designs and start on the implementation this week.',
                ],
              ],
            },
            {
              column: 0,
              title: 'Build board kanban view',
              description: 'Implement drag-and-drop kanban board with columns and task cards.',
              priority: 'high',
              assignee: 'charlie',
              reporter: 'charlie',
              labels: ['feature'],
            },
            {
              column: 1,
              title: 'Implement Stripe billing integration',
              description: 'Set up Stripe checkout, webhook handlers, and subscription management.',
              priority: 'medium',
              assignee: 'charlie',
              reporter: 'charlie',
              labels: ['feature'],
            },
          ],
        },
      },
      {
        name: 'Growth',
        description: 'User acquisition and retention initiatives',
        color: '#fdcb6e',
        board: {
          name: 'Growth Experiments',
          description: 'A/B tests and growth hacks',
          tasks: [],
        },
      },
    ],
  },
];

async function seedWorkspace(tx: Tx, seed: SeedWorkspace): Promise<void> {
  const workspaceId = seed.id;
  await setLocal(tx, 'app.workspace_id', workspaceId);
  if (await tx.workspace.findUnique({ where: { id: workspaceId } })) return;

  await tx.workspace.create({
    data: { id: workspaceId, name: seed.name, slug: seed.slug, plan: seed.plan },
  });
  await tx.workspaceMember.createMany({
    data: seed.members.map(([user, role]) => ({ workspaceId, userId: USERS[user].id, role })),
  });
  const labels = await tx.label.createManyAndReturn({
    data: Object.entries(seed.labels).map(([name, color]) => ({ workspaceId, name, color })),
  });

  const ownerId = USERS[seed.members[0]![0]].id;
  for (const { board: seedBoard, ...fields } of seed.projects) {
    const project = await tx.project.create({ data: { workspaceId, ownerId, ...fields } });
    const board = await tx.board.create({
      data: {
        workspaceId,
        projectId: project.id,
        name: seedBoard.name,
        description: seedBoard.description,
      },
    });
    const columns = await tx.column.createManyAndReturn({
      data: COLUMNS.map((column, i) => ({
        workspaceId,
        boardId: board.id,
        position: (i + 1) * POSITION_GAP,
        ...column,
      })),
    });
    for (const [i, seedTask] of seedBoard.tasks.entries()) {
      const column = columns.find((c) => c.name === COLUMNS[seedTask.column]!.name)!;
      const task = await tx.task.create({
        data: {
          workspaceId,
          projectId: project.id,
          boardId: board.id,
          columnId: column.id,
          title: seedTask.title,
          description: seedTask.description,
          priority: seedTask.priority,
          status: column.taskStatus!,
          completedAt: column.taskStatus === 'done' ? new Date() : null,
          position: (i + 1) * POSITION_GAP,
          assigneeId: USERS[seedTask.assignee].id,
          reporterId: USERS[seedTask.reporter].id,
        },
      });
      await indexTask(tx, task);
      await tx.taskLabel.createMany({
        data: labels
          .filter((l) => seedTask.labels.includes(l.name))
          .map((l) => ({ workspaceId, taskId: task.id, labelId: l.id })),
      });
      await tx.subtask.createMany({
        data: (seedTask.subtasks ?? []).map((title, n) => ({
          workspaceId,
          taskId: task.id,
          title,
          completed: n === 0,
          position: (n + 1) * POSITION_GAP,
        })),
      });
      for (const [author, content] of seedTask.comments ?? []) {
        const comment = await tx.comment.create({
          data: { workspaceId, taskId: task.id, authorId: USERS[author].id, content },
        });
        await indexComment(tx, workspaceId, comment, task);
      }
    }
  }
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The seed creates accounts with a public password: never run it in production');
  }
  const envFile = `${__dirname}/../../../.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const connectionString = process.env.DATABASE_ADMIN_URL;
  if (!connectionString) throw new Error('DATABASE_ADMIN_URL is required');

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const passwordHash = await hash(PASSWORD, 12);
    await prisma.user.createMany({
      data: Object.values(USERS).map((u) => ({ ...u, passwordHash, emailVerified: true })),
      skipDuplicates: true,
    });
    for (const seed of WORKSPACES) {
      await prisma.$transaction((tx) => seedWorkspace(tx, seed), { timeout: 30_000 });
    }
    console.log(`Seeded. Sign in as ${USERS.alice.email} with ${PASSWORD}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
