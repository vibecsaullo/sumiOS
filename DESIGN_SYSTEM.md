# 🎨 TIFÓLIO DESIGN SYSTEM SPECIFICATION (DS-TIF)
> Guia Oficial de Design Tokens, Componentes, Tipografia e Regras Visuais para Desenvolvimento Frontend.  
> Desenvolvido com base na engenharia reversa passiva do ecossistema Tifólio.

Este documento deve ser incluído ou referenciado em **todos os prompts de desenvolvimento** para garantir consistência visual absoluta com a interface original do Tifólio.

---

## 1. Filosofia de Design & Diretrizes Centrais

O estilo visual do Tifólio combina três pilares estéticos fundamentais:

1. **Dark Canvas Profundo (Obsidian Base)**: Ao invés de cinzas comuns, a base do sistema utiliza pretos profundos e carvão (`#0e0e11` e `#131316`) com bordas translúcidas sutis (`rgba(255, 255, 255, 0.08)`), criando um ambiente imersivo e livre de distrações.
2. **Signature Pastel Cards (Contraste Orgânico)**: O ponto alto de legibilidade e identidade são os cartões de métricas em **tons pastéis com alto contraste interno** (Menta, Azul Gelo, Lavanda, Coral e Manteiga). Eles humanizam o software e transformam métricas numéricas em blocos visuais amigáveis.
3. **Pill-First & Curvas Generosas**: Todos os elementos interativos primários (botões, seletores de abas, chips de filtros, tags) são formatados como **pílulas completas (`rounded-full`)**. Os painéis e contêineres adotam cantos altamente arredondados (`rounded-[28px]` e `rounded-[32px]`). **Nunca utilize botões com cantos vivos ou quinas agudas.**

---

## 2. Design Tokens Calculados

### 2.1 Paleta de Cores (Color Palette)

#### Superfícies Escuras (Dark Surfaces)
| Token | Valor Hex / RGBA | Uso no Sistema |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0e0e11` | Fundo principal da página (viewport background). |
| `--bg-surface-bar` | `#131316` | Topbar de navegação e Dock lateral vertical. |
| `--bg-card-dark` | `#18191e` | Cartões de conteúdo escuro (ex: Gráfico de Faturamento, Colunas Kanban, Contêineres). |
| `--bg-card-hover` | `#22232a` | Hover em linhas, itens de listas e botões secundários. |
| `--border-subtle` | `rgba(255, 255, 255, 0.07)` | Bordas divisórias de cartões, colunas e painéis. |
| `--border-medium` | `rgba(255, 255, 255, 0.14)` | Contornos de inputs ativos, barras de busca e modais. |

#### Tipografia no Dark Mode
| Token | Valor Hex | Uso no Sistema |
| :--- | :--- | :--- |
| `--text-primary` | `#ffffff` | Títulos principais, valores monetários gigantes e abas ativas. |
| `--text-secondary` | `#a1a1aa` (Zinc-400) | Subtítulos explicativos, labels secundárias e contadores. |
| `--text-muted` | `#71717a` (Zinc-500) | Placeholders, datas inativas e rodapés de metadados. |

#### Paleta de Cartões Pastel (Signature Cards)
| Cartão / Semântica | Cor de Fundo (`bg`) | Cor do Texto (`text`) | Cor de Destaque / Acento |
| :--- | :--- | :--- | :--- |
| **Menta Pastel** (Recebido / Fechado / Sucesso) | `#d8f3e5` | `#14532d` | `#16a34a` |
| **Azul Gelo** (A receber / Em andamento / Previsão) | `#cff0f8` | `#0c4a6e` | `#0284c7` |
| **Lavanda** (Hoje / Calendário / Rascunhos) | `#ece8fd` | `#4c1d95` | `#7c5cfc` |
| **Coral / Salmão** (Atrasado / Atenção / Alertas) | `#ffdcd5` | `#7f1d1d` | `#e11d48` |
| **Manteiga / Amarelo** (Proposta / Aguardando) | `#ffe9a8` | `#78350f` | `#d97706` |
| **Branco Puro** (Saúde do estúdio / Resumo Geral) | `#ffffff` | `#131316` | `#131316` |

#### Acentos Especiais
- **Roxo Tifólio Primário**: `#7c5cfc`
- **Gradiente Mágico (IA Button)**: `linear-gradient(110deg, #7c5cfc, #ff3d99, #ff6b5c, #7c5cfc)`

---

### 2.2 Tipografia

* **Fonte Primária (UI & Interface)**: `Greycliff CF`  
  *(Alternativas 100% compatíveis no Tailwind: `Plus Jakarta Sans` ou `Outfit`)*.
  * `Font-Weight 400 (Regular)`: Descrições, campos de texto e listas.
  * `Font-Weight 500 (Medium)`: Subtextos de cartões e labels secundárias.
  * `Font-Weight 600 (SemiBold)`: Botões, links de navegação e badges numéricos.
  * `Font-Weight 700 / 800 (Bold / ExtraBold)`: Títulos de seções e valores numéricos normais.
