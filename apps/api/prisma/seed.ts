import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// Deterministic IDs for reproducible seed data
// ---------------------------------------------------------------------------

const IDS = {
  // Users
  alice: '10000000-0000-0000-0000-000000000001',
  bob: '10000000-0000-0000-0000-000000000002',
  charlie: '10000000-0000-0000-0000-000000000003',
  diana: '10000000-0000-0000-0000-000000000004',

  // Workspaces
  acme: '20000000-0000-0000-0000-000000000001',
  startup: '20000000-0000-0000-0000-000000000002',

  // Projects - Acme
  acmeEngineering: '30000000-0000-0000-0000-000000000001',
  acmeMarketing: '30000000-0000-0000-0000-000000000002',

  // Projects - Startup
  startupMvp: '30000000-0000-0000-0000-000000000003',
  startupGrowth: '30000000-0000-0000-0000-000000000004',

  // Boards
  acmeSprintBoard: '40000000-0000-0000-0000-000000000001',
  acmeCampaignBoard: '40000000-0000-0000-0000-000000000002',
  startupProductBoard: '40000000-0000-0000-0000-000000000003',
  startupGrowthBoard: '40000000-0000-0000-0000-000000000004',

  // Labels - Acme
  acmeBug: '50000000-0000-0000-0000-000000000001',
  acmeFeature: '50000000-0000-0000-0000-000000000002',
  acmeUrgent: '50000000-0000-0000-0000-000000000003',
  acmeFrontend: '50000000-0000-0000-0000-000000000004',
  acmeBackend: '50000000-0000-0000-0000-000000000005',

  // Labels - Startup
  startupBug: '50000000-0000-0000-0000-000000000006',
  startupFeature: '50000000-0000-0000-0000-000000000007',
  startupDesign: '50000000-0000-0000-0000-000000000008',
};

// Pre-computed bcrypt hash for 'Password123!' with cost factor 10
const PASSWORD_HASH = '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36XQxze1C9mIoF3E.Xq.YGe';

