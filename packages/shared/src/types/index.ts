// ── Domain Entity Types ──

import type { Role } from '../rbac';

// ── Base Types ──

export interface Timestamps {
  createdAt: Date;
  updatedAt: Date;
}

export interface SoftDeletable {
  deletedAt: Date | null;
}

export interface TenantScoped {
  workspaceId: string;
}

// ── User & Auth ──

export interface User extends Timestamps {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  passwordHash: string | null;
  emailVerified: boolean;
  lastLoginAt: Date | null;
}

export interface Session {
  id: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface OAuthAccount {
  id: string;
  userId: string;
  provider: 'google' | 'github';
  providerAccountId: string;
  createdAt: Date;
}

// ── Workspace (Tenant) ──

export interface Workspace extends Timestamps, SoftDeletable {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  plan: Plan;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export interface WorkspaceMember extends Timestamps, TenantScoped {
  id: string;
  userId: string;
  role: Role;
  customRoleId: string | null;
  user?: User;
}

export interface WorkspaceInvite extends Timestamps, TenantScoped {
  id: string;
  email: string;
  role: Role;
  invitedById: string;
  acceptedAt: Date | null;
  expiresAt: Date;
}

// ── Project ──

export interface Project extends Timestamps, SoftDeletable, TenantScoped {
  id: string;
  name: string;
  description: string | null;
  color: string;
  ownerId: string;
}

export interface ProjectMember extends Timestamps, TenantScoped {
  id: string;
  projectId: string;
  userId: string;
  role: 'admin' | 'member' | 'viewer';
}

// ── Board & Column ──

export interface Board extends Timestamps, SoftDeletable, TenantScoped {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  columns?: Column[];
}

export interface Column extends Timestamps, TenantScoped {
  id: string;
  boardId: string;
  name: string;
  position: number;
  color: string | null;
  wipLimit: number | null;
  tasks?: Task[];
}

// ── Task ──

export type Priority = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done' | 'cancelled';

export interface Task extends Timestamps, SoftDeletable, TenantScoped {
  id: string;
  columnId: string;
  boardId: string;
  projectId: string;
  title: string;
  description: string | null;
  position: number;
  priority: Priority;
  status: TaskStatus;
  assigneeId: string | null;
  reporterId: string;
  dueDate: Date | null;
  startDate: Date | null;
  estimatedHours: number | null;
  labels?: Label[];
  subtasks?: Subtask[];
  comments?: Comment[];
  assignee?: User;
  reporter?: User;
}

export interface Subtask extends Timestamps, TenantScoped {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
  assigneeId: string | null;
}

export interface ChecklistItem extends Timestamps, TenantScoped {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
}

// ── Labels ──

export interface Label extends Timestamps, TenantScoped {
  id: string;
  name: string;
  color: string;
}

export interface TaskLabel {
  taskId: string;
  labelId: string;
}

// ── Comment & Attachment ──

export interface Comment extends Timestamps, SoftDeletable, TenantScoped {
  id: string;
  taskId: string;
  authorId: string;
  parentId: string | null;
  content: string;
  editedAt: Date | null;
  author?: User;
  replies?: Comment[];
}

export interface Attachment extends Timestamps, TenantScoped {
  id: string;
  taskId: string | null;
  commentId: string | null;
  uploadedById: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
}

// ── Notification ──

export type NotificationType =
  | 'task_assigned'
  | 'task_mentioned'
  | 'task_updated'
  | 'task_commented'
  | 'task_due_soon'
  | 'invite_received'
  | 'project_added';

export interface Notification extends Timestamps, TenantScoped {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: Date | null;
}

// ── Audit Log ──

export interface AuditLog extends TenantScoped {
  id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  timestamp: Date;
}

// ── Billing ──

export type Plan = 'free' | 'pro' | 'business' | 'enterprise';
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'trialing' | 'unpaid';

export interface BillingCustomer extends Timestamps {
  id: string;
  workspaceId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string | null;
  plan: Plan;
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
}

export interface ProcessedWebhookEvent {
  id: string;
  stripeEventId: string;
  eventType: string;
  processedAt: Date;
}

// ── AI / RAG ──

export interface DocumentChunk extends TenantScoped {
  id: string;
  entityType: 'task' | 'comment' | 'attachment';
  entityId: string;
  content: string;
  embedding: number[];
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

// ── Pagination ──

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// ── API Response ──

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}
