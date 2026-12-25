import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Feature } from '@notch/shared/entitlements';
import { canChangeMember, Role } from '@notch/shared/rbac';
import type {
  CreateWorkspaceInput,
  InviteMemberInput,
  PaginationInput,
  UpdateWorkspaceInput,
} from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { env } from '../../common/env';
import { page } from '../../common/envelope.interceptor';
import {
  isUniqueViolation,
  PrismaService,
  setLocal,
  type Tx,
} from '../../common/prisma/prisma.service';
import { audit } from '../audit/audit';
import { assertEntitled, countSeats } from '../billing/entitlements';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const INVITE_DAYS = 7;
const person = { select: { id: true, name: true, avatarUrl: true } } as const;
const personWithEmail = { select: { ...person.select, email: true } } as const;

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Creates a workspace owned by the user. */
  async create(userId: string, input: CreateWorkspaceInput) {
    const id = randomUUID();
    try {
      return await this.prisma.withTenant(id, async (tx) => {
        const workspace = await tx.workspace.create({ data: { id, ...input } });
        await tx.workspaceMember.create({
          data: { workspaceId: id, userId, role: Role.OWNER },
        });
        await audit(
          tx,
          { workspaceId: id, userId },
          {
            action: 'created',
            entityType: 'workspace',
            entityId: id,
            after: input,
          },
        );
        const { name, slug, plan } = workspace;
        return { id, name, slug, plan, role: Role.OWNER };
      });
    } catch (error) {
      throw slugConflict(error);
    }
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.withUser(userId, (tx) =>
      tx.workspaceMember.findMany({
        where: { userId, workspace: { deletedAt: null } },
        orderBy: { createdAt: 'asc' },
        select: {
          role: true,
          workspace: { select: { id: true, name: true, slug: true, plan: true } },
        },
      }),
    );
    return memberships.map((m) => ({ ...m.workspace, role: m.role }));
  }

  async overview({ workspaceId }: Tenant) {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const live = { workspaceId, deletedAt: null };
      const recent = await tx.task.findMany({
        where: live,
        orderBy: { updatedAt: 'desc' },
        take: 8,
        select: {
          id: true,
          title: true,
          priority: true,
          status: true,
          boardId: true,
          updatedAt: true,
          board: { select: { name: true } },
          assignee: person,
        },
      });
      return {
        counts: {
          projects: await tx.project.count({ where: live }),
          tasks: await tx.task.count({ where: live }),
          inProgress: await tx.task.count({ where: { ...live, status: 'in_progress' } }),
          completedThisWeek: await tx.task.count({
            where: { ...live, status: 'done', completedAt: { gte: weekAgo } },
          }),
        },
        recentTasks: recent.map(({ board, ...task }) => ({ ...task, boardName: board.name })),
      };
    });
  }

  async update(tenant: Tenant, input: UpdateWorkspaceInput) {
    const { workspaceId, role } = tenant;
    try {
      return await this.prisma.withTenant(workspaceId, async (tx) => {
        const select = { id: true, name: true, slug: true, plan: true, logoUrl: true } as const;
        const before = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select });
        const after = await tx.workspace.update({
          where: { id: workspaceId },
          data: input,
          select,
        });
        await audit(tx, tenant, {
          action: 'updated',
          entityType: 'workspace',
          entityId: workspaceId,
          before,
          after,
        });
        return { ...after, role };
      });
    } catch (error) {
      throw slugConflict(error);
    }
  }

  /** Soft delete. Refused while a subscription runs, which would keep charging. */
  async delete(tenant: Tenant): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      const billing = await tx.billingCustomer.findUnique({ where: { workspaceId } });
      if (billing?.stripeSubscriptionId && billing.status !== 'canceled') {
        throw new ConflictException({
          code: 'SUBSCRIPTION_ACTIVE',
          message: 'Cancel the subscription before deleting the workspace',
        });
      }
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'workspace',
        entityId: workspaceId,
      });
      await tx.workspace.update({
        where: { id: workspaceId },
        // Free the slug: a deleted workspace must not block its address forever.
        data: { deletedAt: new Date(), slug: `deleted-${workspaceId}` },
      });
    });
  }

  // ── Members ──

  members({ workspaceId }: Tenant, query: PaginationInput) {
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const members = await tx.workspaceMember.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: { id: true, userId: true, role: true, user: personWithEmail },
      });
      return page(members, await tx.workspaceMember.count({ where: { workspaceId } }), query);
    });
  }

  updateRole(tenant: Tenant, memberId: string, role: Role) {
    const { workspaceId } = tenant;
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const member = await this.lockMember(tx, tenant, memberId, role);
      if (role === Role.GUEST) await assertEntitled(tx, workspaceId, Feature.GUEST_ACCESS);
      const updated = await tx.workspaceMember.update({
        where: { id: memberId },
        data: { role },
        select: { id: true, userId: true, role: true, user: personWithEmail },
      });
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'member',
        entityId: memberId,
        before: { role: member.role },
        after: { role },
      });
      return updated;
    });
  }

  async removeMember(tenant: Tenant, memberId: string): Promise<void> {
    const { workspaceId } = tenant;
    const removedUserId = await this.prisma.withTenant(workspaceId, async (tx) => {
      const member = await this.lockMember(tx, tenant, memberId);
      await tx.workspaceMember.delete({ where: { id: memberId } });
      await tx.task.updateMany({
        where: { workspaceId, assigneeId: member.userId },
        data: { assigneeId: null },
      });
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'member',
        entityId: memberId,
        before: { userId: member.userId, role: member.role },
      });
      return member.userId;
    });
    this.realtime.removeMember(workspaceId, removedUserId);
  }

  /**
   * Loads a member that is about to change. Owners are locked first, so two
   * owners cannot demote each other at the same time and leave none.
   */
  private async lockMember(tx: Tx, { workspaceId, role }: Tenant, memberId: string, next?: Role) {
    const owners = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM workspace_members
      WHERE workspace_id = ${workspaceId}::uuid AND role = 'owner' ORDER BY id FOR UPDATE`;
    const member = await tx.workspaceMember.findFirst({ where: { id: memberId, workspaceId } });
    if (!member) {
      throw new NotFoundException({ code: 'MEMBER_NOT_FOUND', message: 'Member not found' });
    }
    if (!canChangeMember(role, member.role as Role, next)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only an owner can change an owner or hand out that role',
      });
    }
    if (owners.length <= 1 && owners[0]?.id === memberId && next !== Role.OWNER) {
      throw new BadRequestException({
        code: 'LAST_OWNER',
        message: 'A workspace needs at least one owner. Make someone else an owner first.',
      });
    }
    return member;
  }

  // ── Invites ──

  invites({ workspaceId }: Tenant) {
    return this.prisma.withTenant(workspaceId, (tx) =>
      tx.workspaceInvite.findMany({
        where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, role: true, expiresAt: true },
      }),
    );
  }

  async invite(tenant: Tenant, { email, role }: InviteMemberInput) {
    const { workspaceId, userId } = tenant;
    const { invite, workspaceName } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const open = await tx.workspaceInvite.findUnique({
        where: { workspaceId_email: { workspaceId, email } },
      });
      if (open && !open.acceptedAt && open.expiresAt > new Date()) {
        throw new ConflictException({ code: 'INVITE_EXISTS', message: 'Already invited' });
      }
      const member = await tx.workspaceMember.findFirst({
        where: { workspaceId, user: { email } },
      });
      if (member) {
        throw new ConflictException({ code: 'ALREADY_MEMBER', message: 'Already a member' });
      }
      if (role === 'guest') await assertEntitled(tx, workspaceId, Feature.GUEST_ACCESS);
      await assertEntitled(tx, workspaceId, Feature.MAX_MEMBERS, () => countSeats(tx, workspaceId));

      const data = {
        role,
        invitedById: userId,
        acceptedAt: null,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
      };
      const invite = await tx.workspaceInvite.upsert({
        where: { workspaceId_email: { workspaceId, email } },
        create: { workspaceId, email, ...data },
        update: data,
        select: { id: true, email: true, role: true, expiresAt: true },
      });
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'invite',
        entityId: invite.id,
        after: { email, role },
      });
      const { name } = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      return { invite, workspaceName: name };
    });
    void this.mail.send(
      email,
      `Join ${workspaceName.replace(/[\r\n]+/g, ' ')} on Notch`,
      `You were invited to the workspace "${workspaceName}".\n\n` +
        `Sign in with this email address at ${env.appUrl}/login to accept.\n` +
        `The invite expires in ${INVITE_DAYS} days.`,
    );
    return invite;
  }

  async revokeInvite(tenant: Tenant, inviteId: string): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      const { count } = await tx.workspaceInvite.deleteMany({
        where: { id: inviteId, workspaceId, acceptedAt: null },
      });
      if (count === 0) throw inviteNotFound();
      await audit(tx, tenant, { action: 'deleted', entityType: 'invite', entityId: inviteId });
    });
  }

  /** Open invites for the user's address. The policy hides them until it is verified. */
  pendingInvites(userId: string) {
    return this.prisma.withUser(userId, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (!user.emailVerified) return [];
      return tx.workspaceInvite.findMany({
        where: {
          email: user.email,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
          workspace: { deletedAt: null },
        },
        select: {
          id: true,
          role: true,
          expiresAt: true,
          workspace: { select: { name: true } },
        },
      });
    });
  }

  acceptInvite(userId: string, inviteId: string) {
    return this.prisma.withUser(userId, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const invite = await tx.workspaceInvite.findFirst({
        where: {
          id: inviteId,
          email: user.email,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
          workspace: { deletedAt: null },
        },
      });
      if (!invite || !user.emailVerified) throw inviteNotFound();

      const { workspaceId, role } = invite;
      await setLocal(tx, 'app.workspace_id', workspaceId);
      const { count } = await tx.workspaceInvite.updateMany({
        where: { id: inviteId, workspaceId, acceptedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (count === 0) throw inviteNotFound();
      const member = await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId, userId } },
        create: { workspaceId, userId, role },
        update: {},
      });
      await audit(
        tx,
        { workspaceId, userId },
        {
          action: 'created',
          entityType: 'member',
          entityId: member.id,
          after: { role: member.role },
        },
      );
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { id: true, name: true, slug: true, plan: true },
      });
      return { ...workspace, role: member.role };
    });
  }
}

const inviteNotFound = () =>
  new NotFoundException({ code: 'INVITE_NOT_FOUND', message: 'Invite not found or expired' });

function slugConflict(error: unknown): unknown {
  if (!isUniqueViolation(error)) return error;
  return new ConflictException({ code: 'SLUG_TAKEN', message: 'This address is already taken' });
}
