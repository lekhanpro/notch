'use client';

import { ChevronDown, LayoutGrid, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { NotificationCenter } from '@/components/notifications/notification-center';
import { PersonAvatar } from '@/components/person';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import { useSession, useSignOut } from '@/hooks/use-session';

export function TopBar({ onMenu, onSearch }: { onMenu: () => void; onSearch: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { data: user } = useSession();
  const signOut = useSignOut();

  return (
    <header
      className="bg-card flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4"
      data-testid="top-bar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={onMenu}
          aria-label="Menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <Button
          variant="outline"
          className="text-muted-foreground h-8 gap-2 px-3 text-sm font-normal sm:w-64 sm:justify-start"
          onClick={onSearch}
          aria-label="Search"
          data-testid="search-input"
        >
          <Search className="h-4 w-4" />
          <span className="hidden sm:inline">Search…</span>
          <kbd className="bg-muted ml-auto hidden rounded border px-1.5 py-0.5 text-[10px] sm:inline">
            Ctrl K
          </kbd>
        </Button>
      </div>

      <div className="flex items-center gap-1">
        <NotificationCenter />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          aria-label="Switch between light and dark"
          data-testid="theme-toggle"
        >
          <Moon className="h-4 w-4 dark:hidden" />
          <Sun className="hidden h-4 w-4 dark:block" />
        </Button>
        <Separator orientation="vertical" className="mx-1 h-6" />

        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="gap-2 px-2" aria-label={`Account: ${user.name}`}>
                <PersonAvatar person={user} className="h-7 w-7" />
                <span className="hidden text-sm font-medium md:inline">{user.name}</span>
                <ChevronDown className="text-muted-foreground h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <p className="truncate text-sm font-medium">{user.name}</p>
                <p className="text-muted-foreground truncate text-xs font-normal">{user.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/">
                  <LayoutGrid className="mr-2 h-4 w-4" />
                  Your workspaces
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void signOut()} data-testid="auth-logout">
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
