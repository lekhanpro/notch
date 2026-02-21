"use client";

import { useParams } from "next/navigation";
import { KanbanBoard } from "@/components/board/kanban-board";

export default function BoardPage() {
  const params = useParams();
  const boardId = params.boardId as string;
  const workspaceSlug = params.workspaceSlug as string;

  return (
    <div className="flex h-full flex-col" data-testid="board-page">
      {/* Board header */}
      <div className="flex items-center justify-between border-b px-6 py-3">
        <div>
          <h1 className="text-lg font-semibold" data-testid="board-title">
            Sprint Board
          </h1>
          <p className="text-xs text-muted-foreground">
            Web Platform &middot; 4 columns &middot; 12 tasks
          </p>
        </div>
      </div>

      {/* Board content */}
      <div className="flex-1 overflow-hidden">
        <KanbanBoard boardId={boardId} workspaceSlug={workspaceSlug} />
      </div>
    </div>
  );
}
