"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FolderKanban,
  Columns3,
  Users,
  Settings,
  ChevronsLeft,
  ChevronsRight,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/store/workspace-store";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebar, currentWorkspace, boards, projects } =
    useWorkspaceStore();

  const workspaceSlug = currentWorkspace?.slug ?? "default";

  const mainNav: NavItem[] = [
    {
      label: "Dashboard",
      href: `/${workspaceSlug}`,
      icon: LayoutDashboard,
    },
    {
      label: "Projects",
      href: `/${workspaceSlug}/projects`,
      icon: FolderKanban,
    },
  ];

  const settingsNav: NavItem[] = [
    {
      label: "Members",
      href: `/${workspaceSlug}/settings/members`,
      icon: Users,
    },
    {
      label: "Settings",
      href: `/${workspaceSlug}/settings`,
      icon: Settings,
    },
  ];

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        className={cn(
          "flex h-screen flex-col border-r bg-card transition-all duration-200",
          sidebarCollapsed ? "w-16" : "w-64"
        )}
        data-testid="sidebar"
      >
        {/* Workspace header */}
        <div className="flex h-14 items-center gap-3 border-b px-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary">
            <span className="text-sm font-bold text-primary-foreground">
              {currentWorkspace?.name?.[0] ?? "N"}
            </span>
          </div>
          {!sidebarCollapsed && (
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-sm font-semibold">
                {currentWorkspace?.name ?? "Notch"}
              </p>
              <p className="truncate text-xs text-muted-foreground capitalize">
                {currentWorkspace?.plan ?? "Free"} plan
              </p>
            </div>
          )}
        </div>

        {/* Main navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          <div className="space-y-1">
            {mainNav.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                isActive={pathname === item.href}
                collapsed={sidebarCollapsed}
              />
            ))}
          </div>

          {/* Boards section */}
          {!sidebarCollapsed && (
            <div className="pt-4">
              <div className="flex items-center justify-between px-3 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Boards
                </span>
                <Button variant="ghost" size="icon" className="h-5 w-5">
                  <Plus className="h-3 w-3" />
                  <span className="sr-only">Create board</span>
                </Button>
              </div>
              <div className="space-y-0.5">
                {boards.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">
                    No boards yet
                  </p>
                ) : (
                  boards.slice(0, 8).map((board) => (
                    <Link
                      key={board.id}
                      href={`/${workspaceSlug}/boards/${board.id}`}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-accent",
                        pathname.includes(`/boards/${board.id}`) &&
                          "bg-accent text-accent-foreground font-medium"
                      )}
                    >
                      <Columns3 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{board.name}</span>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Projects section */}
          {!sidebarCollapsed && (
            <div className="pt-4">
              <div className="flex items-center justify-between px-3 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Projects
                </span>
                <Button variant="ghost" size="icon" className="h-5 w-5">
                  <Plus className="h-3 w-3" />
                  <span className="sr-only">Create project</span>
                </Button>
              </div>
              <div className="space-y-0.5">
                {projects.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">
                    No projects yet
                  </p>
                ) : (
                  projects.slice(0, 6).map((project) => (
                    <Link
                      key={project.id}
                      href={`/${workspaceSlug}/projects`}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-accent"
                      )}
                    >
                      <div
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: project.color }}
                      />
                      <span className="truncate">{project.name}</span>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}

          <Separator className="my-2" />

          <div className="space-y-1">
            {settingsNav.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                isActive={pathname === item.href}
                collapsed={sidebarCollapsed}
              />
            ))}
          </div>
        </nav>

        {/* Collapse toggle */}
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleSidebar}
            className={cn("w-full justify-start gap-2", sidebarCollapsed && "justify-center")}
            data-testid="sidebar-toggle"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronsLeft className="h-4 w-4" />
                <span>Collapse</span>
              </>
            )}
          </Button>
        </div>
      </aside>
    </TooltipProvider>
  );
}

function NavLink({
  item,
  isActive,
  collapsed,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
}) {
  const Icon = item.icon;

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href={item.href}
            className={cn(
              "flex h-9 w-full items-center justify-center rounded-md transition-colors hover:bg-accent",
              isActive && "bg-accent text-accent-foreground"
            )}
            aria-label={item.label}
          >
            <Icon className="h-4 w-4" />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">
          <p>{item.label}</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Link
      href={item.href}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent",
        isActive
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:text-foreground"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}
