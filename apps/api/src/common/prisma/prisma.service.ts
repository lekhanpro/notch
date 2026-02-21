import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'stdout', level: 'info' },
        { emit: 'stdout', level: 'warn' },
        { emit: 'stdout', level: 'error' },
      ],
    });

    // Soft-delete middleware: intercept findMany / findFirst / findUnique
    // to exclude soft-deleted records by default
    this.$use(async (params: Prisma.MiddlewareParams, next: (params: Prisma.MiddlewareParams) => Promise<unknown>) => {
      const softDeleteModels = ['Workspace', 'Project', 'Board', 'Task', 'Comment'];

      if (params.model && softDeleteModels.includes(params.model)) {
        if (params.action === 'findMany' || params.action === 'findFirst') {
          if (!params.args) {
            params.args = {};
          }
          if (!params.args['where']) {
            params.args['where'] = {};
          }
          // Only add deletedAt filter if not explicitly set
          if (params.args['where']['deletedAt'] === undefined) {
            params.args['where']['deletedAt'] = null;
          }
        }

        if (params.action === 'findUnique' || params.action === 'findUniqueOrThrow') {
          // Convert to findFirst to allow additional where clauses
          if (params.action === 'findUnique') {
            params.action = 'findFirst';
          } else {
            params.action = 'findFirstOrThrow';
          }
          if (!params.args) {
            params.args = {};
          }
          if (params.args['where'] && params.args['where']['deletedAt'] === undefined) {
            params.args['where']['deletedAt'] = null;
          }
        }

        // Soft delete: convert delete to update
        if (params.action === 'delete') {
          params.action = 'update';
          params.args['data'] = { deletedAt: new Date() };
        }

        if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          if (!params.args) {
            params.args = {};
          }
          params.args['data'] = { deletedAt: new Date() };
        }
      }

      return next(params);
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  /**
   * Sets the tenant context for RLS within a transaction.
   * All queries within the callback are scoped to the given workspace.
   */
  async withTenantTransaction<T>(
    workspaceId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      // Set the RLS context for this transaction
      await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;
      return fn(tx);
    });
  }

  /**
   * Executes a read query within tenant context (no transaction, just SET LOCAL).
   * Useful for read-only operations that still need RLS scoping.
   */
  async withTenantScope<T>(
    workspaceId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;
      return fn(tx);
    });
  }

  /**
   * Hard delete that bypasses the soft-delete middleware.
   * Use only for data cleanup operations.
   */
  async hardDelete(model: string, where: Record<string, unknown>): Promise<void> {
    await (this as Record<string, unknown>)[model as string];
    // Use $executeRawUnsafe only for trusted internal model names
    const tableName = this.getTableName(model);
    const conditions = Object.entries(where)
      .map(([key, _], i) => `"${this.toSnakeCase(key)}" = $${i + 1}`)
      .join(' AND ');
    const values = Object.values(where);

    await this.$executeRawUnsafe(
      `DELETE FROM "${tableName}" WHERE ${conditions}`,
      ...values,
    );
  }

  private getTableName(model: string): string {
    const mapping: Record<string, string> = {
      User: 'users',
      OAuthAccount: 'oauth_accounts',
      Workspace: 'workspaces',
      WorkspaceMember: 'workspace_members',
      WorkspaceInvite: 'workspace_invites',
      Project: 'projects',
      ProjectMember: 'project_members',
      Board: 'boards',
      Column: 'columns',
      Task: 'tasks',
      Subtask: 'subtasks',
      ChecklistItem: 'checklist_items',
      Label: 'labels',
      TaskLabel: 'task_labels',
      Comment: 'comments',
      Notification: 'notifications',
      NotificationPreference: 'notification_preferences',
      AuditLog: 'audit_logs',
      BillingCustomer: 'billing_customers',
      ProcessedWebhookEvent: 'processed_webhook_events',
      DocumentChunk: 'document_chunks',
      MagicLinkToken: 'magic_link_tokens',
    };
    return mapping[model] || model.toLowerCase() + 's';
  }

  private toSnakeCase(str: string): string {
    return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  }
}