* **Fonte de Display / Números Gigantes**: `Archivo` ou `Anton`
  * Utilizada nos valores de faturamento de impacto (`R$ 0`) com `tracking-[-0.035em]` e `leading-[1.04]`.
* **Fonte Manuscrita (Post-it / Dicas)**: `Caveat`
  * Utilizada em pequenos recados flutuantes e anotações estilo nota adesiva.

---

### 2.3 Raios de Borda (Border Radius) & Espaçamento

```css
--radius-pill: 9999px;        /* Botões, tags, badges, cápsula da navbar */
--radius-inner: 16px - 20px;  /* Itens dentro de listas, inputs de formulários */
--radius-card: 28px;          /* Cartões de métricas superiores (Pastel Cards) */
--radius-container: 32px;     /* Painéis grandes, contêiner de Kanban e Calendário */
```

* **Transições e Curvas**:
  * Curva de animação padrão do Tifólio: `cubic-bezier(0.22, 1, 0.36, 1)`.
  * Duração suave para menus e diálogos: `0.25s` a `0.35s`.

---

## 3. Especificação dos Componentes Centrais

### 3.1 Top Navbar em Cápsula Flutuante

```html
<!-- Estrutura Exata da Barra Superior -->
<header class="w-full flex items-center justify-between px-8 py-5">
  <!-- Logo à esquerda -->
  <div class="flex items-center gap-3">
    <div class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white">
      <!-- Ícone Infinito ∞ -->
    </div>
  </div>

  <!-- Cápsula Central de Navegação -->
  <nav class="flex items-center gap-1 bg-[#18191e] border border-white/[0.08] rounded-full p-1.5 shadow-xl">
    <!-- Item Inativo -->
    <button class="px-4 py-2 rounded-full text-[14px] font-medium text-[#a1a1aa] hover:text-white transition-colors">
      Leads
    </button>
    <!-- Item Ativo -->
    <button class="px-4 py-2 rounded-full text-[14px] font-semibold bg-white text-[#131316] shadow-sm">
      Financeiro
    </button>
  </nav>

  <!-- Ações Globais à Direita -->
  <div class="flex items-center gap-3">
    <button class="bg-white text-[#131316] font-semibold text-[14px] px-5 py-2.5 rounded-full hover:bg-neutral-100 transition-colors">
      + Criar
    </button>
    <div class="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center text-[#a1a1aa] hover:text-white">
      <!-- Sino de Notificações -->
    </div>
    <!-- User Profile Chip -->
    <div class="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full bg-[#18191e] border border-white/10 text-white text-[13.5px]">
      <img src="..." class="w-7 h-7 rounded-full object-cover" />
      <span class="font-medium">Saullo</span>
      <span class="text-[#71717a]">▾</span>
    </div>
  </div>
</header>
```

---

### 3.2 Signature Pastel Metric Cards (Cartões de Métricas)

```html
<!-- Padrão de Card Pastel Superior -->
<div class="flex flex-col justify-between rounded-[28px] p-7 min-h-[170px] bg-[#d8f3e5] text-[#14532d]">
  <!-- Topo: Label e Meta Opcional -->
  <div class="flex items-center justify-between">
    <span class="text-[13px] font-bold uppercase tracking-wider opacity-90">Recebido em Out</span>
    <span class="text-[12px] font-semibold opacity-75">meta R$ 10 mil</span>
  </div>

  <!-- Centro: Valor Numérico de Impacto -->
  <div class="my-auto py-2">
    <span class="font-display text-[44px] font-extrabold tracking-[-0.035em] leading-none">
      R$ 8.500
    </span>
  </div>

  <!-- Base: Status ou Progresso -->
  <div class="pt-2 border-t border-black/[0.08] flex items-center justify-between text-[13px]">
    <span class="font-medium opacity-85">85% da meta batida</span>
    <span class="font-bold">Faltam R$ 1.500</span>
  </div>
</div>
```

---

### 3.3 Colunas do Pipeline Kanban

