"use client";

import { useState, useCallback } from "react";
import {
  DragDropContext,
  Droppable,
  type DropResult,
} from "@hello-pangea/dnd";
import { AnimatePresence, motion } from "framer-motion";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BoardColumn } from "./board-column";
import { AddTaskDialog } from "./add-task-dialog";
import { generateId } from "@/lib/utils";

export interface TaskCard {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  labels: { id: string; name: string; color: string }[];
  assignee: { id: string; name: string; avatarUrl?: string } | null;
  dueDate: string | null;
  commentCount: number;
  subtaskCount: number;
  subtaskCompleted: number;
  order: number;
}

export interface Column {
  id: string;
  name: string;
  color: string;
  cards: TaskCard[];
  order: number;
}

const INITIAL_COLUMNS: Column[] = [
  {
    id: "col-todo",
    name: "To Do",
    color: "#94a3b8",
    order: 0,
    cards: [
      {
        id: "task-1",
        title: "Design new landing page",
        description: "Create mockups for the new marketing landing page",
        priority: "high",
        labels: [{ id: "l1", name: "Design", color: "#8b5cf6" }],
        assignee: { id: "u1", name: "Sarah Kim" },
        dueDate: new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString(),
        commentCount: 3,
        subtaskCount: 4,
        subtaskCompleted: 1,
        order: 0,
      },
      {
        id: "task-2",
        title: "Write API documentation",
        description: "Document all REST endpoints for the v2 API",
        priority: "medium",
        labels: [{ id: "l2", name: "Docs", color: "#06b6d4" }],
        assignee: { id: "u3", name: "Mike Chen" },
        dueDate: null,
        commentCount: 1,
        subtaskCount: 0,
        subtaskCompleted: 0,
        order: 1,
      },
      {
        id: "task-3",
        title: "Set up error tracking",
        description: "Integrate Sentry for error monitoring",
        priority: "low",
        labels: [{ id: "l3", name: "DevOps", color: "#f59e0b" }],
        assignee: null,
        dueDate: null,
        commentCount: 0,
        subtaskCount: 2,
        subtaskCompleted: 0,
        order: 2,
      },
    ],
  },
  {
    id: "col-in-progress",
    name: "In Progress",
    color: "#3b82f6",
    order: 1,
    cards: [
      {
        id: "task-4",
        title: "Implement authentication flow",
        description: "Build login, register, and password reset flows",
        priority: "urgent",
        labels: [
          { id: "l4", name: "Backend", color: "#ef4444" },
          { id: "l5", name: "Frontend", color: "#22c55e" },
        ],
        assignee: { id: "u1", name: "Alex Johnson" },
        dueDate: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
        commentCount: 7,
        subtaskCount: 6,
        subtaskCompleted: 4,
        order: 0,
      },
      {
        id: "task-5",
        title: "Database schema migration",
        description: "Migrate user tables to new schema",
        priority: "high",
        labels: [{ id: "l4", name: "Backend", color: "#ef4444" }],
        assignee: { id: "u2", name: "Emily Davis" },
        dueDate: new Date(Date.now() + 1000 * 60 * 60 * 72).toISOString(),
        commentCount: 2,
        subtaskCount: 3,
        subtaskCompleted: 1,
        order: 1,
      },
    ],
  },
  {
    id: "col-review",
    name: "In Review",
    color: "#f59e0b",
    order: 2,
    cards: [
      {
        id: "task-6",
        title: "Onboarding flow improvements",
        description: "Redesign the user onboarding experience",
        priority: "medium",
        labels: [{ id: "l1", name: "Design", color: "#8b5cf6" }],
        assignee: { id: "u1", name: "Sarah Kim" },
        dueDate: null,
        commentCount: 5,
        subtaskCount: 3,
        subtaskCompleted: 3,
        order: 0,
      },
    ],
  },
  {
    id: "col-done",
    name: "Done",
    color: "#22c55e",
    order: 3,
    cards: [
      {
        id: "task-7",
        title: "Setup CI/CD pipeline",
        description: "Configure GitHub Actions for automated testing and deployment",
        priority: "high",
        labels: [{ id: "l3", name: "DevOps", color: "#f59e0b" }],
        assignee: { id: "u3", name: "Mike Chen" },
        dueDate: null,
        commentCount: 4,
        subtaskCount: 5,
        subtaskCompleted: 5,
        order: 0,
      },
      {
        id: "task-8",
        title: "Project scaffolding",
        description: "Initialize monorepo with Next.js and NestJS",
        priority: "medium",
        labels: [{ id: "l3", name: "DevOps", color: "#f59e0b" }],
        assignee: { id: "u1", name: "Alex Johnson" },
        dueDate: null,
        commentCount: 2,
        subtaskCount: 0,
        subtaskCompleted: 0,
        order: 1,
      },
    ],
  },
];

interface KanbanBoardProps {
  boardId: string;
  workspaceSlug: string;
}

