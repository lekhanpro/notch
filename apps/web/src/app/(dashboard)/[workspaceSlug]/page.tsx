"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  FolderKanban,
  Columns3,
  Users,
  Plus,
  ArrowRight,
  Clock,
  MoreHorizontal,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { getInitials, formatRelativeTime } from "@/lib/utils";

const containerVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const itemVariants = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const },
  },
};

interface ProjectData {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  boardCount: number;
  memberCount: number;
  taskCount: number;
  completedTasks: number;
  updatedAt: string;
}

const MOCK_PROJECTS: ProjectData[] = [
  {
    id: "p1",
    name: "Web Platform",
    slug: "web-platform",
    description: "Main web application and dashboard",
    color: "#6d5ce7",
    boardCount: 3,
    memberCount: 5,
    taskCount: 42,
    completedTasks: 28,
    updatedAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
  },
  {
    id: "p2",
    name: "Mobile App",
    slug: "mobile-app",
    description: "iOS and Android native applications",
    color: "#00b894",
    boardCount: 2,
    memberCount: 4,
    taskCount: 36,
    completedTasks: 12,
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  },
  {
    id: "p3",
    name: "API Services",
    slug: "api-services",
    description: "Backend API and microservices",
    color: "#e17055",
    boardCount: 2,
    memberCount: 3,
    taskCount: 28,
    completedTasks: 20,
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
  },
  {
    id: "p4",
    name: "Design System",
    slug: "design-system",
    description: "Shared UI components and design tokens",
    color: "#fdcb6e",
    boardCount: 1,
    memberCount: 2,
    taskCount: 15,
    completedTasks: 10,
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
];

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarUrl?: string;
}

const MOCK_MEMBERS: TeamMember[] = [
  { id: "m1", name: "Alex Johnson", email: "alex@example.com", role: "Owner" },
  { id: "m2", name: "Sarah Kim", email: "sarah@example.com", role: "Admin" },
  { id: "m3", name: "Mike Chen", email: "mike@example.com", role: "Member" },
  { id: "m4", name: "Emily Davis", email: "emily@example.com", role: "Member" },
  { id: "m5", name: "James Wilson", email: "james@example.com", role: "Member" },
];

export default function WorkspaceOverviewPage() {
  const params = useParams();
  const workspaceSlug = params.workspaceSlug as string;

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
          <h1 className="text-2xl font-bold tracking-tight">Workspace Overview</h1>
          <p className="text-muted-foreground">
            Manage your projects, boards, and team all in one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline">
            <Users className="mr-2 h-4 w-4" />
            Invite
          </Button>
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            New Project
          </Button>
        </div>
      </motion.div>

      {/* Projects grid */}
      <motion.div variants={itemVariants}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Projects</h2>
          <Link
            href={`/${workspaceSlug}/projects`}
            className="flex items-center gap-1 text-sm text-primary hover:underline"
          >
            View all
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MOCK_PROJECTS.map((project) => {
            const progressPercent = Math.round(
              (project.completedTasks / project.taskCount) * 100
            );
            return (
              <Card
                key={project.id}
                className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-primary/30"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-3 w-3 rounded-sm"
                        style={{ backgroundColor: project.color }}
                      />
                      <CardTitle className="text-sm">{project.name}</CardTitle>
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 -mr-2">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardDescription className="text-xs line-clamp-2">
                    {project.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Progress bar */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                      <span>Progress</span>
                      <span>{progressPercent}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted">
                      <div
                        className="h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: `${progressPercent}%`,
                          backgroundColor: project.color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Columns3 className="h-3 w-3" />
                        {project.boardCount}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {project.memberCount}
                      </span>
                    </div>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatRelativeTime(project.updatedAt)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </motion.div>

      {/* Team members */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Team Members</CardTitle>
            <Link
              href={`/${workspaceSlug}/settings/members`}
              className="text-sm text-primary hover:underline"
            >
              Manage
            </Link>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MOCK_MEMBERS.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center gap-3 rounded-lg border p-3"
                >
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={member.avatarUrl} />
                    <AvatarFallback className="text-xs">
                      {getInitials(member.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {member.role}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  );
}
