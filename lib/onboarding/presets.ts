import type { ClientItem } from "@/components/clientes/types";
import type { StudioProject, ProjectType } from "@/components/estudio/types";

export type FocusArea = "design" | "dev" | "marketing" | "consultoria" | "outro";
export type WorkMode = "solo" | "team";
export type PriorityGoal = "clients" | "proposals" | "payments";

export interface OnboardingStepsState {
  realClient: boolean;
  firstProposal: boolean;
  previewClient: boolean;
}

export interface OnboardingConfig {
  focusArea: FocusArea;
  workMode: WorkMode;
  priority: PriorityGoal;
  brandName: string;
  brandColor: string;
  brandLogo: string | null;
  completedAt: string;
  dismissedChecklist: boolean;
  steps: OnboardingStepsState;
}

export const ONBOARDING_CONFIG_KEY = "@sumios:onboarding-config-v1";
export const EXAMPLE_CLIENT_ID = "example-client-onboarding";
export const EXAMPLE_PROJECT_ID = "example-project-onboarding";

export const FOCUS_AREA_OPTIONS: Array<{
  id: FocusArea;
  label: string;
  description: string;
  projectType: ProjectType;
  sampleClientName: string;
  sampleContact: string;
  sampleSegment: string;
  sampleProjectTitle: string;
  sampleAmount: number;
  deliverables: string[];
}> = [
  {
    id: "design",
    label: "Design / Criativo",
    description: "Identidade visual, UI/UX, social media ou direção de arte",
    projectType: "branding",
    sampleClientName: "Café Aurora (Exemplo)",
    sampleContact: "Clara Mendes",
    sampleSegment: "Serviços Locais",
    sampleProjectTitle: "Identidade Visual + Guia de Marca (Exemplo)",
    sampleAmount: 4500,
    deliverables: [
      "Briefing e moodboard de referências",
      "Conceito principal de logotipo e paleta",
      "Manual de marca e entrega dos arquivos",
    ],
  },
  {
    id: "dev",
    label: "Dev / Tech",
    description: "Sites, apps, automações, SaaS ou integrações",
    projectType: "dev",
    sampleClientName: "NovaPulse Tech (Exemplo)",
    sampleContact: "Rafael Costa",
    sampleSegment: "Tecnologia / SaaS",
    sampleProjectTitle: "Landing Page + Painel Web (Exemplo)",
    sampleAmount: 6800,
    deliverables: [
      "Arquitetura de páginas e protótipo navegável",
      "Desenvolvimento responsivo e integrações",
      "Testes finais e publicação em produção",
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    description: "Tráfego pago, conteúdo, lançamentos ou growth",
    projectType: "other",
    sampleClientName: "Studio Forma (Exemplo)",
    sampleContact: "Juliana Pires",
    sampleSegment: "E-commerce",
    sampleProjectTitle: "Plano de Aquisição & Campanhas (Exemplo)",
    sampleAmount: 3500,
    deliverables: [
      "Diagnóstico de funil e público-alvo",
      "Criação de criativos e estrutura de anúncios",
      "Relatório semanal de métricas e otimização",
    ],
  },
  {
    id: "consultoria",
    label: "Consultoria",
    description: "Estratégia, processos, mentoria ou gestão",
    projectType: "other",
    sampleClientName: "Clínica Viver (Exemplo)",
    sampleContact: "Dr. Henrique Alves",
    sampleSegment: "Saúde & Bem-estar",
    sampleProjectTitle: "Diagnóstico e Plano de Ação 90 Dias (Exemplo)",
    sampleAmount: 5200,
    deliverables: [
      "Mapeamento de gargalos operacionais",
      "Roadmap estratégico com metas claras",
      "Sessão de alinhamento e acompanhamento",
    ],
  },
  {
    id: "outro",
    label: "Outro",
    description: "Serviços sob medida, produção ou atendimento autônomo",
    projectType: "other",
    sampleClientName: "Cliente Exemplo",
    sampleContact: "Contato Exemplo",
    sampleSegment: "Outro",
    sampleProjectTitle: "Projeto Inicial de Demonstração (Exemplo)",
    sampleAmount: 3000,
    deliverables: [
      "Alinhamento inicial de escopo e prazos",
      "Execução da entrega principal",
      "Revisão final e aprovação do cliente",
    ],
  },
];

export function getOnboardingDestination(priority: PriorityGoal): string {
  if (priority === "clients") return "/clientes";
  if (priority === "proposals") return "/leads";
  if (priority === "payments") return "/financeiro";
  return "/";
}

export function loadOnboardingConfig(): OnboardingConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ONBOARDING_CONFIG_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OnboardingConfig;
  } catch {
    return null;
  }
}

