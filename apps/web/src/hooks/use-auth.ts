"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  defaultWorkspaceSlug: string | null;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

export function useAuth() {
  const router = useRouter();
  const [state, setState] = useState<AuthState>({
    user: null,
    isLoading: true,
    isAuthenticated: false,
  });

  const fetchUser = useCallback(async () => {
    try {
      const user = await api.get<User>("/api/auth/me");
      setState({ user, isLoading: false, isAuthenticated: true });
    } catch {
      setState({ user: null, isLoading: false, isAuthenticated: false });
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.post<{ user: User }>("/api/auth/login", {
        email,
        password,
      });
      setState({
        user: response.user,
        isLoading: false,
        isAuthenticated: true,
      });
      const redirectTo = response.user.defaultWorkspaceSlug
        ? `/${response.user.defaultWorkspaceSlug}`
        : "/";
      router.push(redirectTo);
      return response;
    },
    [router]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const response = await api.post<{ user: User }>("/api/auth/register", {
        name,
        email,
        password,
      });
      setState({
        user: response.user,
        isLoading: false,
        isAuthenticated: true,
      });
      router.push("/");
      return response;
    },
    [router]
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      api.clearCsrf();
      setState({ user: null, isLoading: false, isAuthenticated: false });
      router.push("/login");
    }
  }, [router]);

  const loginWithOAuth = useCallback((provider: "google" | "github") => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    window.location.href = `${baseUrl}/api/auth/${provider}`;
  }, []);

  return {
    ...state,
    login,
    register,
    logout,
    loginWithOAuth,
    refetch: fetchUser,
  };
}
