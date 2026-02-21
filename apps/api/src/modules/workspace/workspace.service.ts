import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { v4 as uuidv4 } from 'uuid';
import type { PaginatedResponse } from '@notch/shared/types';

interface CreateWorkspaceInput {
  name: string;
  slug: string;
}

interface UpdateWorkspaceInput {
  name?: string;
  slug?: string;
  logoUrl?: string | null;
}

interface InviteMemberInput {
  email: string;
  role: string;
}

@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Create a new workspace. The creating user becomes the owner.
   */
  async create(userId: string, input: CreateWorkspaceInput): Promise<Record<string, unknown>> {
    // Check slug uniqueness
    const existing = await this.prisma.workspace.findUnique({
      where: { slug: input.slug },
    });

    if (existing) {
      throw new ConflictException({
        code: 'SLUG_ALREADY_EXISTS',
        message: `Workspace slug '${input.slug}' is already taken`,
      });
    }

    const workspaceId = uuidv4();

    const workspace = await this.prisma.workspace.create({
      data: {
        id: workspaceId,
        name: input.name,
        slug: input.slug,
        plan: 'free',
        members: {
          create: {
            id: uuidv4(),
            userId,
            role: 'owner',
          },
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, email: true, name: true, avatarUrl: true },
            },
          },
        },
      },
    });

    await this.auditService.log({
      workspaceId: workspace.id,
      userId,
      action: 'created',
      entityType: 'workspace',
      entityId: workspace.id,
      after: { name: workspace.name, slug: workspace.slug, plan: workspace.plan },
    });

    this.logger.log(`Workspace created: ${workspace.slug} by user ${userId}`);

    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      logoUrl: workspace.logoUrl,
      plan: workspace.plan,
      members: workspace.members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        user: m.user,
      })),
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }

  /**
   * Get a workspace by ID.
   */
  async getById(workspaceId: string): Promise<Record<string, unknown>> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      include: {
        _count: {
          select: {
            members: true,
            projects: true,
          },
        },
      },
    });

    if (!workspace) {
      throw new NotFoundException({
        code: 'WORKSPACE_NOT_FOUND',
        message: 'Workspace not found',
      });
    }

    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      logoUrl: workspace.logoUrl,
      plan: workspace.plan,
      memberCount: workspace._count.members,
      projectCount: workspace._count.projects,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }

  /**
   * List all workspaces the user is a member of, with pagination.
   */
  async listForUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const skip = (page - 1) * limit;

    const [memberships, total] = await Promise.all([
      this.prisma.workspaceMember.findMany({
        where: { userId, workspace: { deletedAt: null } },
        include: {
          workspace: {
            include: {
              _count: {
                select: { members: true, projects: true },
              },
            },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.workspaceMember.count({
        where: { userId, workspace: { deletedAt: null } },
      }),
    ]);

    return {
      data: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        logoUrl: m.workspace.logoUrl,
        plan: m.workspace.plan,
        role: m.role,
        memberCount: m.workspace._count.members,
        projectCount: m.workspace._count.projects,
        createdAt: m.workspace.createdAt,
        updatedAt: m.workspace.updatedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Update a workspace.
   */
  async update(
    workspaceId: string,
    userId: string,
    input: UpdateWorkspaceInput,
  ): Promise<Record<string, unknown>> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
    });

    if (!workspace) {
      throw new NotFoundException({
        code: 'WORKSPACE_NOT_FOUND',
        message: 'Workspace not found',
      });
    }

    // Check slug uniqueness if changing
    if (input.slug && input.slug !== workspace.slug) {
      const slugExists = await this.prisma.workspace.findUnique({
        where: { slug: input.slug },
      });
      if (slugExists) {
        throw new ConflictException({
          code: 'SLUG_ALREADY_EXISTS',
          message: `Workspace slug '${input.slug}' is already taken`,
        });
      }
    }

    const before = { name: workspace.name, slug: workspace.slug, logoUrl: workspace.logoUrl };

    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.slug !== undefined && { slug: input.slug }),
        ...(input.logoUrl !== undefined && { logoUrl: input.logoUrl }),
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'workspace',
      entityId: workspaceId,
      before,
      after: { name: updated.name, slug: updated.slug, logoUrl: updated.logoUrl },
    });

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      logoUrl: updated.logoUrl,
      plan: updated.plan,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  /**
   * Soft-delete a workspace. Only the owner can do this.
   */
  async delete(workspaceId: string, userId: string): Promise<void> {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId },
      },
    });

    if (!membership || membership.role !== 'owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only the workspace owner can delete a workspace',
      });
    }

    // Soft delete - Prisma middleware converts this to an update
    await this.prisma.workspace.delete({
      where: { id: workspaceId },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'deleted',
      entityType: 'workspace',
      entityId: workspaceId,
    });

    this.logger.log(`Workspace ${workspaceId} deleted by user ${userId}`);
  }

  /**
   * Get all members of a workspace with pagination.
   */
  async getMembers(
    workspaceId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const skip = (page - 1) * limit;

    const [members, total] = await Promise.all([
      this.prisma.workspaceMember.findMany({
        where: { workspaceId },
        include: {
          user: {
            select: { id: true, email: true, name: true, avatarUrl: true },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.workspaceMember.count({ where: { workspaceId } }),
    ]);

    return {
      data: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        user: m.user,
        joinedAt: m.createdAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Invite a user to a workspace by email.
   * Creates an invite record. If the user already has an account,
   * they can accept it; otherwise, the invite is pending.
   */
  async inviteMember(
    workspaceId: string,
    invitedById: string,
    input: InviteMemberInput,
  ): Promise<Record<string, unknown>> {
    const email = input.email.toLowerCase();

    // Check if already a member
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      const existingMembership = await this.prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId: existingUser.id },
        },
      });

      if (existingMembership) {
        throw new ConflictException({
          code: 'ALREADY_MEMBER',
          message: 'This user is already a member of the workspace',
        });
      }
    }

    // Check if invite already exists
    const existingInvite = await this.prisma.workspaceInvite.findUnique({
      where: {
        workspaceId_email: { workspaceId, email },
      },
    });

    if (existingInvite && !existingInvite.acceptedAt && existingInvite.expiresAt > new Date()) {
      throw new ConflictException({
        code: 'INVITE_ALREADY_SENT',
        message: 'An active invite already exists for this email',
      });
    }

    // Delete old expired/accepted invite if exists
    if (existingInvite) {
      await this.prisma.workspaceInvite.delete({
        where: { id: existingInvite.id },
      });
    }

    const invite = await this.prisma.workspaceInvite.create({
      data: {
        id: uuidv4(),
        workspaceId,
        email,
        role: input.role,
        invitedById,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    await this.auditService.log({
      workspaceId,
      userId: invitedById,
      action: 'created',
      entityType: 'workspace',
      entityId: invite.id,
      after: { email: invite.email, role: invite.role, type: 'invite' },
    });

    this.logger.log(`Invite sent to ${email} for workspace ${workspaceId}`);

    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
    };
  }

  /**
   * Update a workspace member's role.
   */
  async updateMemberRole(
    workspaceId: string,
    memberId: string,
    newRole: string,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
      },
    });

    if (!member) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Workspace member not found',
      });
    }

    // Prevent changing the last owner's role
    if (member.role === 'owner' && newRole !== 'owner') {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: 'owner' },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          code: 'LAST_OWNER',
          message: 'Cannot change the role of the last owner. Transfer ownership first.',
        });
      }
    }

    const before = { role: member.role };

    const updated = await this.prisma.workspaceMember.update({
      where: { id: memberId },
      data: { role: newRole },
      include: {
        user: {
          select: { id: true, email: true, name: true, avatarUrl: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId: actorUserId,
      action: 'updated',
      entityType: 'workspace',
      entityId: memberId,
      before,
      after: { role: newRole, type: 'member_role_change' },
    });

    return {
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      user: updated.user,
    };
  }

  /**
   * Remove a member from a workspace.
   */
  async removeMember(
    workspaceId: string,
    memberId: string,
    actorUserId: string,
  ): Promise<void> {
    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });

    if (!member) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Workspace member not found',
      });
    }

    // Cannot remove the last owner
    if (member.role === 'owner') {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: 'owner' },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          code: 'LAST_OWNER',
          message: 'Cannot remove the last owner from the workspace',
        });
      }
    }

    await this.prisma.workspaceMember.delete({
      where: { id: memberId },
    });

    await this.auditService.log({
      workspaceId,
      userId: actorUserId,
      action: 'deleted',
      entityType: 'workspace',
      entityId: memberId,
      after: { userId: member.userId, type: 'member_removed' },
    });

    this.logger.log(
      `Member ${memberId} removed from workspace ${workspaceId} by ${actorUserId}`,
    );
  }
}
