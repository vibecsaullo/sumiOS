export type OrgRole = "owner" | "admin" | "sales" | "ops";
export type InviteRole = Exclude<OrgRole, "owner">;

export type ModuleKey =
  | "dashboard"
  | "finance"
  | "reports"
  | "funnel"
  | "clients"
  | "whatsapp"
  | "email"
  | "projects"
  | "calendar"
  | "team_settings"
  | "team";

export type ModulePermissions = Record<ModuleKey, boolean>;

export const MODULE_METADATA: Array<{
  key: ModuleKey;
  label: string;
  description: string;
}> = [
  { key: "dashboard", label: "Dashboard", description: "Visão geral e indicadores principais" },
  { key: "finance", label: "Financeiro", description: "Faturamento, parcelas, despesas e metas" },
  { key: "reports", label: "Relatórios", description: "Inteligência comercial e snapshots" },
  { key: "funnel", label: "Leads e Funil", description: "Pipeline Kanban e negociações" },
  { key: "clients", label: "Clientes", description: "Base de clientes e Ficha 360°" },
  { key: "whatsapp", label: "WhatsApp", description: "Atendimento e conversas conectadas" },
  { key: "email", label: "E-mail", description: "Caixa de entrada e envios CRM" },
  { key: "projects", label: "Projetos", description: "Entregas, tarefas e prazos" },
  { key: "calendar", label: "Calendário", description: "Agenda, reuniões e disponibilidade" },
  { key: "team_settings", label: "Equipe e Configurações", description: "Membros, convites e backup" },
  { key: "team", label: "Aba Equipe (Auditoria & Métricas)", description: "Gerenciar time, vendas e inspeção 360°" },
];

export const FULL_MODULE_PERMISSIONS: ModulePermissions = {
  dashboard: true,
  finance: true,
  reports: true,
  funnel: true,
  clients: true,
  whatsapp: true,
  email: true,
  projects: true,
  calendar: true,
  team_settings: true,
  team: true,
};

export const ADMIN_DEFAULT_MODULE_PERMISSIONS: ModulePermissions = {
  ...FULL_MODULE_PERMISSIONS,
  team: false,
};

export const SALES_MODULE_PERMISSIONS: ModulePermissions = {
  dashboard: true,
  finance: false,
  reports: true,
  funnel: true,
  clients: true,
  whatsapp: true,
  email: true,
  projects: false,
  calendar: true,
  team_settings: false,
  team: false,
};

export const OPS_MODULE_PERMISSIONS: ModulePermissions = {
  dashboard: true,
  finance: false,
  reports: false,
  funnel: false,
  clients: false,
  whatsapp: false,
  email: false,
  projects: true,
  calendar: true,
  team_settings: false,
  team: false,
};

export const ALL_ORG_ROLES: OrgRole[] = ["owner", "admin", "sales", "ops"];
export const INVITABLE_ROLES: InviteRole[] = ["admin", "sales", "ops"];

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  sales: "Comercial / SDR",
  ops: "Operacional / Projetos",
};

export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  owner:
    "Acesso total a todos os módulos, financeiro, equipe e exclusão/configuração do workspace.",
  admin:
    "Acesso total aos módulos operacionais, financeiro, relatórios e convite de membros (não exclui o workspace).",
  sales:
    "Acessa Dashboard (visão comercial), Funil, Clientes, WhatsApp, E-mail e Calendário. Sem acesso ao Financeiro ou metas da empresa.",
  ops:
    "Acessa Projetos, Calendário e tarefas vinculadas. Sem acesso a Financeiro, Relatórios e configurações de equipe/workspace.",
};

export function normalizeOrgRole(role?: string | null): OrgRole {
  switch (role) {
    case "owner":
    case "admin":
    case "sales":
    case "ops":
      return role;
    case "member":
      return "sales";
    case "viewer":
      return "ops";
    default:
      return "sales";
  }
}

export function getDefaultModulesForRole(role?: string | null): ModulePermissions {
  const r = normalizeOrgRole(role);
  if (r === "owner") return { ...FULL_MODULE_PERMISSIONS };
  if (r === "admin") return { ...ADMIN_DEFAULT_MODULE_PERMISSIONS };
  if (r === "ops") return { ...OPS_MODULE_PERMISSIONS };
  return { ...SALES_MODULE_PERMISSIONS };
}