export function saveOnboardingConfig(config: OnboardingConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ONBOARDING_CONFIG_KEY, JSON.stringify(config));
    window.dispatchEvent(new Event("sumios:onboarding-updated"));
  } catch {}
}

export function seedExampleWorkspaceIfEmpty(config: OnboardingConfig): void {
  if (typeof window === "undefined") return;
  const preset =
    FOCUS_AREA_OPTIONS.find((item) => item.id === config.focusArea) ||
    FOCUS_AREA_OPTIONS[0];
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  try {
    const rawClients = localStorage.getItem("@sumios:clients-v2");
    const existingClients: ClientItem[] = rawClients ? JSON.parse(rawClients) : [];
    if (!Array.isArray(existingClients) || existingClients.length === 0) {
      const exampleClient: ClientItem = {
        id: EXAMPLE_CLIENT_ID,
        name: preset.sampleClientName,
        contact: preset.sampleContact,
        email: "exemplo@cliente.com",
        phone: "(11) 99999-0000",
        segment: preset.sampleSegment,
        status: "ativo",
        notes: "[EXEMPLO] Cliente criado automaticamente no onboarding. Você pode excluir quando quiser.",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      localStorage.setItem("@sumios:clients-v2", JSON.stringify([exampleClient]));
    }
  } catch {}

  try {
    const rawProjects = localStorage.getItem("@sumios:studio-projects-v2");
    const existingProjects: StudioProject[] = rawProjects ? JSON.parse(rawProjects) : [];
    if (!Array.isArray(existingProjects) || existingProjects.length === 0) {
      const exampleProject: StudioProject = {
        id: EXAMPLE_PROJECT_ID,
        title: preset.sampleProjectTitle,
        clientName: preset.sampleClientName,
        columnId: "desenvolvimento",
        projectType: preset.projectType,
        amount: preset.sampleAmount,
        paidAmount: Math.round(preset.sampleAmount * 0.5),
        paymentStatus: "parcelado",
        startDate: today,
        dueDate: due,
        priorityTag: "Em dia",
        deliverables: preset.deliverables.map((text, idx) => ({
          id: `ex-deliv-${idx}`,
          text,
          done: idx === 0,
        })),
        notes: "[EXEMPLO] Projeto fictício para você visualizar como funciona o portal e o acompanhamento.",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      localStorage.setItem("@sumios:studio-projects-v2", JSON.stringify([exampleProject]));
    }
  } catch {}
}

export function clearExampleSeedData(): void {
  if (typeof window === "undefined") return;
  try {
    const rawClients = localStorage.getItem("@sumios:clients-v2");
    if (rawClients) {
      const list: ClientItem[] = JSON.parse(rawClients);
      localStorage.setItem(
        "@sumios:clients-v2",
        JSON.stringify(list.filter((c) => c.id !== EXAMPLE_CLIENT_ID))
      );
    }
  } catch {}
  try {
    const rawProjects = localStorage.getItem("@sumios:studio-projects-v2");
    if (rawProjects) {
      const list: StudioProject[] = JSON.parse(rawProjects);
      localStorage.setItem(
        "@sumios:studio-projects-v2",
        JSON.stringify(list.filter((p) => p.id !== EXAMPLE_PROJECT_ID))
      );
    }
  } catch {}
}
