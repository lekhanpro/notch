import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { env } from '../env';

export type Tx = Prisma.TransactionClient;

type Setting = 'app.workspace_id' | 'app.user_id' | 'app.stripe_customer_id';

/**
 * Tenant tables return no rows unless the surrounding transaction says which
 * workspace it works in, so tenant data is only reachable through withTenant().
 * Queries still filter by workspaceId themselves: row level security is the
 * second lock, not the only one.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({ adapter: new PrismaPg({ connectionString: env.databaseUrl }) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    await this.assertRowLevelSecurityApplies();
    this.logger.log('Database connected, row level security applies');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Runs fn in one transaction that can only see and change this workspace. */
  withTenant<T>(workspaceId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.withSetting('app.workspace_id', workspaceId, fn);
  }

  /** Read access to the user's own memberships, workspaces and invites. */
  withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.withSetting('app.user_id', userId, fn);
  }

  /** Read access to one billing customer, to find the workspace of a Stripe event. */
  withStripeCustomer<T>(customerId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.withSetting('app.stripe_customer_id', customerId, fn);
  }

  private withSetting<T>(name: Setting, value: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(async (tx) => {
      await setLocal(tx, name, value);
      return fn(tx);
    });
  }

  /**
   * Superusers, BYPASSRLS roles and table owners are not bound by the policies.
   * Refuse to start as one of them instead of serving every tenant's data.
   */
  private async assertRowLevelSecurityApplies(): Promise<void> {
    const [role] = await this.$queryRaw<[{ name: string; exempt: boolean; unprotected: string[] }]>`
      SELECT
        current_user::text AS name,
        (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user)
          OR EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user)
          AS exempt,
        ARRAY(
          SELECT c.relname::text FROM pg_class c
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'workspace_id' AND NOT a.attisdropped
          WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
            AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
        ) AS unprotected`;
    if (role.exempt) {
      throw new Error(
        `Database role "${role.name}" is exempt from row level security. ` +
          'Point DATABASE_URL at the notch_app role; only DATABASE_ADMIN_URL uses the owner.',
      );
    }
    if (role.unprotected.length > 0) {
      throw new Error(`Tables without row level security: ${role.unprotected.join(', ')}`);
    }
  }
}

/** Sets a policy variable until the end of the current transaction. */
export async function setLocal(tx: Tx, name: Setting, value: string): Promise<void> {
  await tx.$queryRaw`SELECT set_config(${name}, ${value}, true)`;
}

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
