import { cookies, headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient, getAuthenticatedUserId } from "./admin";
import {
  ALL_ORG_ROLES,
  normalizeOrgRole,
  resolveAllowedModules,
  type ModuleKey,
  type ModulePermissions,
  type OrgRole,
} from "@/lib/auth/rbac";

export type { OrgRole, ModuleKey, ModulePermissions };

export interface OrgContext {
  userId: string;
  organizationId: string;
  role: OrgRole;
  allowedModules: ModulePermissions;
  dataScope: "all" | "own";
  admin: SupabaseClient;
}

export const ORG_COOKIE_NAME = "sumios_org_id";

export type LegacyOrCurrentRole = OrgRole | "member" | "viewer";

export function isRoleAllowed(role: string | LegacyOrCurrentRole, allowed: LegacyOrCurrentRole[]): boolean {
  const normalizedRole = normalizeOrgRole(role);
  return allowed.some((r) => normalizeOrgRole(r) === normalizedRole);
}

/**
 * Garante que um usuário autenticado possua ao menos uma organização padrão
 * quando as tabelas multi-tenant já estiverem criadas no Supabase.
 */
export async function ensureDefaultOrganizationForUser(
  admin: SupabaseClient,
  userId: string
): Promise<{ organizationId: string; role: OrgRole } | null> {
  try {
    const { data: existingMember, error: memberErr } = await admin
      .from("organization_members")
      .select("organization_id, role, status")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (memberErr) {
      // Tabela ainda não migrada no Supabase
      return null;
    }

    if (existingMember?.organization_id) {
      if (existingMember.status === "suspended") {
        return null;
      }
      return {
        organizationId: existingMember.organization_id,
        role: existingMember.role as OrgRole,
      };
    }

    const { data: prof } = await admin
      .from("profiles")
      .select("studio_name, full_name, monthly_goal")
      .eq("id", userId)
      .maybeSingle();

    const orgName =
      prof?.studio_name?.trim() ||
      (prof?.full_name?.trim() ? `Estúdio de ${prof.full_name.trim().split(" ")[0]}` : "Estúdio Principal");
    const slug = `org-${userId.replace(/-/g, "")}`;

    const { data: orgRow, error: orgErr } = await admin
      .from("organizations")
      .upsert(
        {
          name: orgName,
          slug,
          monthly_goal: Number(prof?.monthly_goal || 0),
          created_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slug" }
      )
      .select("id")
      .single();

    if (orgErr || !orgRow?.id) return null;

    await admin.from("organization_members").upsert(
      {
        organization_id: orgRow.id,
        user_id: userId,
        role: "owner",
        invited_by: userId,
      },
      { onConflict: "organization_id,user_id" }
    );

    await admin
      .from("profiles")
      .update({ default_organization_id: orgRow.id })
      .eq("id", userId);

    return { organizationId: orgRow.id, role: "owner" };
  } catch {
    return null;
  }
}

/**
 * Valida sessão + vínculo do usuário na organização antes de qualquer operação
 * com service_role. Nunca confia apenas em parâmetros do frontend.
 */
export async function requireOrgContext(
  allowedRoles: LegacyOrCurrentRole[] = ALL_ORG_ROLES
): Promise<
  | { ok: true; ctx: OrgContext }
  | { ok: false; status: number; error: string }
> {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return { ok: false, status: 401, error: "Não autorizado" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 500,
      error: "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor",
    };
  }

  let requestedOrgId: string | null = null;
  try {
    const hdrs = headers();
    requestedOrgId = hdrs.get("x-sumios-org-id") || null;
  } catch {}
  if (!requestedOrgId) {
    try {
      const ck = cookies();
      requestedOrgId = ck.get(ORG_COOKIE_NAME)?.value || null;
    } catch {}
  }

  if (requestedOrgId) {
    let member: {
      organization_id: string;
      role: string;
      status?: string | null;
      allowed_modules?: Partial<Record<ModuleKey, unknown>> | null;
      data_scope?: string | null;
    } | null = null;
    let error: any = null;

    const resFull = await admin
      .from("organization_members")
      .select("organization_id, role, status, allowed_modules, data_scope")
      .eq("organization_id", requestedOrgId)
      .eq("user_id", userId)
      .maybeSingle();

    if (
      resFull.error?.message?.includes("allowed_modules") ||
      resFull.error?.message?.includes("status") ||
      resFull.error?.message?.includes("data_scope")
    ) {
      const resLegacy = await admin
        .from("organization_members")
        .select("organization_id, role")
        .eq("organization_id", requestedOrgId)
        .eq("user_id", userId)
        .maybeSingle();
      member = resLegacy.data;
      error = resLegacy.error;
    } else {
      member = resFull.data;
      error = resFull.error;
    }

    if (error) {
      return {
        ok: false,
        status: 503,
        error: "Estrutura multi-tenant ainda não aplicada no banco de dados",
      };
    }

    if (!member || member.status === "suspended") {
      return {
        ok: false,
        status: 403,
        error: member?.status === "suspended"
          ? "Seu acesso a este workspace foi suspenso"
          : "Acesso negado à organização solicitada",
      };
    }

    const role = normalizeOrgRole(member.role);
    const allowedModules = resolveAllowedModules(role, member.allowed_modules);
    const dataScope: "all" | "own" =
      role !== "owner" && role !== "admin" && member.data_scope === "own" ? "own" : "all";
    if (!isRoleAllowed(role, allowedRoles)) {
      return {
        ok: false,
        status: 403,
        error: "Permissão insuficiente para esta operação",
      };
    }

    return {
      ok: true,
      ctx: {
        userId,
        organizationId: member.organization_id,
        role,
        allowedModules,
        dataScope,
        admin,
      },
    };
  }

  const fallback = await ensureDefaultOrganizationForUser(admin, userId);
  if (!fallback) {
    return {
      ok: false,
      status: 503,
      error: "Estrutura multi-tenant ainda não aplicada no banco de dados",
    };
  }

  if (!isRoleAllowed(fallback.role, allowedRoles)) {
    return {
      ok: false,
      status: 403,
      error: "Permissão insuficiente para esta operação",
    };
  }

  return {
    ok: true,
    ctx: {
      userId,
      organizationId: fallback.organizationId,
      role: fallback.role,
      allowedModules: resolveAllowedModules(fallback.role, null),
      dataScope: "all",
      admin,
    },
  };
}
