"use client";

import { useParams } from "next/navigation";
import { useWorkspaceStore } from "@/store/workspace-store";

export function useWorkspace() {
  const params = useParams();
  const workspaceSlug = params?.workspaceSlug as string | undefined;
  const { currentWorkspace, setCurrentWorkspace, boards, selectedBoard } = useWorkspaceStore();

  return {
    workspaceSlug,
    currentWorkspace,
    setCurrentWorkspace,
    boards,
    selectedBoard,
  };
}

export function useWorkspaceSlug(): string {
  const params = useParams();
  return (params?.workspaceSlug as string) ?? "";
}
