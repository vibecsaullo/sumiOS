"use client";

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ModulePermissions } from "@/lib/auth/rbac";
import { clearOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { clearSharedWhatsAppStatus } from "@/lib/whatsapp/status-store";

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

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  plan?: string | null;
  monthly_goal?: number | null;
  created_at?: string;
}

interface AuthWorkspaceContextValue {
  profile: UserProfile | null;
  loading: boolean;
  organizations: WorkspaceSummary[];
  activeOrganizationId: string | null;
  activeRole: string | null;
  allowedModules: ModulePermissions | null;
  switchWorkspace: (organizationId: string) => Promise<boolean>;
  createWorkspace: (name: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthWorkspaceContext = createContext<AuthWorkspaceContextValue>({
  profile: null,
  loading: false,
  organizations: [],
  activeOrganizationId: null,
  activeRole: null,
  allowedModules: null,
  switchWorkspace: async () => false,
  createWorkspace: async () => ({ ok: false }),
  signOut: async () => {},
  refreshProfile: async () => {},
});

export function useAuthProfile() {
  return useContext(AuthWorkspaceContext);
}

const SYNCED_PREFIX = "@sumios:";
const PRESERVED_KEYS = new Set(["@sumios:hide-values"]);
const RELATIONAL_KV_KEYS = new Set([
  "@sumios:leads-data-v2",
  "@sumios:lead-columns-v2",
  "@sumios:studio-projects-v2",
  "@sumios:clients-v2",
  "@sumios:crm-deals-v1",
  "@sumios:crm-activities-v1",
  "@sumios:crm-timeline-v1",
]);

function isRelationalKvKey(key: string): boolean {
  if (RELATIONAL_KV_KEYS.has(key)) return true;
  if (key.startsWith("@sumios:whatsapp")) return true;
  return false;
}
const ACTIVE_USER_KEY = "__sumios_active_user_id";
const ACTIVE_ORG_KEY = "__sumios_active_org_id";
const SESSION_SNAPSHOT_KEY = "__sumios_session_snapshot_v1";

interface SessionSnapshot {
  userId: string;
  profile: UserProfile | null;
  organizations: WorkspaceSummary[];
  activeOrganizationId: string | null;
  activeRole: string | null;
  allowedModules: ModulePermissions | null;
}

function clearSessionSnapshot() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_SNAPSHOT_KEY);
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith("__sumios_dashboard_swr_v1")) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {}
}

