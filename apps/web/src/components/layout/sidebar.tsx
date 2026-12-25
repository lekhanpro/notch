'use client';

import {
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useProjects, useWorkspace } from '@/hooks/use-workspace';
import { cn } from '@/lib/utils';

/** In the mobile menu `onNavigate` closes the sheet, and collapsing makes no sense. */
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { name, slug, plan, can } = useWorkspace();
  const { data: projects } = useProjects();
  const [isCollapsed, setCollapsed] = useState(false);
  const collapsed = isCollapsed && !onNavigate;
  const home = `/${slug}`;

  const main = [
    { label: 'Dashboard', href: home, icon: LayoutDashboard },
    { label: 'Projects', href: `${home}/projects`, icon: FolderKanban },
  ];
  const settings = [
    ...(can('member:read')
      ? [{ label: 'Members', href: `${home}/settings/members`, icon: Users }]
      : []),
    ...(can('billing:read')
      ? [{ label: 'Billing', href: `${home}/settings/billing`, icon: CreditCard }]
      : []),
    ...(can('workspace:update')
      ? [{ label: 'Settings', href: `${home}/settings`, icon: Settings }]
      : []),
  ];
  const navLink = (item: NavItem) => (
    <NavLink
      key={item.href}
      {...item}
      active={pathname === item.href}
      collapsed={collapsed}
      onNavigate={onNavigate}
    />
  );

  return (
    <aside
      className={cn(
        'bg-card flex h-dvh flex-col border-r transition-[width] duration-200',
        collapsed ? 'w-16' : 'w-64',
      )}
      data-testid="sidebar"
    >
      <Link
        href="/"
        onClick={onNavigate}
        className="hover:bg-accent flex h-14 shrink-0 items-center gap-3 border-b px-4"
        aria-label={`${name}, switch workspace`}
      >
        <span className="bg-primary text-primary-foreground flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold">
          {name[0]?.toUpperCase()}
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{name}</span>
            <span className="text-muted-foreground block text-xs capitalize">{plan} plan</span>
          </span>
        )}
      </Link>

      <nav aria-label="Workspace" className="flex-1 space-y-1 overflow-y-auto p-2">
        {main.map(navLink)}

        {!collapsed && (
          <div className="space-y-3 pt-4">
            <p className="text-muted-foreground px-3 text-xs font-semibold tracking-wider uppercase">
              Boards
            </p>
            {projects?.every((p) => p.boards.length === 0) && (
              <p className="text-muted-foreground px-3 text-xs">No boards yet</p>
            )}
            {projects
              ?.filter((p) => p.boards.length > 0)
              .map((project) => (
                <div key={project.id}>
                  <p className="text-muted-foreground flex items-center gap-2 px-3 pb-1 text-xs">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: project.color }}
                    />
                    <span className="truncate">{project.name}</span>
                  </p>
                  {project.boards.map((board) =>
                    navLink({
                      label: board.name,
                      href: `${home}/boards/${board.id}`,
                      icon: Columns3,
                    }),
                  )}
                </div>
              ))}
          </div>
        )}

        {settings.length > 0 && <Separator className="my-2" />}
        {settings.map(navLink)}
      </nav>

      {!onNavigate && (
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center gap-2"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <ChevronsLeft className="h-4 w-4" />
            )}
            {!collapsed && 'Collapse'}
          </Button>
        </div>
      )}
    </aside>
  );
}

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

function NavLink({
  label,
  href,
  icon: Icon,
  active,
  collapsed,
  onNavigate,
}: NavItem & { active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        'hover:bg-accent flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
        collapsed && 'justify-center px-0',
        active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}
