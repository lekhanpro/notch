"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  LayoutDashboard,
  FolderKanban,
  Columns3,
  Users,
  Settings,
  Plus,
  Search,
  ArrowRight,
  Sun,
  Moon,
  Keyboard,
  Bell,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useWorkspaceStore } from "@/store/workspace-store";

export function CommandPalette() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { currentWorkspace, boards, projects } = useWorkspaceStore();
  const [open, setOpen] = useState(false);
  const workspaceSlug = currentWorkspace?.slug ?? "default";

  const toggle = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        toggle();
      }
      if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, toggle]);

  function runCommand(command: () => void) {
    setOpen(false);
    command();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" data-testid="cmd-palette-open">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      {/* Command dialog */}
      <div className="fixed left-1/2 top-[20%] z-50 w-full max-w-lg -translate-x-1/2">
        <Command
          className="rounded-xl border bg-popover shadow-2xl"
          data-testid="cmd-palette-dialog"
          label="Command palette"
        >
          <div className="flex items-center border-b px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
            <Command.Input
              placeholder="Type a command or search..."
              className="flex h-12 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="cmd-palette-input"
              autoFocus
            />
          </div>

          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </Command.Empty>

            {/* Navigation */}
            <Command.Group heading="Navigation" className="px-1 py-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
              <CommandItem
                onSelect={() => runCommand(() => router.push(`/${workspaceSlug}`))}
                icon={LayoutDashboard}
                label="Go to Dashboard"
                shortcut="G H"
              />
              <CommandItem
                onSelect={() => runCommand(() => router.push(`/${workspaceSlug}/projects`))}
                icon={FolderKanban}
                label="Go to Projects"
              />
              <CommandItem
                onSelect={() => runCommand(() => router.push(`/${workspaceSlug}/settings`))}
                icon={Settings}
                label="Go to Settings"
                shortcut="G S"
              />
              <CommandItem
                onSelect={() => runCommand(() => router.push(`/${workspaceSlug}/settings/members`))}
                icon={Users}
                label="Go to Members"
              />
              <CommandItem
                onSelect={() => runCommand(() => router.push("/notifications"))}
                icon={Bell}
                label="Go to Notifications"
                shortcut="G N"
              />
            </Command.Group>

            {/* Actions */}
            <Command.Group heading="Actions" className="px-1 py-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
              <CommandItem
                onSelect={() => runCommand(() => {})}
                icon={Plus}
                label="Create new task"
                shortcut="Ctrl+N"
              />
              <CommandItem
                onSelect={() => runCommand(() => {})}
                icon={Plus}
                label="Create new project"
                shortcut="Ctrl+Shift+N"
              />
              <CommandItem
                onSelect={() => runCommand(() => {})}
                icon={Users}
                label="Invite member"
              />
            </Command.Group>

            {/* Boards */}
            {boards.length > 0 && (
              <Command.Group heading="Boards" className="px-1 py-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                {boards.map((board) => (
                  <CommandItem
                    key={board.id}
                    onSelect={() =>
                      runCommand(() =>
                        router.push(`/${workspaceSlug}/boards/${board.id}`)
                      )
                    }
                    icon={Columns3}
                    label={board.name}
                    description={board.projectName}
                  />
                ))}
              </Command.Group>
            )}

            {/* Projects */}
            {projects.length > 0 && (
              <Command.Group heading="Projects" className="px-1 py-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                {projects.map((project) => (
                  <CommandItem
                    key={project.id}
                    onSelect={() =>
                      runCommand(() =>
                        router.push(`/${workspaceSlug}/projects`)
                      )
                    }
                    icon={FolderKanban}
                    label={project.name}
                    description={project.description ?? undefined}
                  />
                ))}
              </Command.Group>
            )}

            {/* Settings */}
            <Command.Group heading="Settings" className="px-1 py-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
              <CommandItem
                onSelect={() =>
                  runCommand(() => setTheme(theme === "dark" ? "light" : "dark"))
                }
                icon={theme === "dark" ? Sun : Moon}
                label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              />
              <CommandItem
                onSelect={() => runCommand(() => {})}
                icon={Keyboard}
                label="Keyboard shortcuts"
                shortcut="Ctrl+/"
              />
            </Command.Group>
          </Command.List>

          {/* Footer */}
          <div className="flex items-center justify-between border-t px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              <span>Navigate</span>
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                ↵
              </kbd>
              <span>Select</span>
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>
              <span>Close</span>
            </div>
          </div>
        </Command>
      </div>
    </div>
  );
}

function CommandItem({
  onSelect,
  icon: Icon,
  label,
  description,
  shortcut,
}: {
  onSelect: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description?: string;
  shortcut?: string;
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50"
      data-testid={`cmd-palette-item-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="flex flex-1 items-center gap-2 overflow-hidden">
        <span className="truncate">{label}</span>
        {description && (
          <span className="truncate text-xs text-muted-foreground">
            {description}
          </span>
        )}
      </div>
      {shortcut && (
        <kbd className="ml-auto shrink-0 rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
          {shortcut}
        </kbd>
      )}
    </Command.Item>
  );
}
