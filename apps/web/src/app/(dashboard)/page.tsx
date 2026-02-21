"use client";

import { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  FolderKanban,
  Columns3,
  Clock,
  TrendingUp,
  CheckCircle2,
  ArrowRight,
  Plus,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspaceStore } from "@/store/workspace-store";
import { formatRelativeTime, getInitials } from "@/lib/utils";

const containerVariants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { staggerChildren: 0.06 },
  },
};

const itemVariants = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const },
  },
};

interface StatCard {
  label: string;
  value: string;
  change: string;
  trend: "up" | "down" | "neutral";
  icon: React.ComponentType<{ className?: string }>;
}

const STATS: StatCard[] = [
  { label: "Total Tasks", value: "128", change: "+12%", trend: "up", icon: CheckCircle2 },
  { label: "In Progress", value: "24", change: "+3", trend: "up", icon: Clock },
  { label: "Completed This Week", value: "18", change: "+28%", trend: "up", icon: TrendingUp },
  { label: "Projects", value: "6", change: "0", trend: "neutral", icon: FolderKanban },
];

interface RecentTask {
  id: string;
  title: string;
  status: string;
  priority: "low" | "medium" | "high" | "urgent";
  assignee: { name: string; avatarUrl?: string };
  updatedAt: string;
  boardName: string;
}

const RECENT_TASKS: RecentTask[] = [
  {
    id: "1",
    title: "Implement authentication flow",
    status: "In Progress",
    priority: "high",
    assignee: { name: "Alex Johnson" },
    updatedAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    boardName: "Sprint 1",
  },
  {
    id: "2",
    title: "Design landing page mockups",
    status: "In Review",
    priority: "medium",
    assignee: { name: "Sarah Kim" },
    updatedAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    boardName: "Design",
  },
  {
    id: "3",
    title: "Setup CI/CD pipeline",
    status: "Done",
    priority: "high",
    assignee: { name: "Mike Chen" },
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    boardName: "Infrastructure",
  },
  {
    id: "4",
    title: "Write API documentation",
    status: "To Do",
    priority: "low",
    assignee: { name: "Emily Davis" },
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    boardName: "Sprint 1",
  },
  {
    id: "5",
    title: "Database schema optimization",
    status: "In Progress",
    priority: "urgent",
    assignee: { name: "Alex Johnson" },
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 8).toISOString(),
    boardName: "Infrastructure",
  },
];

interface ActivityItem {
  id: string;
  user: { name: string; avatarUrl?: string };
  action: string;
  target: string;
  createdAt: string;
}

const RECENT_ACTIVITY: ActivityItem[] = [
  {
    id: "1",
    user: { name: "Alex Johnson" },
    action: "moved",
    target: '"Auth flow" to In Progress',
    createdAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
  },
  {
    id: "2",
    user: { name: "Sarah Kim" },
    action: "completed",
    target: '"Landing page design"',
    createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
  },
  {
    id: "3",
    user: { name: "Mike Chen" },
    action: "commented on",
    target: '"CI/CD pipeline"',
    createdAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
  },
  {
    id: "4",
    user: { name: "Emily Davis" },
    action: "created",
    target: '"API docs" task',
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
  },
];

const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  medium: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  high: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  urgent: "bg-red-500/15 text-red-600 dark:text-red-400",
};

export default function DashboardPage() {
  const { currentWorkspace } = useWorkspaceStore();

  return (
    <motion.div
      className="space-y-6 p-6"
      variants={containerVariants}
      initial="initial"
      animate="animate"
    >
      {/* Header */}
      <motion.div variants={itemVariants} className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back{currentWorkspace?.name ? ` to ${currentWorkspace.name}` : ""}
          </h1>
          <p className="text-muted-foreground">
            Here&apos;s what&apos;s happening across your workspace.
          </p>
        </div>
        <Button data-testid="dashboard-new-task">
          <Plus className="mr-2 h-4 w-4" />
          New Task
        </Button>
      </motion.div>

      {/* Stats grid */}
      <motion.div variants={itemVariants} className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {STATS.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                <p className="text-xs text-muted-foreground">
                  <span
                    className={
                      stat.trend === "up"
                        ? "text-emerald-500"
                        : stat.trend === "down"
                          ? "text-destructive"
                          : ""
                    }
                  >
                    {stat.change}
                  </span>{" "}
                  from last week
                </p>
              </CardContent>
            </Card>
          );
        })}
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Recent tasks */}
        <motion.div variants={itemVariants} className="lg:col-span-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Recent Tasks</CardTitle>
              <Button variant="ghost" size="sm" className="text-xs">
                View all
                <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-1 p-0">
              {RECENT_TASKS.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center gap-4 border-b px-6 py-3 last:border-b-0 hover:bg-accent/50 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{task.title}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge
                        variant="secondary"
                        className={PRIORITY_COLORS[task.priority]}
                      >
                        {task.priority}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {task.boardName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="text-xs">
                      {task.status}
                    </Badge>
                    <Avatar className="h-6 w-6">
                      <AvatarImage src={task.assignee.avatarUrl} />
                      <AvatarFallback className="text-[10px]">
                        {getInitials(task.assignee.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatRelativeTime(task.updatedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </motion.div>

        {/* Activity feed */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Recent Activity</CardTitle>
              <Button variant="ghost" size="sm" className="text-xs">
                View all
                <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {RECENT_ACTIVITY.map((activity) => (
                <div key={activity.id} className="flex gap-3">
                  <Avatar className="h-7 w-7 shrink-0">
                    <AvatarImage src={activity.user.avatarUrl} />
                    <AvatarFallback className="text-[10px]">
                      {getInitials(activity.user.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-medium">{activity.user.name}</span>{" "}
                      <span className="text-muted-foreground">{activity.action}</span>{" "}
                      <span className="font-medium">{activity.target}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatRelativeTime(activity.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}
