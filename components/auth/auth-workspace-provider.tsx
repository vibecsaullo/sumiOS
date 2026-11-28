"use client";

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  studio_name: string;
  role_title?: string;
  location?: string;
  avatar_url?: string | null;
  monthly_goal: number;
  onboarding_done: boolean;
}

interface AuthWorkspaceContextValue {
  profile: UserProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthWorkspaceContext = createContext<AuthWorkspaceContextValue>({
  profile: null,
  loading: false,
  signOut: async () => {},
  refreshProfile: async () => {},
});

export function useAuthProfile() {
  return useContext(AuthWorkspaceContext);
}

const SYNCED_PREFIX = "@sumios:";
const ACTIVE_USER_KEY = "__sumios_active_user_id";

function clearSumiosLocalStorage() {
  if (typeof window === "undefined") return;
  const toRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(SYNCED_PREFIX)) {
      toRemove.push(k);
    }
  }
  toRemove.forEach((k) => window.localStorage.removeItem(k));
}

export const AuthWorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const pendingKeysRef = useRef<Set<string>>(new Set());
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const isHydratingRef = useRef(false);

  const flushPendingSync = useCallback(async () => {
    const userId = activeUserIdRef.current;
    if (!userId || pendingKeysRef.current.size === 0) return;
    const keys = Array.from(pendingKeysRef.current);
    pendingKeysRef.current.clear();

    try {
      const supabase = createSupabaseBrowserClient();
      const rows = keys.map((key) => {
        const raw = window.localStorage.getItem(key);
        let parsed: any = null;
        try {
          parsed = raw !== null ? JSON.parse(raw) : null;
        } catch {
          parsed = raw;
        }
        return {
          user_id: userId,
          storage_key: key,
          data: parsed,
          updated_at: new Date().toISOString(),
        };
      });

      await supabase.from("workspace_kv").upsert(rows, {
        onConflict: "user_id,storage_key",
      });
    } catch {}
  }, []);

  const scheduleSyncKey = useCallback(
    (key: string) => {
      if (isHydratingRef.current || !activeUserIdRef.current) return;
      if (!key.startsWith(SYNCED_PREFIX)) return;
      pendingKeysRef.current.add(key);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        flushPendingSync();
      }, 800);
    },
    [flushPendingSync]
  );

  // Intercept localStorage.setItem to sync @sumios:* keys to Supabase
  useEffect(() => {
    if (typeof window === "undefined") return;
    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = (key: string, value: string) => {
      origSetItem(key, value);
      scheduleSyncKey(key);
    };
    return () => {
      window.localStorage.setItem = origSetItem;
    };
  }, [scheduleSyncKey]);

  const loadUserAndWorkspace = useCallback(async () => {
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!anonKey) {
      setLoading(false);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        activeUserIdRef.current = null;
        setProfile(null);
        setLoading(false);
        return;
      }

      activeUserIdRef.current = user.id;

      // Isolate localStorage per user
      const prevUser = window.localStorage.getItem(ACTIVE_USER_KEY);
      if (prevUser && prevUser !== user.id) {
        clearSumiosLocalStorage();
      }
      window.localStorage.setItem(ACTIVE_USER_KEY, user.id);

      // Load profile
      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      const resolvedProfile: UserProfile = prof || {
        id: user.id,
        email: user.email || "",
        full_name: (user.user_metadata?.full_name as string) || "",
        studio_name: "",
        role_title: "",
        location: "",
        avatar_url: null,
        monthly_goal: 0,
        onboarding_done: false,
      };
      setProfile(resolvedProfile);

      // Hydrate workspace_kv into localStorage
      const { data: kvRows } = await supabase
        .from("workspace_kv")
        .select("storage_key, data")
        .eq("user_id", user.id);

      if (Array.isArray(kvRows) && kvRows.length > 0) {
        isHydratingRef.current = true;
        try {
          for (const row of kvRows) {
            if (row.storage_key && row.data !== null && row.data !== undefined) {
              window.localStorage.setItem(row.storage_key, JSON.stringify(row.data));
            }
          }
          window.dispatchEvent(new Event("storage"));
        } finally {
          isHydratingRef.current = false;
        }
      }

      if (
        !resolvedProfile.onboarding_done &&
        !pathname?.startsWith("/onboarding") &&
        !pathname?.startsWith("/login") &&
        !pathname?.startsWith("/cadastro") &&
        !pathname?.startsWith("/recuperar-senha")
      ) {
        router.push("/onboarding");
      }
    } catch {}
    setLoading(false);
  }, [pathname, router]);

  useEffect(() => {
    loadUserAndWorkspace();
  }, [loadUserAndWorkspace]);

  const signOut = useCallback(async () => {
    try {
      await flushPendingSync();
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } catch {}
    activeUserIdRef.current = null;
    clearSumiosLocalStorage();
    window.localStorage.removeItem(ACTIVE_USER_KEY);
    setProfile(null);
    router.push("/login");
    router.refresh();
  }, [flushPendingSync, router]);

  return (
    <AuthWorkspaceContext.Provider
      value={{
        profile,
        loading,
        signOut,
        refreshProfile: loadUserAndWorkspace,
      }}
    >
      {children}
    </AuthWorkspaceContext.Provider>
  );
};
