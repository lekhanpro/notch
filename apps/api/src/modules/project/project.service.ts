import { Injectable, NotFoundException } from '@nestjs/common';
import { Feature } from '@notch/shared/entitlements';
import type { CreateProjectInput, UpdateProjectInput } from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { SearchIndex } from '../ai/search-index.service';
import { audit } from '../audit/audit';
import { assertEntitled } from '../billing/entitlements';

@Injectable()
export class ProjectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly index: SearchIndex,
  ) {}

  async list({ workspaceId }: Tenant) {
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const projects = await tx.project.findMany({
        where: { workspaceId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          description: true,
          color: true,
          updatedAt: true,
          boards: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'asc' },
            select: { id: true, name: true },
          },
        },
      });
      const counts = await tx.task.groupBy({
        by: ['projectId', 'status'],
        where: { workspaceId, deletedAt: null },
        _count: true,
      });
      return projects.map((project) => {
        const own = counts.filter((c) => c.projectId === project.id);
        return {
          ...project,
          taskCount: own.reduce((sum, c) => sum + c._count, 0),
          completedTasks: own.find((c) => c.status === 'done')?._count ?? 0,
        };
      });
    });
  }

  async create(tenant: Tenant, input: CreateProjectInput) {
    const { workspaceId, userId } = tenant;
    return this.prisma.withTenant(workspaceId, async (tx) => {
      await assertEntitled(tx, workspaceId, Feature.MAX_PROJECTS, () =>
        tx.project.count({ where: { workspaceId, deletedAt: null } }),
      );
      const { id, name, description, color, updatedAt } = await tx.project.create({
        data: { workspaceId, ownerId: userId, ...input },
      });
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'project',
        entityId: id,
        after: { name },
      });
      return {
        id,
        name,
        description,
        color,
        updatedAt,
        boards: [],
        taskCount: 0,
        completedTasks: 0,
      };
    });
  }

  async update(tenant: Tenant, projectId: string, input: UpdateProjectInput) {
    return this.prisma.withTenant(tenant.workspaceId, async (tx) => {
      const before = await findProject(tx, tenant.workspaceId, projectId);
      const after = await tx.project.update({ where: { id: projectId }, data: input });
      const fields = ({ name, description, color }: typeof after) => ({ name, description, color });
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'project',
        entityId: projectId,
        before: fields(before),
        after: fields(after),
      });
      return { id: projectId, ...fields(after) };
    });
  }

  /** Soft-deletes the project with its boards and tasks. */
  async delete(tenant: Tenant, projectId: string): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      const { name } = await findProject(tx, workspaceId, projectId);
      const deletedAt = new Date();
      const live = { workspaceId, projectId, deletedAt: null };
      await this.index.removeTasks(tx, workspaceId, { projectId });
      await tx.task.updateMany({ where: live, data: { deletedAt } });
      await tx.board.updateMany({ where: live, data: { deletedAt } });
      await tx.project.update({ where: { id: projectId }, data: { deletedAt } });
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'project',
        entityId: projectId,
        before: { name },
      });
    });
  }
}

export async function findProject(tx: Tx, workspaceId: string, id: string) {
  const project = await tx.project.findFirst({ where: { id, workspaceId, deletedAt: null } });
  if (!project) {
    throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
  }
  return project;
}
