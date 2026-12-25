import { z } from 'zod';

// ── Common ──

// guid() checks the shape only; uuid() would also reject the fixed ids of the seed data.
export const uuidSchema = z.guid();
export const emailSchema = z.email().max(254).toLowerCase();
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ── Auth ──

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: emailSchema,
  // bcrypt reads at most 72 bytes, so anything longer would be cut off silently.
  password: z
    .string()
    .min(8)
    .refine((v) => new TextEncoder().encode(v).length <= 72, 'Password is too long'),
});

export const magicLinkSchema = z.object({
  email: emailSchema,
});

export const verifyMagicLinkSchema = z.object({
  token: z.string().min(1).max(200),
});

// ── Workspace ──

// First path segments of the web app, which a workspace slug would shadow.
const RESERVED_SLUGS = ['api', 'login', 'register', 'magic-link', '_next'];
const slugSchema = z
  .string()
  .min(2)
  .max(50)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens')
  .refine((slug) => !RESERVED_SLUGS.includes(slug), 'This address is reserved');

export const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(100),
  slug: slugSchema,
});

export const updateWorkspaceSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  slug: slugSchema.optional(),
  logoUrl: z
    .url({ protocol: /^https$/ })
    .nullable()
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: emailSchema,
  role: z.enum(['admin', 'member', 'guest']),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['owner', 'admin', 'member', 'guest']),
});

// ── Project ──

export const createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#6366f1'),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

// ── Board ──

export const createBoardSchema = z.object({
  projectId: uuidSchema,
  name: z.string().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
});

export const updateBoardSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
});

// ── Column ──

const priorities = ['urgent', 'high', 'medium', 'low', 'none'] as const;
const statuses = ['todo', 'in_progress', 'in_review', 'done', 'cancelled'] as const;

export const createColumnSchema = z.object({
  name: z.string().min(1).max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  wipLimit: z.number().int().min(1).nullable().optional(),
  taskStatus: z.enum(statuses).nullable().optional(),
});

export const updateColumnSchema = createColumnSchema.partial();

export const reorderColumnsSchema = z.object({
  columnIds: z.array(uuidSchema).min(1).max(100),
});

// ── Task ──

export const createTaskSchema = z.object({
  columnId: uuidSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(10000).nullable().optional(),
  priority: z.enum(priorities).default('none'),
  assigneeId: uuidSchema.nullable().optional(),
  dueDate: z.iso.datetime().nullable().optional(),
  startDate: z.iso.datetime().nullable().optional(),
  labelIds: z.array(uuidSchema).optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(10000).nullable().optional(),
  priority: z.enum(priorities).optional(),
  status: z.enum(statuses).optional(),
  assigneeId: uuidSchema.nullable().optional(),
  dueDate: z.iso.datetime().nullable().optional(),
  startDate: z.iso.datetime().nullable().optional(),
  estimatedHours: z.number().min(0).nullable().optional(),
  labelIds: z.array(uuidSchema).optional(),
});

export const moveTaskSchema = z.object({
  columnId: uuidSchema,
  position: z.number().int().min(0),
});

const taskIds = z
  .array(uuidSchema)
  .min(1)
  .max(50)
  .transform((ids) => [...new Set(ids)]);

export const bulkUpdateTasksSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('move'), taskIds, payload: z.object({ columnId: uuidSchema }) }),
  z.object({
    action: z.literal('assign'),
    taskIds,
    payload: z.object({ assigneeId: uuidSchema.nullable() }),
  }),
  z.object({
    action: z.literal('priority'),
    taskIds,
    payload: z.object({ priority: z.enum(priorities) }),
  }),
]);

export const assignTaskSchema = z.object({ assigneeId: uuidSchema.nullable() });

// ── Subtask ──

export const createSubtaskSchema = z.object({
  title: z.string().min(1).max(200),
  assigneeId: uuidSchema.nullable().optional(),
});

export const updateSubtaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  completed: z.boolean().optional(),
});

// ── Comment ──

export const createCommentSchema = z.object({
  taskId: uuidSchema,
  content: z.string().min(1).max(10000),
  parentId: uuidSchema.nullable().optional(),
});

export const updateCommentSchema = z.object({
  content: z.string().min(1).max(10000),
});

// ── Label ──

export const createLabelSchema = z.object({
  name: z.string().min(1).max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

// ── Billing ──

export const checkoutSchema = z.object({ plan: z.enum(['pro', 'business']) });

// ── AI ──

export const askWorkspaceSchema = z.object({
  query: z.string().min(1).max(2000),
  projectId: uuidSchema.optional(),
});

export const generateTasksSchema = z.object({
  goal: z.string().min(1).max(2000),
  projectId: uuidSchema,
});

export const searchSchema = z.object({
  q: z.string().trim().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

// ── Filter ──

export const taskFilterSchema = paginationSchema.extend({
  sortBy: z.enum(['createdAt', 'updatedAt', 'dueDate', 'title', 'position']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  assigneeId: uuidSchema.optional(),
  priority: z.enum(priorities).optional(),
  status: z.enum(statuses).optional(),
  dueBefore: z.iso.datetime().optional(),
  dueAfter: z.iso.datetime().optional(),
  search: z.string().max(200).optional(),
});

export const boardFilterSchema = paginationSchema.extend({ projectId: uuidSchema.optional() });

export const auditFilterSchema = paginationSchema.extend({
  entityType: z.string().max(50).optional(),
  userId: uuidSchema.optional(),
  action: z.string().max(50).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type CreateBoardInput = z.infer<typeof createBoardSchema>;
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>;
export type CreateColumnInput = z.infer<typeof createColumnSchema>;
export type UpdateColumnInput = z.infer<typeof updateColumnSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type BulkUpdateTasksInput = z.infer<typeof bulkUpdateTasksSchema>;
export type CreateSubtaskInput = z.infer<typeof createSubtaskSchema>;
export type UpdateSubtaskInput = z.infer<typeof updateSubtaskSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type CreateLabelInput = z.infer<typeof createLabelSchema>;
export type TaskFilterInput = z.infer<typeof taskFilterSchema>;
export type BoardFilterInput = z.infer<typeof boardFilterSchema>;
export type AuditFilterInput = z.infer<typeof auditFilterSchema>;
export type PaginationInput = z.infer<typeof paginationSchema>;
export type AskWorkspaceInput = z.infer<typeof askWorkspaceSchema>;
export type GenerateTasksInput = z.infer<typeof generateTasksSchema>;