async function main() {
  console.log('Seeding database...');

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------

  console.log('Creating users...');

  const alice = await prisma.user.upsert({
    where: { id: IDS.alice },
    update: {},
    create: {
      id: IDS.alice,
      email: 'alice@acme.com',
      name: 'Alice Johnson',
      passwordHash: PASSWORD_HASH,
      avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=alice',
      emailVerified: true,
    },
  });

  const bob = await prisma.user.upsert({
    where: { id: IDS.bob },
    update: {},
    create: {
      id: IDS.bob,
      email: 'bob@acme.com',
      name: 'Bob Martinez',
      passwordHash: PASSWORD_HASH,
      avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=bob',
      emailVerified: true,
    },
  });

  const charlie = await prisma.user.upsert({
    where: { id: IDS.charlie },
    update: {},
    create: {
      id: IDS.charlie,
      email: 'charlie@startup.com',
      name: 'Charlie Kim',
      passwordHash: PASSWORD_HASH,
      avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=charlie',
      emailVerified: true,
    },
  });

  const diana = await prisma.user.upsert({
    where: { id: IDS.diana },
    update: {},
    create: {
      id: IDS.diana,
      email: 'diana@startup.com',
      name: 'Diana Patel',
      passwordHash: PASSWORD_HASH,
      avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=diana',
      emailVerified: true,
    },
  });

  // -------------------------------------------------------------------------
  // Workspaces
  // -------------------------------------------------------------------------

  console.log('Creating workspaces...');

  const acme = await prisma.workspace.upsert({
    where: { id: IDS.acme },
    update: {},
    create: {
      id: IDS.acme,
      name: 'Acme Corp',
      slug: 'acme',
      ownerId: alice.id,
      settings: {
        defaultBoardColumns: ['To Do', 'In Progress', 'Review', 'Done'],
        timezone: 'America/New_York',
      },
    },
  });

  const startup = await prisma.workspace.upsert({
    where: { id: IDS.startup },
    update: {},
    create: {
      id: IDS.startup,
      name: 'Startup Inc',
      slug: 'startup',
      ownerId: charlie.id,
      settings: {
        defaultBoardColumns: ['To Do', 'In Progress', 'Review', 'Done'],
        timezone: 'America/Los_Angeles',
      },
    },
  });

  // -------------------------------------------------------------------------
  // Workspace Members
  // -------------------------------------------------------------------------

  console.log('Creating workspace members...');

  // Acme Corp members
  const acmeMembers = [
    { workspaceId: acme.id, userId: alice.id, role: 'owner' },
    { workspaceId: acme.id, userId: bob.id, role: 'admin' },
    { workspaceId: acme.id, userId: diana.id, role: 'member' },
  ];

  // Startup Inc members
  const startupMembers = [
    { workspaceId: startup.id, userId: charlie.id, role: 'owner' },
    { workspaceId: startup.id, userId: diana.id, role: 'admin' },
    { workspaceId: startup.id, userId: bob.id, role: 'viewer' },
  ];

  for (const member of [...acmeMembers, ...startupMembers]) {
    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: member.workspaceId,
          userId: member.userId,
        },
      },
      update: {},
      create: member,
    });
  }

  // -------------------------------------------------------------------------
  // Subscriptions & Entitlements
  // -------------------------------------------------------------------------

  console.log('Creating subscriptions...');

  await prisma.subscription.upsert({
    where: { workspaceId: acme.id },
    update: {},
    create: {
      workspaceId: acme.id,
      stripeCustomerId: 'cus_acme_seed_001',
      stripeSubscriptionId: 'sub_acme_seed_001',
      plan: 'pro',
      status: 'active',
      seatCount: 10,
      currentPeriodStart: new Date('2025-01-01T00:00:00Z'),
      currentPeriodEnd: new Date('2025-02-01T00:00:00Z'),
    },
  });

  await prisma.subscription.upsert({
    where: { workspaceId: startup.id },
    update: {},
    create: {
      workspaceId: startup.id,
      stripeCustomerId: 'cus_startup_seed_001',
      plan: 'free',
      status: 'active',
      seatCount: 3,
    },
  });

  await prisma.entitlement.upsert({
    where: { workspaceId: acme.id },
    update: {},
    create: {
      workspaceId: acme.id,
      plan: 'pro',
      taskLimit: 10000,
      memberLimit: 25,
      aiQueryLimit: 500,
      storageLimitBytes: 10737418240,
      features: { customFields: true, timeTracking: true, automations: true },
    },
  });

  await prisma.entitlement.upsert({
    where: { workspaceId: startup.id },
    update: {},
    create: {
      workspaceId: startup.id,
      plan: 'free',
      taskLimit: 100,
      memberLimit: 3,
      aiQueryLimit: 10,
      storageLimitBytes: 104857600,
      features: {},
    },
  });

  // -------------------------------------------------------------------------
  // Labels
  // -------------------------------------------------------------------------

  console.log('Creating labels...');

  const acmeLabels = [
    { id: IDS.acmeBug, workspaceId: acme.id, name: 'bug', color: '#EF4444' },
    { id: IDS.acmeFeature, workspaceId: acme.id, name: 'feature', color: '#3B82F6' },
    { id: IDS.acmeUrgent, workspaceId: acme.id, name: 'urgent', color: '#F59E0B' },
    { id: IDS.acmeFrontend, workspaceId: acme.id, name: 'frontend', color: '#8B5CF6' },
    { id: IDS.acmeBackend, workspaceId: acme.id, name: 'backend', color: '#10B981' },
  ];

  const startupLabels = [
    { id: IDS.startupBug, workspaceId: startup.id, name: 'bug', color: '#EF4444' },
    { id: IDS.startupFeature, workspaceId: startup.id, name: 'feature', color: '#3B82F6' },
    { id: IDS.startupDesign, workspaceId: startup.id, name: 'design', color: '#EC4899' },
  ];

  for (const label of [...acmeLabels, ...startupLabels]) {
    await prisma.label.upsert({
      where: { workspaceId_name: { workspaceId: label.workspaceId, name: label.name } },
      update: {},
      create: label,
    });
  }

  // -------------------------------------------------------------------------
  // Projects
  // -------------------------------------------------------------------------

  console.log('Creating projects...');

  await prisma.project.upsert({
    where: { id: IDS.acmeEngineering },
    update: {},
    create: {
      id: IDS.acmeEngineering,
      workspaceId: acme.id,
      name: 'Engineering',
      description: 'Core product development and infrastructure',
      color: '#3B82F6',
      createdBy: alice.id,
    },
  });

  await prisma.project.upsert({
    where: { id: IDS.acmeMarketing },
    update: {},
    create: {
      id: IDS.acmeMarketing,
      workspaceId: acme.id,
      name: 'Marketing',
      description: 'Marketing campaigns and content',
      color: '#EC4899',
      createdBy: alice.id,
    },
  });

  await prisma.project.upsert({
    where: { id: IDS.startupMvp },
    update: {},
    create: {
      id: IDS.startupMvp,
      workspaceId: startup.id,
      name: 'MVP Build',
      description: 'Building the minimum viable product',
      color: '#10B981',
      createdBy: charlie.id,
    },
  });

  await prisma.project.upsert({
    where: { id: IDS.startupGrowth },
    update: {},
    create: {
      id: IDS.startupGrowth,
      workspaceId: startup.id,
      name: 'Growth',
      description: 'User acquisition and retention initiatives',
      color: '#F59E0B',
      createdBy: charlie.id,
    },
  });

  // -------------------------------------------------------------------------
  // Boards and Columns
  // -------------------------------------------------------------------------

  console.log('Creating boards and columns...');

  const columnNames = ['To Do', 'In Progress', 'Review', 'Done'];

  const boards = [
    { id: IDS.acmeSprintBoard, workspaceId: acme.id, projectId: IDS.acmeEngineering, name: 'Sprint 12', description: 'Jan 15 - Jan 29', createdBy: alice.id },
    { id: IDS.acmeCampaignBoard, workspaceId: acme.id, projectId: IDS.acmeMarketing, name: 'Q1 Campaign', description: 'Q1 2025 marketing campaigns', createdBy: bob.id },
    { id: IDS.startupProductBoard, workspaceId: startup.id, projectId: IDS.startupMvp, name: 'Product Backlog', description: 'All MVP features', createdBy: charlie.id },
    { id: IDS.startupGrowthBoard, workspaceId: startup.id, projectId: IDS.startupGrowth, name: 'Growth Experiments', description: 'A/B tests and growth hacks', createdBy: diana.id },
  ];

  for (const board of boards) {
    await prisma.board.upsert({
      where: { id: board.id },
      update: {},
      create: board,
    });

    for (let i = 0; i < columnNames.length; i++) {
      const colId = randomUUID();
      await prisma.column.upsert({
        where: { id: colId },
        update: {},
        create: {
          id: colId,
          workspaceId: board.workspaceId,
          boardId: board.id,
          name: columnNames[i],
          position: i,
        },
      });
    }
  }

  // -------------------------------------------------------------------------
  // Tasks
  // -------------------------------------------------------------------------

  console.log('Creating tasks...');

  // Get columns for Acme Sprint Board
  const acmeSprintColumns = await prisma.column.findMany({
    where: { boardId: IDS.acmeSprintBoard },
    orderBy: { position: 'asc' },
  });

  const acmeTasks = [
    {
      workspaceId: acme.id, boardId: IDS.acmeSprintBoard, columnId: acmeSprintColumns[0].id,
      projectId: IDS.acmeEngineering, title: 'Implement user registration flow',
      description: 'Build the full registration flow including email verification, password strength validation, and welcome email.',
      priority: 'high', assigneeId: bob.id, reporterId: alice.id, position: 0,
      labels: [IDS.acmeFeature, IDS.acmeFrontend],
    },
    {
      workspaceId: acme.id, boardId: IDS.acmeSprintBoard, columnId: acmeSprintColumns[0].id,
      projectId: IDS.acmeEngineering, title: 'Fix session timeout not redirecting',
      description: 'Users report that expired sessions show a blank page instead of redirecting to login.',
      priority: 'urgent', assigneeId: bob.id, reporterId: diana.id, position: 1,
      labels: [IDS.acmeBug, IDS.acmeFrontend],
    },
    {
      workspaceId: acme.id, boardId: IDS.acmeSprintBoard, columnId: acmeSprintColumns[1].id,
      projectId: IDS.acmeEngineering, title: 'Set up RLS policies for all tables',
      description: 'Apply Row-Level Security policies to enforce tenant isolation at the database level.',
      priority: 'high', assigneeId: alice.id, reporterId: alice.id, position: 0,
      labels: [IDS.acmeFeature, IDS.acmeBackend],
    },
    {
      workspaceId: acme.id, boardId: IDS.acmeSprintBoard, columnId: acmeSprintColumns[2].id,
      projectId: IDS.acmeEngineering, title: 'Add rate limiting to auth endpoints',
      description: 'Implement per-IP rate limiting on login, register, and magic link endpoints to prevent brute force attacks.',
      priority: 'medium', assigneeId: diana.id, reporterId: bob.id, position: 0,
      labels: [IDS.acmeBackend],
    },
    {
      workspaceId: acme.id, boardId: IDS.acmeSprintBoard, columnId: acmeSprintColumns[3].id,
      projectId: IDS.acmeEngineering, title: 'Configure CI pipeline with GitHub Actions',
      description: 'Set up lint, typecheck, unit test, integration test, and build jobs.',
      priority: 'medium', assigneeId: alice.id, reporterId: alice.id, position: 0,
      labels: [IDS.acmeBackend],
    },
  ];

  // Get columns for Startup Product Board
  const startupProductColumns = await prisma.column.findMany({
    where: { boardId: IDS.startupProductBoard },
    orderBy: { position: 'asc' },
  });

  const startupTasks = [
    {
      workspaceId: startup.id, boardId: IDS.startupProductBoard, columnId: startupProductColumns[0].id,
      projectId: IDS.startupMvp, title: 'Design onboarding wizard',
      description: 'Create a 3-step onboarding flow: create workspace, invite team, create first board.',
      priority: 'high', assigneeId: diana.id, reporterId: charlie.id, position: 0,
      labels: [IDS.startupFeature, IDS.startupDesign],
    },
    {
      workspaceId: startup.id, boardId: IDS.startupProductBoard, columnId: startupProductColumns[0].id,
      projectId: IDS.startupMvp, title: 'Build board kanban view',
      description: 'Implement drag-and-drop kanban board with columns and task cards.',
      priority: 'high', assigneeId: charlie.id, reporterId: charlie.id, position: 1,
      labels: [IDS.startupFeature],
    },
    {
      workspaceId: startup.id, boardId: IDS.startupProductBoard, columnId: startupProductColumns[1].id,
      projectId: IDS.startupMvp, title: 'Implement Stripe billing integration',
      description: 'Set up Stripe checkout, webhook handlers, and subscription management.',
      priority: 'medium', assigneeId: charlie.id, reporterId: charlie.id, position: 0,
      labels: [IDS.startupFeature],
    },
  ];

  for (const taskData of [...acmeTasks, ...startupTasks]) {
    const { labels, ...task } = taskData;
    const taskId = randomUUID();

    await prisma.task.create({
      data: {
        id: taskId,
        ...task,
      },
    });

    // Attach labels
    if (labels && labels.length > 0) {
      for (const labelId of labels) {
        await prisma.taskLabel.create({
          data: {
            workspaceId: task.workspaceId,
            taskId,
            labelId,
          },
        });
      }
    }

    // Create subtasks for the first task
    if (task.title === 'Implement user registration flow') {
      const subtasks = [
        'Create registration form component',
        'Implement email verification endpoint',
        'Design and send welcome email template',
        'Add password strength meter',
      ];
      for (let i = 0; i < subtasks.length; i++) {
        await prisma.subtask.create({
          data: {
            workspaceId: task.workspaceId,
            taskId,
            title: subtasks[i],
            position: i,
            completed: i < 2, // First two are done
            completedBy: i < 2 ? bob.id : undefined,
            completedAt: i < 2 ? new Date() : undefined,
          },
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Comments
  // -------------------------------------------------------------------------

  console.log('Creating comments...');

  const acmeTaskIds = await prisma.task.findMany({
    where: { workspaceId: acme.id },
    select: { id: true, title: true },
    take: 2,
  });

  if (acmeTaskIds.length > 0) {
    await prisma.comment.create({
      data: {
        workspaceId: acme.id,
        taskId: acmeTaskIds[0].id,
        authorId: alice.id,
        content: 'I started working on the form validation. Using Zod for schema validation on both client and server.',
        mentions: [],
      },
    });

    await prisma.comment.create({
      data: {
        workspaceId: acme.id,
        taskId: acmeTaskIds[0].id,
        authorId: bob.id,
        content: 'Looks good. Make sure to add rate limiting on the registration endpoint as well.',
        mentions: [alice.id],
      },
    });

    await prisma.comment.create({
      data: {
        workspaceId: acme.id,
        taskId: acmeTaskIds[0].id,
        authorId: diana.id,
        content: 'I can help with the email template. Will have a draft ready by tomorrow.',
        mentions: [],
      },
    });
  }

  const startupTaskIds = await prisma.task.findMany({
    where: { workspaceId: startup.id },
    select: { id: true, title: true },
    take: 1,
  });

  if (startupTaskIds.length > 0) {
    await prisma.comment.create({
      data: {
        workspaceId: startup.id,
        taskId: startupTaskIds[0].id,
        authorId: charlie.id,
        content: 'Sharing the Figma link for the onboarding flow: https://figma.com/file/example',
        mentions: [diana.id],
      },
    });

    await prisma.comment.create({
      data: {
        workspaceId: startup.id,
        taskId: startupTaskIds[0].id,
        authorId: diana.id,
        content: 'Thanks! I will review the designs and start on the implementation this week.',
        mentions: [],
      },
    });
  }

  // -------------------------------------------------------------------------
  // Audit Logs (sample entries)
  // -------------------------------------------------------------------------

  console.log('Creating sample audit logs...');

  await prisma.auditLog.create({
    data: {
      workspaceId: acme.id,
      actorId: alice.id,
      action: 'workspace.created',
      resourceType: 'workspace',
      resourceId: acme.id,
      afterState: { name: 'Acme Corp', slug: 'acme' },
      ipAddress: '203.0.113.1',
      requestId: 'seed-req-001',
    },
  });

  await prisma.auditLog.create({
    data: {
      workspaceId: startup.id,
      actorId: charlie.id,
      action: 'workspace.created',
      resourceType: 'workspace',
      resourceId: startup.id,
      afterState: { name: 'Startup Inc', slug: 'startup' },
      ipAddress: '198.51.100.1',
      requestId: 'seed-req-002',
    },
  });

  console.log('Seed data created successfully.');
  console.log('');
  console.log('Test Accounts:');
  console.log('  alice@acme.com    / Password123!  (Acme Corp - owner)');
  console.log('  bob@acme.com      / Password123!  (Acme Corp - admin, Startup Inc - viewer)');
  console.log('  charlie@startup.com / Password123! (Startup Inc - owner)');
  console.log('  diana@startup.com / Password123!  (Startup Inc - admin, Acme Corp - member)');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
