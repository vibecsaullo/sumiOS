/**
 * Utilitários puros de identidade, normalização de 9º dígito BR e filtro de ruído
 * para o módulo de WhatsApp (Evolution API).
 */

export function isIgnoredNoiseJid(jid?: string | null): boolean {
  if (!jid || typeof jid !== "string") return true;
  const trimmed = jid.trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@")) return true;
  if (trimmed === "status@broadcast" || trimmed.endsWith("@broadcast")) return true;
  if (trimmed.endsWith("@newsletter")) return true;
  return false;
}

export function isGroupJid(jid?: string | null): boolean {
  return typeof jid === "string" && jid.trim().toLowerCase().endsWith("@g.us");
}

export function isLidJid(jid?: string | null): boolean {
  return typeof jid === "string" && jid.trim().toLowerCase().endsWith("@lid");
}

export function normalizeBrPhoneCanonical(raw?: string | null): string | null {
  if (!raw) return null;
  const bare = raw.includes("@") ? raw.split("@")[0] : raw;
  const digits = bare.replace(/\D/g, "");
  if (!digits || digits.length < 8) return null;
  // Números brasileiros sem DDI (10 ou 11 dígitos) recebem prefixo 55
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    return `55${digits}`;
  }
  return digits;
}

export function buildBrPhoneVariants(rawOrCanonical?: string | null): string[] {
  const canonical = normalizeBrPhoneCanonical(rawOrCanonical);
  if (!canonical) return [];

  const variants = new Set<string>([canonical]);
  // Se for Brasil (55 + DDD + 8 ou 9 dígitos)
  if (canonical.startsWith("55") && (canonical.length === 12 || canonical.length === 13)) {
    const ddd = canonical.slice(2, 4);
    const local = canonical.slice(4);
    if (local.length === 9 && local.startsWith("9")) {
      variants.add(`55${ddd}${local.slice(1)}`);
    } else if (local.length === 8) {
      variants.add(`55${ddd}9${local}`);
    }
  }
  return Array.from(variants);
}

export function buildJidCandidatesFromVariants(variants: string[]): string[] {
  return variants.map((v) => `${v}@s.whatsapp.net`);
}
