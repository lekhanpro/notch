import { create } from "zustand";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  plan: "free" | "pro" | "business" | "enterprise";
  memberCount: number;
}

export interface Board {
  id: string;
  name: string;
  slug: string;
  projectId: string;
  projectName: string;
  columnCount: number;
  taskCount: number;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  boardCount: number;
  memberCount: number;
  updatedAt: string;
}

interface WorkspaceState {
  currentWorkspace: Workspace | null;
  workspaces: Workspace[];
  boards: Board[];
  projects: Project[];
  selectedBoard: Board | null;
  sidebarCollapsed: boolean;

  setCurrentWorkspace: (workspace: Workspace | null) => void;
  setWorkspaces: (workspaces: Workspace[]) => void;
  setBoards: (boards: Board[]) => void;
  setProjects: (projects: Project[]) => void;
  setSelectedBoard: (board: Board | null) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  currentWorkspace: null,
  workspaces: [],
  boards: [],
  projects: [],
  selectedBoard: null,
  sidebarCollapsed: false,

  setCurrentWorkspace: (workspace) => set({ currentWorkspace: workspace }),
  setWorkspaces: (workspaces) => set({ workspaces }),
  setBoards: (boards) => set({ boards }),
  setProjects: (projects) => set({ projects }),
  setSelectedBoard: (board) => set({ selectedBoard: board }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
}));
