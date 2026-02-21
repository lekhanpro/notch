"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Search,
  Grid3X3,
  List,
  MoreHorizontal,
  Columns3,
  Users,
  Clock,
  FolderKanban,
  Loader2,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRelativeTime } from "@/lib/utils";

const createProjectSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  description: z.string().max(500).optional(),
});

type CreateProjectData = z.infer<typeof createProjectSchema>;

interface Project {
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

const COLORS = [
  "#6d5ce7",
  "#00b894",
  "#e17055",
  "#fdcb6e",
  "#0984e3",
  "#e84393",
  "#00cec9",
  "#6c5ce7",
];

const MOCK_PROJECTS: Project[] = [
  {
    id: "p1",
    name: "Web Platform",
    slug: "web-platform",
    description: "Main web application and dashboard for customers",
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
    description: "Backend API microservices and infrastructure",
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
  {
    id: "p5",
    name: "DevOps",
    slug: "devops",
    description: "CI/CD, monitoring, and infrastructure automation",
    color: "#0984e3",
    boardCount: 1,
    memberCount: 2,
    taskCount: 22,
    completedTasks: 18,
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
  },
];

const containerVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const cardVariants = {
  initial: { opacity: 0, scale: 0.96 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.15 } },
};

export default function ProjectsPage() {
  const params = useParams();
  const workspaceSlug = params.workspaceSlug as string;
  const [projects, setProjects] = useState<Project[]>(MOCK_PROJECTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedColor, setSelectedColor] = useState(COLORS[0]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateProjectData>({
    resolver: zodResolver(createProjectSchema),
  });

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  async function onCreateProject(data: CreateProjectData) {
    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      const newProject: Project = {
        id: `p${Date.now()}`,
        name: data.name,
        slug: data.name.toLowerCase().replace(/\s+/g, "-"),
        description: data.description ?? "",
        color: selectedColor,
        boardCount: 0,
        memberCount: 1,
        taskCount: 0,
        completedTasks: 0,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => [newProject, ...prev]);
      setCreateOpen(false);
      reset();
      toast.success(`Project "${data.name}" created`);
    } catch {
      toast.error("Failed to create project");
    }
  }

  return (
    <div className="space-y-6 p-6" data-testid="project-list">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-muted-foreground">
            {projects.length} project{projects.length !== 1 ? "s" : ""} in this workspace
          </p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button data-testid="project-create">
              <Plus className="mr-2 h-4 w-4" />
              New Project
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Project</DialogTitle>
              <DialogDescription>
                Add a new project to organize your work.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onCreateProject)} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="project-name" className="text-sm font-medium">
                  Project name
                </label>
                <Input
                  id="project-name"
                  placeholder="e.g. Marketing Website"
                  {...register("name")}
                />
                {errors.name && (
                  <p className="text-xs text-destructive">{errors.name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="project-desc" className="text-sm font-medium">
                  Description
                </label>
                <Input
                  id="project-desc"
                  placeholder="A brief description..."
                  {...register("description")}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Color</label>
                <div className="flex gap-2">
                  {COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className="h-7 w-7 rounded-full border-2 transition-all"
                      style={{
                        backgroundColor: color,
                        borderColor: selectedColor === color ? "var(--foreground)" : "transparent",
                        transform: selectedColor === color ? "scale(1.15)" : "scale(1)",
                      }}
                      aria-label={`Select color ${color}`}
                    />
                  ))}
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Project"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search projects..."
            className="pl-8"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex items-center rounded-lg border p-0.5">
          <Button
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            size="icon"
            className="h-7 w-7"
            onClick={() => setViewMode("grid")}
            aria-label="Grid view"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="icon"
            className="h-7 w-7"
            onClick={() => setViewMode("list")}
            aria-label="List view"
          >
            <List className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Projects */}
      {filteredProjects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16" data-testid="state-empty">
          <FolderKanban className="mb-4 h-12 w-12 text-muted-foreground/50" />
          <h3 className="mb-1 text-lg font-semibold">No projects found</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            {searchQuery
              ? "Try adjusting your search query"
              : "Create your first project to get started"}
          </p>
          {!searchQuery && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create Project
            </Button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        <motion.div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          variants={containerVariants}
          initial="initial"
          animate="animate"
        >
          <AnimatePresence mode="popLayout">
            {filteredProjects.map((project) => {
              const progress = Math.round(
                (project.completedTasks / Math.max(project.taskCount, 1)) * 100
              );
              return (
                <motion.div key={project.id} variants={cardVariants} layout>
                  <Card className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-primary/30 h-full">
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          <div
                            className="h-3 w-3 rounded-sm shrink-0"
                            style={{ backgroundColor: project.color }}
                          />
                          <CardTitle className="text-sm">{project.name}</CardTitle>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 -mr-2 shrink-0">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>Edit</DropdownMenuItem>
                            <DropdownMenuItem>Duplicate</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive">
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <CardDescription className="text-xs line-clamp-2">
                        {project.description}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                          <span>
                            {project.completedTasks}/{project.taskCount} tasks
                          </span>
                          <span>{progress}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted">
                          <div
                            className="h-1.5 rounded-full transition-all duration-300"
                            style={{
                              width: `${progress}%`,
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
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      ) : (
        <div className="space-y-2">
          {filteredProjects.map((project) => {
            const progress = Math.round(
              (project.completedTasks / Math.max(project.taskCount, 1)) * 100
            );
            return (
              <div
                key={project.id}
                className="flex items-center gap-4 rounded-lg border p-4 transition-colors hover:bg-accent/50 cursor-pointer"
              >
                <div
                  className="h-4 w-4 rounded-sm shrink-0"
                  style={{ backgroundColor: project.color }}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{project.name}</p>
                  <p className="text-sm text-muted-foreground truncate">
                    {project.description}
                  </p>
                </div>
                <div className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
                  <span className="flex items-center gap-1">
                    <Columns3 className="h-3.5 w-3.5" />
                    {project.boardCount}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {project.memberCount}
                  </span>
                  <div className="w-24">
                    <div className="h-1.5 rounded-full bg-muted">
                      <div
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${progress}%`,
                          backgroundColor: project.color,
                        }}
                      />
                    </div>
                  </div>
                  <Badge variant="outline">{progress}%</Badge>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