function clearSumiosLocalStorage() {
  if (typeof window === "undefined") return;
  const toRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(SYNCED_PREFIX) && !PRESERVED_KEYS.has(k)) {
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
  const [organizations, setOrganizations] = useState<WorkspaceSummary[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<string | null>(null);
  const [allowedModules, setAllowedModules] = useState<ModulePermissions | null>(null);

  const pendingKeysRef = useRef<Set<string>>(new Set());
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const activeOrgIdRef = useRef<string | null>(null);
  const isHydratingRef = useRef(false);
  const hasHydratedOnceRef = useRef(false);
  const lastKvPullAtRef = useRef(0);

  const applyKvRowsToLocalStorage = useCallback((kvRows: Array<{ storage_key?: string; data?: any }>) => {
    if (typeof window === "undefined" || !Array.isArray(kvRows)) return false;
    let anyChanged = false;
    isHydratingRef.current = true;
    try {
      for (const row of kvRows) {
        if (!row.storage_key || row.data === null || row.data === undefined) continue;
        if (PRESERVED_KEYS.has(row.storage_key) || isRelationalKvKey(row.storage_key)) continue;
        const nextStr = JSON.stringify(row.data);
        const curStr = window.localStorage.getItem(row.storage_key);
        if (curStr !== nextStr) {
          window.localStorage.setItem(row.storage_key, nextStr);
          anyChanged = true;
        }
      }
      if (anyChanged) {
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "bootstrap" } }));
      }
    } finally {
      isHydratingRef.current = false;
    }
    return anyChanged;
  }, []);

  const pullLatestWorkspaceKv = useCallback(async (force = false) => {
    const userId = activeUserIdRef.current;
    const orgId = activeOrgIdRef.current;
    if (!userId || !orgId || pendingKeysRef.current.size > 0) return;
    const now = Date.now();
    if (!force && now - lastKvPullAtRef.current < 5000) return;
    lastKvPullAtRef.current = now;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("workspace_kv")
        .select("storage_key, data")
        .eq("user_id", userId)
        .eq("organization_id", orgId);
      if (!error && Array.isArray(data) && data.length > 0) {
        applyKvRowsToLocalStorage(data);
      }
    } catch {}
  }, [applyKvRowsToLocalStorage]);

  const flushPendingSync = useCallback(async () => {
    const userId = activeUserIdRef.current;
    const orgId = activeOrgIdRef.current;
    if (!userId || !orgId || pendingKeysRef.current.size === 0) return;
    const keys = Array.from(pendingKeysRef.current).filter(
      (k) => !PRESERVED_KEYS.has(k) && !isRelationalKvKey(k)
    );
    if (keys.length === 0) {
      pendingKeysRef.current.clear();
      return;
    }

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
          organization_id: orgId,
          storage_key: key,
          data: parsed,
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase.from("workspace_kv").upsert(rows, {
        onConflict: "organization_id,user_id,storage_key",
      });
      if (!error && activeOrgIdRef.current === orgId) {
        for (const k of keys) {
          pendingKeysRef.current.delete(k);
        }
      }
    } catch {}
  }, []);

  const scheduleSyncKey = useCallback(
    (key: string) => {
      if (isHydratingRef.current || !hasHydratedOnceRef.current || !activeUserIdRef.current) return;
      if (!key.startsWith(SYNCED_PREFIX) || PRESERVED_KEYS.has(key) || isRelationalKvKey(key)) return;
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
    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingSync();
      } else if (document.visibilityState === "visible") {
        void pullLatestWorkspaceKv();
      }
    };
    const handleFocusPull = () => {
      void pullLatestWorkspaceKv();
    };
    const handlePageHide = () => {
      void flushPendingSync();
    };
    document.addEventListener("visibilitychange", handleVisibilityOrUnload);
    window.addEventListener("focus", handleFocusPull);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.localStorage.setItem = origSetItem;
      document.removeEventListener("visibilitychange", handleVisibilityOrUnload);
      window.removeEventListener("focus", handleFocusPull);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [scheduleSyncKey, flushPendingSync, pullLatestWorkspaceKv]);

  // Realtime sync entre dispositivos para workspace_kv do workspace ativo
  useEffect(() => {
    if (!activeOrganizationId) return;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!anonKey) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`workspace-kv-sync:${activeOrganizationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_kv",
          filter: `organization_id=eq.${activeOrganizationId}`,
        },
        () => {
          void pullLatestWorkspaceKv(true);
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeOrganizationId, pullLatestWorkspaceKv]);

  const loadUserAndWorkspace = useCallback(async () => {
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!anonKey) {
      setLoading(false);
      return;
    }

    // Hidratação otimista imediata (0ms) a partir do snapshot local enquanto valida em segundo plano
    try {
      const rawSnap = window.localStorage.getItem(SESSION_SNAPSHOT_KEY);
      if (rawSnap) {
        const snap = JSON.parse(rawSnap) as SessionSnapshot;
        if (snap?.userId) {
          activeUserIdRef.current = snap.userId;
          if (snap.profile) setProfile(snap.profile);
          if (Array.isArray(snap.organizations)) setOrganizations(snap.organizations);
          if (snap.activeOrganizationId) {
            activeOrgIdRef.current = snap.activeOrganizationId;
            setActiveOrganizationId(snap.activeOrganizationId);
          }
          if (snap.activeRole) setActiveRole(snap.activeRole);
          if (snap.allowedModules) setAllowedModules(snap.allowedModules);
          setLoading(false);
        }
      }
    } catch {}

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        activeUserIdRef.current = null;
        clearSessionSnapshot();
        setProfile(null);
        setOrganizations([]);
        setActiveOrganizationId(null);
        setActiveRole(null);
        setAllowedModules(null);
        setLoading(false);
        return;
      }

      activeUserIdRef.current = user.id;

      // Isolate localStorage per user
      const prevUser = window.localStorage.getItem(ACTIVE_USER_KEY);
      if (prevUser && prevUser !== user.id) {
        clearSumiosLocalStorage();
        clearSessionSnapshot();
        clearOrgSwrCache();
        clearSharedWhatsAppStatus();
      }
      window.localStorage.setItem(ACTIVE_USER_KEY, user.id);

      // Buscar profile + organizations + workspace_kv em paralelo (quebra waterfall)
      const [profRes, orgJson] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, full_name, studio_name, role_title, location, avatar_url, monthly_goal, onboarding_done")
          .eq("id", user.id)
          .maybeSingle(),
        fetch("/api/organizations?includeKv=1", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const prof = profRes?.data;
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

      let resolvedOrgId: string | null = null;
      let resolvedOrgs: WorkspaceSummary[] = [];
      let resolvedRole: string | null = null;
      let resolvedModules: ModulePermissions | null = null;

      if (orgJson) {
        if (Array.isArray(orgJson.organizations)) {
          resolvedOrgs = orgJson.organizations;
          setOrganizations(resolvedOrgs);
        }
        resolvedOrgId = orgJson.activeOrganizationId || null;
        resolvedRole = orgJson.activeRole || null;
        resolvedModules = orgJson.allowedModules || null;
        activeOrgIdRef.current = resolvedOrgId;
        setActiveOrganizationId(resolvedOrgId);
        setActiveRole(resolvedRole);
        setAllowedModules(resolvedModules);
      }

      try {
        const snap: SessionSnapshot = {
          userId: user.id,
          profile: resolvedProfile,
          organizations: resolvedOrgs,
          activeOrganizationId: resolvedOrgId,
          activeRole: resolvedRole,
          allowedModules: resolvedModules,
        };
        window.localStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(snap));
      } catch {}

      // Isolate localStorage per organization (workspace)
      if (resolvedOrgId) {
        const prevOrg = window.localStorage.getItem(ACTIVE_ORG_KEY);
        if (prevOrg && prevOrg !== resolvedOrgId) {
          clearSumiosLocalStorage();
        }
        window.localStorage.setItem(ACTIVE_ORG_KEY, resolvedOrgId);
      }

      // Hydrate workspace_kv into localStorage scoped by active organization
      let kvRows: any[] | null = Array.isArray(orgJson?.kvRows) ? orgJson.kvRows : null;
      if (kvRows === null && resolvedOrgId) {
        const kvByOrg = await supabase
          .from("workspace_kv")
          .select("storage_key, data")
          .eq("user_id", user.id)
          .eq("organization_id", resolvedOrgId);
        if (!kvByOrg.error) {
          kvRows = kvByOrg.data;
        }
      }

      if (Array.isArray(kvRows) && kvRows.length > 0) {
        isHydratingRef.current = true;
        try {
          for (const row of kvRows) {
            if (row.storage_key && row.data !== null && row.data !== undefined) {
              window.localStorage.setItem(row.storage_key, JSON.stringify(row.data));
            }
          }
          window.dispatchEvent(new Event("storage"));
          window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "bootstrap" } }));
        } finally {
          isHydratingRef.current = false;
        }
      } else if (resolvedOrgId) {
        clearSumiosLocalStorage();
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "bootstrap" } }));
      }
    } catch {}
    hasHydratedOnceRef.current = true;
    setLoading(false);
  }, []);

  useEffect(() => {
    loadUserAndWorkspace();
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!anonKey) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void loadUserAndWorkspace();
      } else if (event === "SIGNED_OUT") {
        activeUserIdRef.current = null;
        clearSumiosLocalStorage();
        clearSessionSnapshot();
        clearOrgSwrCache();
        clearSharedWhatsAppStatus();
        setProfile(null);
        setOrganizations([]);
        setActiveOrganizationId(null);
        setActiveRole(null);
        setAllowedModules(null);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [loadUserAndWorkspace]);

  useEffect(() => {
    if (loading || !profile) return;
    if (
      !profile.onboarding_done &&
      !pathname?.startsWith("/onboarding") &&
      !pathname?.startsWith("/login") &&
      !pathname?.startsWith("/cadastro") &&
      !pathname?.startsWith("/recuperar-senha") &&
      !pathname?.startsWith("/convite")
    ) {
      router.push("/onboarding");
    }
  }, [loading, profile, pathname, router]);

  const switchWorkspace = useCallback(
    async (organizationId: string): Promise<boolean> => {
      try {
        if (syncTimerRef.current) {
          clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        await flushPendingSync();
        pendingKeysRef.current.clear();
        const res = await fetch("/api/organizations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "switch", organizationId }),
        });
        if (!res.ok) return false;
        const json = await res.json();
        const nextOrgId = json.activeOrganizationId || organizationId;
        clearSumiosLocalStorage();
        clearSessionSnapshot();
        clearOrgSwrCache();
        clearSharedWhatsAppStatus();
        try {
          window.sessionStorage.removeItem("__sumios_dashboard_swr_v1");
        } catch {}
        window.localStorage.setItem(ACTIVE_ORG_KEY, nextOrgId);
        activeOrgIdRef.current = nextOrgId;
        setActiveOrganizationId(nextOrgId);
        setActiveRole(json.role || null);
        window.dispatchEvent(new Event("sumios:data-sync"));
        window.location.reload();
        return true;
      } catch {
        return false;
      }
    },
    [flushPendingSync]
  );

  const createWorkspace = useCallback(
    async (name: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        await flushPendingSync();
        const res = await fetch("/api/organizations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: json.error || "Erro ao criar workspace" };
        }
        if (json.organization) {
          clearSumiosLocalStorage();
          clearSessionSnapshot();
          try {
            window.sessionStorage.removeItem("__sumios_dashboard_swr_v1");
          } catch {}
          window.localStorage.setItem(ACTIVE_ORG_KEY, json.organization.id);
          activeOrgIdRef.current = json.organization.id;
          setOrganizations((prev) => [...prev, json.organization]);
          setActiveOrganizationId(json.organization.id);
          setActiveRole(json.organization.role || "owner");
        }
        window.dispatchEvent(new Event("sumios:data-sync"));
        window.location.reload();
        return { ok: true };
      } catch (err: any) {
        return { ok: false, error: err?.message || "Erro ao criar workspace" };
      }
    },
    [flushPendingSync]
  );

  const signOut = useCallback(async () => {
    try {
      await flushPendingSync();
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } catch {}
    activeUserIdRef.current = null;
    clearSumiosLocalStorage();
    clearSessionSnapshot();
    try {
      window.sessionStorage.removeItem("__sumios_dashboard_swr_v1");
    } catch {}
    window.localStorage.removeItem(ACTIVE_USER_KEY);
    setProfile(null);
    setOrganizations([]);
    setActiveOrganizationId(null);
    setActiveRole(null);
    router.push("/login");
    router.refresh();
  }, [flushPendingSync, router]);

  return (
    <AuthWorkspaceContext.Provider
      value={{
        profile,
        loading,
        organizations,
        activeOrganizationId,
        activeRole,
        allowedModules,
        switchWorkspace,
        createWorkspace,
        signOut,
        refreshProfile: loadUserAndWorkspace,
      }}
    >
      {children}
    </AuthWorkspaceContext.Provider>
  );
};
