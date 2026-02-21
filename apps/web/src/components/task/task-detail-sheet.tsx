'use client';

import { useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  Calendar,
  User,
  Tag,
  Flag,
  MessageSquare,
  CheckSquare,
  Clock,
  MoreHorizontal,
} from 'lucide-react';

interface TaskDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: {
    id: string;
    title: string;
    description: string | null;
    priority: string;
    status: string;
    assignee?: { name: string; avatarUrl: string | null } | null;
    labels: Array<{ id: string; name: string; color: string }>;
    dueDate: string | null;
    subtasks: Array<{ id: string; title: string; completed: boolean }>;
    comments: Array<{
      id: string;
      content: string;
      author: { name: string };
      createdAt: string;
    }>;
  } | null;
}

const PRIORITY_CONFIG: Record<string, { label: string; color: string }> = {
  urgent: { label: 'Urgent', color: 'bg-red-500/10 text-red-500' },
  high: { label: 'High', color: 'bg-orange-500/10 text-orange-500' },
  medium: { label: 'Medium', color: 'bg-yellow-500/10 text-yellow-500' },
  low: { label: 'Low', color: 'bg-blue-500/10 text-blue-500' },
  none: { label: 'None', color: 'bg-gray-500/10 text-gray-500' },
};

export function TaskDetailSheet({ open, onOpenChange, task }: TaskDetailSheetProps) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [newComment, setNewComment] = useState('');

  if (!task) return null;

  const priority = PRIORITY_CONFIG[task.priority] ?? PRIORITY_CONFIG['none'];
  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[600px] overflow-y-auto sm:max-w-[600px]">
        <SheetHeader>
          <SheetTitle className="sr-only">Task Details</SheetTitle>
        </SheetHeader>

        <div className="space-y-6 py-4">
          {/* Title */}
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="border-none text-xl font-bold shadow-none focus-visible:ring-0"
            placeholder="Task title"
          />

          {/* Metadata */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-center gap-2">
              <User className="text-muted-foreground h-4 w-4" />
              <span className="text-muted-foreground">Assignee</span>
            </div>
            <div className="flex items-center gap-2">
              {task.assignee ? (
                <>
                  <Avatar className="h-5 w-5">
                    <AvatarFallback className="text-xs">
                      {task.assignee.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <span>{task.assignee.name}</span>
                </>
              ) : (
                <span className="text-muted-foreground">Unassigned</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Flag className="text-muted-foreground h-4 w-4" />
              <span className="text-muted-foreground">Priority</span>
            </div>
            <Badge className={priority.color}>{priority.label}</Badge>

            <div className="flex items-center gap-2">
              <Calendar className="text-muted-foreground h-4 w-4" />
              <span className="text-muted-foreground">Due Date</span>
            </div>
            <span>{task.dueDate ?? 'No due date'}</span>

            <div className="flex items-center gap-2">
              <Tag className="text-muted-foreground h-4 w-4" />
              <span className="text-muted-foreground">Labels</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {task.labels.length > 0 ? (
                task.labels.map((label) => (
                  <Badge key={label.id} style={{ backgroundColor: label.color + '20', color: label.color }}>
                    {label.name}
                  </Badge>
                ))
              ) : (
                <span className="text-muted-foreground">No labels</span>
              )}
            </div>
          </div>

          <Separator />

          {/* Description */}
          <div>
            <h3 className="mb-2 font-semibold">Description</h3>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="bg-muted/50 min-h-[100px] w-full rounded-md border p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="Add a description..."
            />
          </div>

          <Separator />

          {/* Subtasks */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold">
                <CheckSquare className="mr-1 inline h-4 w-4" />
                Subtasks ({completedSubtasks}/{task.subtasks.length})
              </h3>
              <Button variant="ghost" size="sm">
                Add
              </Button>
            </div>
            {task.subtasks.length > 0 ? (
              <div className="space-y-2">
                {task.subtasks.map((subtask) => (
                  <label
                    key={subtask.id}
                    className="flex cursor-pointer items-center gap-2 rounded p-1 hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      checked={subtask.completed}
                      readOnly
                      className="h-4 w-4 rounded"
                    />
                    <span className={subtask.completed ? 'line-through opacity-60' : ''}>
                      {subtask.title}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">No subtasks yet.</p>
            )}
          </div>

          <Separator />

          {/* Comments */}
          <div>
            <h3 className="mb-3 font-semibold">
              <MessageSquare className="mr-1 inline h-4 w-4" />
              Comments ({task.comments.length})
            </h3>
            <div className="space-y-3">
              {task.comments.map((comment) => (
                <div key={comment.id} className="rounded-lg border p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Avatar className="h-6 w-6">
                        <AvatarFallback className="text-xs">
                          {comment.author.name.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm font-medium">{comment.author.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Clock className="text-muted-foreground h-3 w-3" />
                      <span className="text-muted-foreground text-xs">{comment.createdAt}</span>
                    </div>
                  </div>
                  <p className="text-sm">{comment.content}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Input
                placeholder="Write a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
              />
              <Button size="sm" disabled={!newComment.trim()}>
                Send
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