export function resolveAllowedModules(
  role?: string | null,
  rawModules?: Partial<Record<ModuleKey, unknown>> | null
): ModulePermissions {
  const r = normalizeOrgRole(role);
  if (r === "owner") {
    return { ...FULL_MODULE_PERMISSIONS };
  }
  const defaults = getDefaultModulesForRole(r);
  if (!rawModules || typeof rawModules !== "object") {
    return defaults;
  }
  return {
    dashboard: typeof rawModules.dashboard === "boolean" ? rawModules.dashboard : defaults.dashboard,
    finance: typeof rawModules.finance === "boolean" ? rawModules.finance : defaults.finance,
    reports: typeof rawModules.reports === "boolean" ? rawModules.reports : defaults.reports,
    funnel: typeof rawModules.funnel === "boolean" ? rawModules.funnel : defaults.funnel,
    clients: typeof rawModules.clients === "boolean" ? rawModules.clients : defaults.clients,
    whatsapp: typeof rawModules.whatsapp === "boolean" ? rawModules.whatsapp : defaults.whatsapp,
    email: typeof rawModules.email === "boolean" ? rawModules.email : defaults.email,
    projects: typeof rawModules.projects === "boolean" ? rawModules.projects : defaults.projects,
    calendar: typeof rawModules.calendar === "boolean" ? rawModules.calendar : defaults.calendar,
    team_settings:
      typeof rawModules.team_settings === "boolean"
        ? rawModules.team_settings
        : defaults.team_settings,
    team:
      r === "admin"
        ? typeof rawModules.team === "boolean"
          ? rawModules.team
          : false
        : false,
  };
}

export function canonicalizePhoneE164(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function canAccessFinance(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (allowedModules && typeof allowedModules.finance === "boolean") {
    return allowedModules.finance;
  }
  return r === "admin";
}

export function canEditCompanyGoals(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  return canAccessFinance(role, allowedModules);
}

export function canAccessReports(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (allowedModules && typeof allowedModules.reports === "boolean") {
    return allowedModules.reports;
  }
  return r === "admin" || r === "sales";
}

export function canAccessClients(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (allowedModules && typeof allowedModules.clients === "boolean") {
    return allowedModules.clients;
  }
  return r === "admin" || r === "sales";
}

export function canAccessProjects(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (allowedModules && typeof allowedModules.projects === "boolean") {
    return allowedModules.projects;
  }
  return r === "admin" || r === "ops";
}

export function canManageTeam(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (allowedModules && typeof allowedModules.team_settings === "boolean") {
    return allowedModules.team_settings;
  }
  return r === "admin";
}

export function canAccessTeam(
  role?: string | null,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;
  if (r !== "admin") return false;
  return Boolean(allowedModules?.team);
}

export function canDeleteWorkspace(role?: string | null): boolean {
  return normalizeOrgRole(role) === "owner";
}

export function routeToModuleKey(pathname: string): ModuleKey | null {
  if (pathname === "/" || pathname === "") return "dashboard";
  if (pathname.startsWith("/equipe")) return "team";
  if (pathname.startsWith("/financeiro")) return "finance";
  if (pathname.startsWith("/relatorios")) return "reports";
  if (pathname.startsWith("/leads")) return "funnel";
  if (pathname.startsWith("/formularios")) return "funnel";
  if (pathname.startsWith("/clientes")) return "clients";
  if (pathname.startsWith("/contratos")) return "clients";
  if (pathname.startsWith("/whatsapp")) return "whatsapp";
  if (pathname.startsWith("/email")) return "email";
  if (pathname.startsWith("/estudio")) return "projects";
  if (pathname.startsWith("/calendario")) return "calendar";
  return null;
}

export function canAccessRoute(
  role: string | null | undefined,
  pathname: string,
  allowedModules?: Partial<ModulePermissions> | null
): boolean {
  const r = normalizeOrgRole(role);
  if (r === "owner") return true;

  const resolved = resolveAllowedModules(r, allowedModules);
  const modKey = routeToModuleKey(pathname);
  if (modKey) {
    return Boolean(resolved[modKey]);
  }

  if (pathname.startsWith("/documentos") || pathname.startsWith("/fluxograma")) {
    return r !== "ops" || Boolean(resolved.projects);
  }
  return true;
}
