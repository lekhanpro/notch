"use client";

import { useState } from "react";
import { Draggable } from "@hello-pangea/dnd";
import {
  MessageSquare,
  Calendar,
  CheckSquare,
  MoreHorizontal,
  Trash2,
  Pencil,
  ArrowUpRight,
} from "lucide-react";
import { format, isPast, isToday, isTomorrow } from "date-fns";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TaskDetailSheet } from "@/components/task/task-detail-sheet";
import { getInitials } from "@/lib/utils";
import type { TaskCard as TaskCardType } from "./kanban-board";

const PRIORITY_CONFIG = {
  low: { label: "Low", className: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  medium: { label: "Medium", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  high: { label: "High", className: "bg-orange-500/15 text-orange-600 dark:text-orange-400" },
  urgent: { label: "Urgent", className: "bg-red-500/15 text-red-600 dark:text-red-400" },
};

interface TaskCardProps {
  card: TaskCardType;
  index: number;
  columnId: string;
  onDelete: () => void;
}

function formatDueDate(dateStr: string): { text: string; isOverdue: boolean } {
  const date = new Date(dateStr);
  if (isPast(date) && !isToday(date)) {
    return { text: `Overdue: ${format(date, "MMM d")}`, isOverdue: true };
  }
  if (isToday(date)) {
    return { text: "Due today", isOverdue: false };
  }
  if (isTomorrow(date)) {
    return { text: "Due tomorrow", isOverdue: false };
  }
  return { text: format(date, "MMM d"), isOverdue: false };
}

export function TaskCard({ card, index, columnId, onDelete }: TaskCardProps) {
  const [detailOpen, setDetailOpen] = useState(false);
  const priorityCfg = PRIORITY_CONFIG[card.priority];
  const dueInfo = card.dueDate ? formatDueDate(card.dueDate) : null;

  return (
    <>
      <Draggable draggableId={card.id} index={index}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.draggableProps}
            {...provided.dragHandleProps}
            role="button"
            aria-roledescription="sortable task"
            aria-label={`${card.title}, priority ${card.priority}`}
            className={cn(
              "group cursor-grab rounded-lg border bg-card p-3 shadow-sm transition-all duration-150 hover:shadow-md hover:border-primary/30 active:cursor-grabbing",
              snapshot.isDragging && "rotate-2 shadow-lg ring-2 ring-primary/20"
            )}
            onClick={() => setDetailOpen(true)}
            data-testid={`kanban-card-${card.id}`}
          >
            {/* Labels */}
            {card.labels.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1">
                {card.labels.map((label) => (
                  <span
                    key={label.id}
                    className="inline-block h-1.5 w-8 rounded-full"
                    style={{ backgroundColor: label.color }}
                    title={label.name}
                  />
                ))}
              </div>
            )}

            {/* Title */}
            <p className="text-sm font-medium leading-snug">{card.title}</p>

            {/* Meta row */}
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Badge
                  variant="secondary"
                  className={cn("h-5 px-1.5 text-[10px]", priorityCfg.className)}
                >
                  {priorityCfg.label}
                </Badge>

                {dueInfo && (
                  <span
                    className={cn(
                      "flex items-center gap-1 text-[10px]",
                      dueInfo.isOverdue
                        ? "text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    <Calendar className="h-3 w-3" />
                    {dueInfo.text}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom row: subtasks, comments, assignee */}
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center gap-3 text-muted-foreground">
                {card.subtaskCount > 0 && (
                  <span className="flex items-center gap-1 text-[10px]">
                    <CheckSquare className="h-3 w-3" />
                    {card.subtaskCompleted}/{card.subtaskCount}
                  </span>
                )}
                {card.commentCount > 0 && (
                  <span className="flex items-center gap-1 text-[10px]">
                    <MessageSquare className="h-3 w-3" />
                    {card.commentCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {card.assignee && (
                  <Avatar className="h-5 w-5">
                    <AvatarImage src={card.assignee.avatarUrl} />
                    <AvatarFallback className="text-[8px]">
                      {getInitials(card.assignee.name)}
                    </AvatarFallback>
                  </Avatar>
                )}

                {/* Context menu (hidden until hover) */}
                <div
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-5 w-5">
                        <MoreHorizontal className="h-3 w-3" />
                        <span className="sr-only">Task options</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setDetailOpen(true)}>
                        <ArrowUpRight className="mr-2 h-4 w-4" />
                        Open
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <Pencil className="mr-2 h-4 w-4" />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={onDelete}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          </div>
        )}
      </Draggable>

      <TaskDetailSheet
        open={detailOpen}
        onOpenChange={setDetailOpen}
        task={card}
      />
    </>
  );
}