```html
<!-- Coluna Kanban com Dot Semântico -->
<div class="flex flex-col flex-1 min-w-[280px] bg-[#18191e]/60 border border-white/[0.06] rounded-[24px] p-4">
  <!-- Cabeçalho da Etapa -->
  <div class="flex items-center justify-between pb-3 px-1">
    <div class="flex items-center gap-2">
      <!-- Dot Semântico (Roxo, Ciano, Amarelo ou Verde) -->
      <span class="w-2.5 h-2.5 rounded-full bg-[#7c5cfc]"></span>
      <h3 class="text-[15px] font-bold text-white">Chegou</h3>
    </div>
    <!-- Badge Numérico -->
    <span class="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-[#a1a1aa]">3</span>
  </div>

  <!-- Subtítulo Semântico Explicativo -->
  <p class="text-[12.5px] text-[#71717a] px-1 pb-3">Alguém te procurou</p>

  <!-- Lista de Cards da Coluna -->
  <div class="flex flex-col gap-2.5 flex-1">
    <!-- Card de Lead / Projeto -->
    <div class="bg-[#18191e] border border-white/[0.08] hover:border-white/20 rounded-[18px] p-4 cursor-grab transition-all">
      <div class="flex justify-between items-start">
        <h4 class="text-[14.5px] font-semibold text-white">Design de App Mobile</h4>
        <span class="text-[13px] font-bold text-[#d8f3e5]">R$ 6.000</span>
      </div>
      <p class="text-[13px] text-[#a1a1aa] mt-1">Studio Lumina</p>
    </div>
  </div>

  <!-- Botão Adicionar na Base -->
  <button class="mt-3 w-full py-2.5 rounded-full border border-dashed border-white/15 text-[13px] font-medium text-[#a1a1aa] hover:text-white hover:border-white/30 transition-all">
    + Adicionar lead
  </button>
</div>
```

---

### 3.4 Bloco Temporal do Calendário (Daily Schedule Card)

```html
<!-- Card de Destaque da Data (Hoje) -->
<div class="flex items-center gap-8 rounded-[28px] p-6 bg-[#ece8fd] text-[#4c1d95]">
  <!-- Bloco de Data à Esquerda -->
  <div class="flex flex-col items-center justify-center pr-8 border-r border-[#4c1d95]/15 min-w-[90px]">
    <span class="text-[11px] font-bold uppercase tracking-widest opacity-70">SEXTA</span>
    <span class="font-display text-[46px] font-extrabold leading-none my-0.5">16</span>
    <span class="text-[12px] font-bold uppercase tracking-wider opacity-70">OUT</span>
    <span class="mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4c1d95] text-white">HOJE</span>
  </div>

  <!-- Conteúdo do Dia à Direita -->
  <div class="flex-1">
    <p class="text-[16px] font-medium leading-relaxed">
      Nada marcado hoje. Bom dia pra adiantar o que vem.
    </p>
  </div>
</div>
```

---

## 4. Configuração Pronta do Tailwind (`tailwind.config.ts`)

Copie e cole diretamente na sua configuração do projeto:

```typescript
import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#0e0e11",
        sidebar: "#131316",
        "card-dark": "#18191e",
        "card-hover": "#22232a",
        border: {
          subtle: "rgba(255, 255, 255, 0.07)",
          medium: "rgba(255, 255, 255, 0.14)",
        },
        pastel: {
          mint: {
            DEFAULT: "#d8f3e5",
            text: "#14532d",
            accent: "#16a34a",
          },
          ice: {
            DEFAULT: "#cff0f8",
            text: "#0c4a6e",
            accent: "#0284c7",
          },
          lavender: {
            DEFAULT: "#ece8fd",
            text: "#4c1d95",
            accent: "#7c5cfc",
          },
          coral: {
            DEFAULT: "#ffdcd5",
            text: "#7f1d1d",
            accent: "#e11d48",
          },
          amber: {
            DEFAULT: "#ffe9a8",
            text: "#78350f",
            accent: "#d97706",
          },
        },
      },
      borderRadius: {
        pill: "9999px",
        card: "28px",
        container: "32px",
      },
      fontFamily: {
        sans: ["var(--font-greycliff)", "Plus Jakarta Sans", "sans-serif"],
        display: ["var(--font-archivo)", "sans-serif"],
        hand: ["var(--font-caveat)", "cursive"],
      },
    },
  },
  plugins: [],
};

export default config;
```

---

## 5. Regras Obrigatórias para Qualquer IA Geradora de Código

Ao implementar componentes com este Design System, as IAs devem seguir estritamente:

1. ❌ **PROIBIDO**: Botões retangulares comuns com `rounded-md` ou cantos vivos.  
   ✅ **OBRIGATÓRIO**: Todos os botões de ação e tabs devem usar `rounded-full` (pílula).
2. ❌ **PROIBIDO**: Telas com fundo branco ou cinza claro como base do app.  
   ✅ **OBRIGATÓRIO**: O fundo do viewport é SEMPRE `--bg-canvas` (`#0e0e11`) e os containers usam `--bg-card-dark` (`#18191e`).
3. ❌ **PROIBIDO**: Cores neon ou gradientes agressivos nos cards de métricas.  
   ✅ **OBRIGATÓRIO**: Use estritamente as 5 cores pastel mapeadas (`pastel-mint`, `pastel-ice`, `pastel-lavender`, `pastel-coral`, `pastel-amber`).
4. ❌ **PROIBIDO**: Ícones pesados ou com preenchimento sólido aleatório.  
   ✅ **OBRIGATÓRIO**: Utilize **Lucide React** com espessura de traço suave (`stroke-width={1.8}` ou `stroke-width={2}`).