export function KanbanBoard({ boardId, workspaceSlug }: KanbanBoardProps) {
  const [columns, setColumns] = useState<Column[]>(INITIAL_COLUMNS);
  const [addColumnMode, setAddColumnMode] = useState(false);
  const [newColumnName, setNewColumnName] = useState("");
  const [addTaskColumnId, setAddTaskColumnId] = useState<string | null>(null);

  const handleDragEnd = useCallback(
    (result: DropResult) => {
      const { source, destination, type } = result;

      if (!destination) return;
      if (
        source.droppableId === destination.droppableId &&
        source.index === destination.index
      ) {
        return;
      }

      // Column reordering
      if (type === "COLUMN") {
        setColumns((prev) => {
          const newColumns = [...prev];
          const [moved] = newColumns.splice(source.index, 1);
          if (moved) {
            newColumns.splice(destination.index, 0, moved);
          }
          return newColumns.map((col, idx) => ({ ...col, order: idx }));
        });
        toast.success("Column reordered");
        return;
      }

      // Card reordering
      setColumns((prev) => {
        const newColumns = prev.map((col) => ({
          ...col,
          cards: [...col.cards],
        }));

        const sourceCol = newColumns.find((c) => c.id === source.droppableId);
        const destCol = newColumns.find((c) => c.id === destination.droppableId);

        if (!sourceCol || !destCol) return prev;

        const [movedCard] = sourceCol.cards.splice(source.index, 1);
        if (!movedCard) return prev;

        destCol.cards.splice(destination.index, 0, movedCard);

        // Recalculate order values
        destCol.cards = destCol.cards.map((card, idx) => ({
          ...card,
          order: idx,
        }));

        if (sourceCol.id !== destCol.id) {
          sourceCol.cards = sourceCol.cards.map((card, idx) => ({
            ...card,
            order: idx,
          }));
        }

        return newColumns;
      });

      if (source.droppableId !== destination.droppableId) {
        toast.success("Task moved");
      }
    },
    []
  );

  const handleAddColumn = useCallback(() => {
    if (!newColumnName.trim()) return;

    const newColumn: Column = {
      id: generateId(),
      name: newColumnName.trim(),
      color: "#94a3b8",
      cards: [],
      order: columns.length,
    };

    setColumns((prev) => [...prev, newColumn]);
    setNewColumnName("");
    setAddColumnMode(false);
    toast.success(`Column "${newColumn.name}" added`);
  }, [newColumnName, columns.length]);

  const handleAddTask = useCallback(
    (columnId: string, task: Omit<TaskCard, "id" | "order">) => {
      setColumns((prev) =>
        prev.map((col) => {
          if (col.id !== columnId) return col;
          const newCard: TaskCard = {
            ...task,
            id: generateId(),
            order: col.cards.length,
          };
          return { ...col, cards: [...col.cards, newCard] };
        })
      );
      toast.success("Task created");
    },
    []
  );

  const handleDeleteTask = useCallback((columnId: string, taskId: string) => {
    setColumns((prev) =>
      prev.map((col) => {
        if (col.id !== columnId) return col;
        return {
          ...col,
          cards: col.cards
            .filter((c) => c.id !== taskId)
            .map((c, idx) => ({ ...c, order: idx })),
        };
      })
    );
    toast.success("Task deleted");
  }, []);

  const handleDeleteColumn = useCallback((columnId: string) => {
    setColumns((prev) =>
      prev
        .filter((c) => c.id !== columnId)
        .map((c, idx) => ({ ...c, order: idx }))
    );
    toast.success("Column removed");
  }, []);

  return (
    <div className="flex h-full flex-col" data-testid="kanban-board">
      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="board" direction="horizontal" type="COLUMN">
          {(provided) => (
            <div
              ref={provided.innerRef}
              {...provided.droppableProps}
              className="flex h-full gap-4 overflow-x-auto p-6"
              data-testid="kanban-columns-container"
            >
              <AnimatePresence mode="popLayout">
                {columns.map((column, index) => (
                  <BoardColumn
                    key={column.id}
                    column={column}
                    index={index}
                    onAddTask={() => setAddTaskColumnId(column.id)}
                    onDeleteTask={(taskId) =>
                      handleDeleteTask(column.id, taskId)
                    }
                    onDeleteColumn={() => handleDeleteColumn(column.id)}
                  />
                ))}
              </AnimatePresence>
              {provided.placeholder}

              {/* Add column */}
              <div className="w-72 shrink-0" data-testid="kanban-add-column">
                {addColumnMode ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="rounded-xl border bg-card p-3"
                  >
                    <Input
                      placeholder="Column name..."
                      value={newColumnName}
                      onChange={(e) => setNewColumnName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddColumn();
                        if (e.key === "Escape") {
                          setAddColumnMode(false);
                          setNewColumnName("");
                        }
                      }}
                      autoFocus
                    />
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        onClick={handleAddColumn}
                        disabled={!newColumnName.trim()}
                      >
                        Add Column
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setAddColumnMode(false);
                          setNewColumnName("");
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </motion.div>
                ) : (
                  <Button
                    variant="outline"
                    className="h-12 w-full justify-start border-dashed text-muted-foreground hover:text-foreground"
                    onClick={() => setAddColumnMode(true)}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add Column
                  </Button>
                )}
              </div>
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {/* Add task dialog */}
      <AddTaskDialog
        open={addTaskColumnId !== null}
        onOpenChange={(open) => {
          if (!open) setAddTaskColumnId(null);
        }}
        onSubmit={(task) => {
          if (addTaskColumnId) {
            handleAddTask(addTaskColumnId, task);
            setAddTaskColumnId(null);
          }
        }}
        columnName={
          columns.find((c) => c.id === addTaskColumnId)?.name ?? "Column"
        }
      />
    </div>
  );
}
