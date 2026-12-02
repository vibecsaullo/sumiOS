import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function formatCnpjDigits(raw: string) {
  return raw.replace(/\D/g, "").slice(0, 14);
}

function mapCompanySize(porte?: string | null): string {
  const p = (porte || "").toUpperCase();
  if (p.includes("MEI") || p.includes("MICRO")) return "Microempresa (1-9 func.)";
  if (p.includes("PEQUENO") || p.includes("EPP")) return "Pequena (10-49 func.)";
  if (p.includes("MEDIO") || p.includes("MÉDIO")) return "Média (50-249 func.)";
  if (p.includes("GRANDE") || p.includes("DEMAIS")) return "Grande / Demais (250+ func.)";
  return porte || "";
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cnpj = formatCnpjDigits(searchParams.get("cnpj") || "");
    if (cnpj.length !== 14) {
      return NextResponse.json(
        { success: false, error: "CNPJ inválido. Informe 14 dígitos." },
        { status: 400 }
      );
    }

    // 1. Tentar BrasilAPI primeiro
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
        headers: { Accept: "application/json", "User-Agent": "SumiOS-CRM/1.0" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const d = await res.json();
        return NextResponse.json({
          success: true,
          source: "brasilapi",
          company: {
            cnpj,
            legalName: d.razao_social || "",
            tradeName: d.nome_fantasia || d.razao_social || "",
            segment: d.cnae_fiscal_descricao || "",
            size: mapCompanySize(d.porte),
            city: d.municipio || "",
            state: d.uf || "",
            domain: "",
          },
        });
      }
    } catch {}

    // 2. Fallback para ReceitaWS
    try {
      const res = await fetch(`https://receitaws.com.br/v1/cnpj/${cnpj}`, {
        headers: { Accept: "application/json", "User-Agent": "SumiOS-CRM/1.0" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.status !== "ERROR") {
          return NextResponse.json({
            success: true,
            source: "receitaws",
            company: {
              cnpj,
              legalName: d.nome || "",
              tradeName: d.fantasia || d.nome || "",
              segment: d.atividade_principal?.[0]?.text || "",
              size: mapCompanySize(d.porte),
              city: d.municipio || "",
              state: d.uf || "",
              domain: "",
            },
          });
        }
      }
    } catch {}

    return NextResponse.json(
      { success: false, error: "CNPJ não encontrado ou API indisponível no momento." },
      { status: 404 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao consultar CNPJ." },
      { status: 500 }
    );
  }
}
