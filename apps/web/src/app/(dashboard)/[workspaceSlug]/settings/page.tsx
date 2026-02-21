'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useWorkspace } from '@/hooks/use-workspace';

export default function WorkspaceSettingsPage() {
  const { workspace } = useWorkspace();
  const [name, setName] = useState(workspace?.name ?? '');
  const [slug, setSlug] = useState(workspace?.slug ?? '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    // API call to update workspace
    setSaving(false);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold">Workspace Settings</h1>
        <p className="text-muted-foreground">Manage your workspace configuration.</p>
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">General</h2>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">Workspace Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" />
          </div>
          <div>
            <label className="text-sm font-medium">URL Slug</label>
            <Input value={slug} onChange={(e) => setSlug(e.target.value)} className="mt-1" />
            <p className="text-muted-foreground mt-1 text-xs">
              Your workspace URL: notch.app/{slug}
            </p>
          </div>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </Card>

      <Separator />

      <Card className="border-destructive p-6">
        <h2 className="text-destructive mb-2 text-lg font-semibold">Danger Zone</h2>
        <p className="text-muted-foreground mb-4 text-sm">
          Permanently delete this workspace and all its data. This action cannot be undone.
        </p>
        <Button variant="destructive">Delete Workspace</Button>
      </Card>
    </div>
  );
}
