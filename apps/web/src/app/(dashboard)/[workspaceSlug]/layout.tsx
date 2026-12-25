'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { CommandPalette } from '@/components/command-palette';
import { Sidebar } from '@/components/layout/sidebar';
import { TopBar } from '@/components/layout/top-bar';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/hooks/use-session';
import { WorkspaceContext } from '@/hooks/use-workspace';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const { data: session } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const workspace = session?.workspaces.find((w) => w.slug === workspaceSlug);
  const name = workspace?.name;

  useEffect(() => {
    if (name) document.title = `${name} · Notch`;
  }, [name]);

  if (!workspace) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-xl font-semibold">Workspace not found</h1>
        <p className="text-muted-foreground text-sm">
          It does not exist, or you are not a member of it.
        </p>
        <Button asChild>
          <Link href="/">Your workspaces</Link>
        </Button>
      </main>
    );
  }

  return (
    // The key drops all component state when switching to another workspace.
    <WorkspaceContext value={workspace} key={workspace.id}>
      <div className="bg-background flex h-dvh overflow-hidden">
        <div className="hidden md:block">
          <Sidebar />
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-64 p-0" aria-describedby={undefined}>
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onMenu={() => setMenuOpen(true)} onSearch={() => setPaletteOpen(true)} />
          <main className="flex-1 overflow-y-auto">{children}</main>
        </div>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </WorkspaceContext>
  );
}
