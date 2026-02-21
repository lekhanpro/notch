import { z } from 'zod';

// ── Common ──

export const uuidSchema = z.string().uuid();
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

// ── Auth ──

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const magicLinkSchema = z.object({
  email: z.string().email(),
});

// ── Workspace ──

export const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  logoUrl: z.string().url().nullable().optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().email(),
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
  projectId: z.string().uuid(),
  name: z.string().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
});

export const updateBoardSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
});

// ── Column ──

export const createColumnSchema = z.object({
  boardId: z.string().uuid(),
  name: z.string().min(1).max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  wipLimit: z.number().int().min(0).nullable().optional(),
});

export const reorderColumnsSchema = z.object({
  columnIds: z.array(z.string().uuid()),
});

// ── Task ──

export const createTaskSchema = z.object({
  columnId: z.string().uuid(),
  boardId: z.string().uuid(),
  projectId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(10000).nullable().optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).default('none'),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  startDate: z.string().datetime().nullable().optional(),
  labelIds: z.array(z.string().uuid()).optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(10000).nullable().optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  startDate: z.string().datetime().nullable().optional(),
  estimatedHours: z.number().min(0).nullable().optional(),
  labelIds: z.array(z.string().uuid()).optional(),
});

export const moveTaskSchema = z.object({
  columnId: z.string().uuid(),
  position: z.number().int().min(0),
});

export const bulkUpdateTasksSchema = z.object({
  taskIds: z.array(z.string().uuid()).min(1).max(50),
  action: z.enum(['move', 'assign', 'label', 'archive', 'delete', 'priority']),
  payload: z.record(z.unknown()),
});

// ── Subtask ──

export const createSubtaskSchema = z.object({
  taskId: z.string().uuid(),
  title: z.string().min(1).max(200),
  assigneeId: z.string().uuid().nullable().optional(),
});

export const updateSubtaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  completed: z.boolean().optional(),
});

// ── Comment ──

export const createCommentSchema = z.object({
  taskId: z.string().uuid(),
  content: z.string().min(1).max(10000),
  parentId: z.string().uuid().nullable().optional(),
});

export const updateCommentSchema = z.object({
  content: z.string().min(1).max(10000),
});

// ── Label ──

export const createLabelSchema = z.object({
  name: z.string().min(1).max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

// ── Notification Preferences ──

export const notificationPreferencesSchema = z.object({
  emailInstant: z.boolean().default(true),
  emailDigest: z.boolean().default(true),
  inApp: z.boolean().default(true),
  digestFrequency: z.enum(['daily', 'weekly']).default('daily'),
});

// ── AI ──

export const askWorkspaceSchema = z.object({
  query: z.string().min(1).max(2000),
  projectId: z.string().uuid().optional(),
});

export const summarizeProjectSchema = z.object({
  projectId: z.string().uuid(),
});

export const generateTasksSchema = z.object({
  goal: z.string().min(1).max(2000),
  projectId: z.string().uuid(),
  boardId: z.string().uuid(),
});

// ── Filter ──

export const taskFilterSchema = z.object({
  assigneeId: z.string().uuid().optional(),
  labelIds: z.array(z.string().uuid()).optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
  status: z.enum(['todo', 'in_progress', 'in_review', 'done', 'cancelled']).optional(),
  dueBefore: z.string().datetime().optional(),
  dueAfter: z.string().datetime().optional(),
  search: z.string().max(200).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateBoardInput = z.infer<typeof createBoardSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type AskWorkspaceInput = z.infer<typeof askWorkspaceSchema>;
export type TaskFilterInput = z.infer<typeof taskFilterSchema>;
