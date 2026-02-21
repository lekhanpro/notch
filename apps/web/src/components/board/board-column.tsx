"use client";

import { Draggable, Droppable } from "@hello-pangea/dnd";
import { AnimatePresence, motion } from "framer-motion";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TaskCard } from "./task-card";
import type { Column } from "./kanban-board";

interface BoardColumnProps {
  column: Column;
  index: number;
  onAddTask: () => void;
  onDeleteTask: (taskId: string) => void;
  onDeleteColumn: () => void;
}

const cardVariants = {
  initial: { opacity: 0, scale: 0.96, y: 8 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    transition: { duration: 0.15 },
  },
};

export function BoardColumn({
  column,
  index,
  onAddTask,
  onDeleteTask,
  onDeleteColumn,
}: BoardColumnProps) {
  return (
    <Draggable draggableId={column.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          className="w-72 shrink-0"
          data-testid={`kanban-column-${column.id}`}
        >
          <motion.div
            layout
            className={`flex h-full max-h-[calc(100vh-12rem)] flex-col rounded-xl border bg-muted/30 ${
              snapshot.isDragging ? "shadow-lg ring-2 ring-primary/20" : ""
            }`}
          >
            {/* Column header */}
            <div
              {...provided.dragHandleProps}
              className="flex items-center justify-between px-3 py-2.5 cursor-grab active:cursor-grabbing"
              role="button"
              aria-roledescription="sortable column"
              aria-label={`${column.name} column, ${column.cards.length} tasks`}
            >
              <div className="flex items-center gap-2">
                <div
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: column.color }}
                />
                <h3 className="text-sm font-semibold">{column.name}</h3>
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground">
                  {column.cards.length}
                </span>
              </div>

              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={onAddTask}
                  aria-label={`Add task to ${column.name}`}
                  data-testid={`kanban-add-card-${column.id}`}
                >
                  <Plus className="h-4 w-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7">
                      <MoreHorizontal className="h-4 w-4" />
                      <span className="sr-only">Column options</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={onAddTask}>
                      <Plus className="mr-2 h-4 w-4" />
                      Add task
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={onDeleteColumn}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete column
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Cards droppable area */}
            <Droppable droppableId={column.id} type="CARD">
              {(droppableProvided, droppableSnapshot) => (
                <div
                  ref={droppableProvided.innerRef}
                  {...droppableProvided.droppableProps}
                  className={`flex-1 space-y-2 overflow-y-auto px-2 pb-2 ${
                    droppableSnapshot.isDraggingOver ? "bg-accent/30 rounded-lg" : ""
                  }`}
                  style={{ minHeight: 40 }}
                >
                  <AnimatePresence mode="popLayout">
                    {column.cards.map((card, cardIndex) => (
                      <motion.div
                        key={card.id}
                        variants={cardVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                        layout
                      >
                        <TaskCard
                          card={card}
                          index={cardIndex}
                          columnId={column.id}
                          onDelete={() => onDeleteTask(card.id)}
                        />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {droppableProvided.placeholder}

                  {/* Empty state */}
                  {column.cards.length === 0 && !droppableSnapshot.isDraggingOver && (
                    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-8">
                      <p className="text-xs text-muted-foreground">
                        No tasks yet
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2 text-xs"
                        onClick={onAddTask}
                      >
                        <Plus className="mr-1 h-3 w-3" />
                        Add a task
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Droppable>
          </motion.div>
        </div>
      )}
    </Draggable>
  );
}
