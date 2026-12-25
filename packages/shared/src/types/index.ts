// ── API contract ──
//
// What the API sends to the web app, after JSON serialisation (dates are ISO strings).

import type { Plan } from '../entitlements';
import type { Role } from '../rbac';

export type Priority = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done' | 'cancelled';

export interface PersonDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface SessionDto extends PersonDto {
  email: string;
  emailVerified: boolean;
  workspaces: WorkspaceDto[];
  invites: PendingInviteDto[];
}

export interface AuthProvidersDto {
  google: boolean;
  github: boolean;
  magicLink: boolean;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  slug: string;
  plan: Plan;
  role: Role;
}

export interface WorkspaceOverviewDto {
  counts: { projects: number; tasks: number; inProgress: number; completedThisWeek: number };
  recentTasks: TaskSummaryDto[];
}

export interface PendingInviteDto {
  id: string;
  role: Role;
  expiresAt: string;
  workspace: { name: string };
}

export interface MemberDto {
  id: string;
  userId: string;
  role: Role;
  user: PersonDto & { email: string };
}

export interface InviteDto {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
}

export interface ProjectDto {
  id: string;
  name: string;
  description: string | null;
  color: string;
  taskCount: number;
  completedTasks: number;
  boards: Array<{ id: string; name: string }>;
  updatedAt: string;
}

export interface LabelDto {
  id: string;
  name: string;
  color: string;
}

export interface TaskCardDto {
  id: string;
  columnId: string;
  title: string;
  description: string | null;
  priority: Priority;
  status: TaskStatus;
  dueDate: string | null;
  assignee: PersonDto | null;
  labels: LabelDto[];
  subtaskCount: number;
  subtaskCompleted: number;
  commentCount: number;
}

export interface TaskSummaryDto {
  id: string;
  title: string;
  priority: Priority;
  status: TaskStatus;
  boardId: string;
  boardName: string;
  assignee: PersonDto | null;
  updatedAt: string;
}

export interface ColumnDto {
  id: string;
  name: string;
  color: string | null;
  wipLimit: number | null;
  taskStatus: TaskStatus | null;
  tasks: TaskCardDto[];
}

export interface BoardDto {
  id: string;
  name: string;
  description: string | null;
  project: { id: string; name: string; color: string };
  columns: ColumnDto[];
}

export interface SubtaskDto {
  id: string;
  title: string;
  completed: boolean;
}

export interface CommentDto {
  id: string;
  taskId: string;
  content: string;
  author: PersonDto;
  editedAt: string | null;
  createdAt: string;
  replies: CommentDto[];
}

export interface TaskDetailDto extends TaskCardDto {
  boardId: string;
  projectId: string;
  reporter: PersonDto;
  subtasks: SubtaskDto[];
  checklist: SubtaskDto[];
  comments: CommentDto[];
}

export interface NotificationDto {
  id: string;
  type: 'task_assigned' | 'task_commented';
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  boardId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  after: Record<string, unknown> | null;
  timestamp: string;
  user: PersonDto;
}

export interface BillingDto {
  /** False when the server has no Stripe key: plans are shown but cannot be bought. */
  configured: boolean;
  plan: Plan;
  status: string;
  currentPeriodEnd: string | null;
  hasSubscription: boolean;
  usage: { members: number; projects: number; aiQueriesThisMonth: number };
}

export interface SearchHitDto {
  entityType: 'task' | 'comment';
  entityId: string;
  taskId: string;
  boardId: string;
  content: string;
}

export interface AskDto {
  /** Null when no chat model is configured: only the sources are returned. */
  answer: string | null;
  sources: SearchHitDto[];
}

// ── Realtime ──

export interface PresenceDto extends PersonDto {
  boardId: string;
}

// ── Envelope ──

export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ApiResponse<T> =
  | { success: true; data: T; meta?: PageMeta }
  | {
      success: false;
      error: { code: string; message: string; details?: unknown };
      statusCode: number;
      requestId: string;
    };
