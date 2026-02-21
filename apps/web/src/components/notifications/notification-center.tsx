"use client";

import { useState, useCallback } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  MessageSquare,
  UserPlus,
  ArrowRight,
  Clock,
  CircleCheck,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn, formatRelativeTime } from "@/lib/utils";

type NotificationType =
  | "task_assigned"
  | "task_updated"
  | "mentioned"
  | "project_invite"
  | "due_date"
  | "task_completed";

interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  description: string;
  isRead: boolean;
  createdAt: string;
  link?: string;
}

type NotificationCategory = "all" | "mentions" | "assigned" | "watching";

const MOCK_NOTIFICATIONS: Notification[] = [
  {
    id: "1",
    type: "task_assigned",
    title: "New task assigned",
    description: 'You were assigned to "Implement auth flow"',
    isRead: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    link: "/boards/1",
  },
  {
    id: "2",
    type: "mentioned",
    title: "Mentioned in comment",
    description: "Alex mentioned you in a comment on \"API design\"",
    isRead: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    link: "/boards/1",
  },
  {
    id: "3",
    type: "task_completed",
    title: "Task completed",
    description: '"Setup CI/CD pipeline" was moved to Done',
    isRead: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  },
  {
    id: "4",
    type: "due_date",
    title: "Due date approaching",
    description: '"Design review" is due in 24 hours',
    isRead: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
  },
  {
    id: "5",
    type: "project_invite",
    title: "Project invitation",
    description: "You were invited to join \"Mobile App\"",
    isRead: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
];

const NOTIFICATION_ICONS: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  task_assigned: UserPlus,
  task_updated: ArrowRight,
  mentioned: MessageSquare,
  project_invite: UserPlus,
  due_date: Clock,
  task_completed: CircleCheck,
};

interface NotificationCenterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NotificationCenter({ open, onOpenChange }: NotificationCenterProps) {
  const [notifications, setNotifications] = useState<Notification[]>(MOCK_NOTIFICATIONS);
  const [category, setCategory] = useState<NotificationCategory>("all");

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filteredNotifications = notifications.filter((n) => {
    if (category === "all") return true;
    if (category === "mentions") return n.type === "mentioned";
    if (category === "assigned") return n.type === "task_assigned";
    if (category === "watching")
      return n.type === "task_updated" || n.type === "task_completed";
    return true;
  });

  const markAsRead = useCallback(
    (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
    },
    []
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, []);

  const categories: { value: NotificationCategory; label: string }[] = [
    { value: "all", label: "All" },
    { value: "mentions", label: "Mentions" },
    { value: "assigned", label: "Assigned" },
    { value: "watching", label: "Watching" },
  ];

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
          data-testid="notif-open-panel"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground"
              data-testid="notif-badge-count"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-96 p-0"
        data-testid="notification-panel"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="text-sm font-semibold">Notifications</h3>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={markAllAsRead}
              data-testid="notif-mark-all-read"
            >
              <CheckCheck className="mr-1 h-3 w-3" />
              Mark all read
            </Button>
          )}
        </div>

        {/* Category filter */}
        <div className="flex gap-1 border-b px-4 py-2">
          {categories.map((cat) => (
            <button
              key={cat.value}
              onClick={() => setCategory(cat.value)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                category === cat.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
              data-testid={`notif-filter-${cat.value}`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Notification list */}
        <div className="max-h-80 overflow-y-auto">
          {filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8">
              <Bell className="mb-2 h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">No notifications</p>
            </div>
          ) : (
            filteredNotifications.map((notification) => {
              const Icon = NOTIFICATION_ICONS[notification.type];
              return (
                <div
                  key={notification.id}
                  className={cn(
                    "flex gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-accent/50",
                    !notification.isRead && "bg-accent/30"
                  )}
                  data-testid={`notification-item-${notification.id}`}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      !notification.isRead ? "bg-primary/10" : "bg-muted"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        !notification.isRead ? "text-primary" : "text-muted-foreground"
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{notification.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                      {notification.description}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatRelativeTime(notification.createdAt)}
                    </p>
                  </div>
                  {!notification.isRead && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0"
                      onClick={() => markAsRead(notification.id)}
                      aria-label="Mark as read"
                      data-testid="notif-mark-read"
                    >
                      <Check className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <Separator />
        <div className="p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs"
            onClick={() => {
              onOpenChange(false);
              window.location.href = "/notifications";
            }}
          >
            View all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
