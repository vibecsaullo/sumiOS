// Normalização canônica e validação matemática (Telefone BR 9º dígito, E-mail, CPF/CNPJ, Canal)

export function normalizeEmailCanonical(raw?: string | null): string | null {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return null;
  return clean;
}

export function normalizePhoneCanonical(raw?: string | null): string | null {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;
  // Remover zeros à esquerda de discagem internacional/nacional
  digits = digits.replace(/^0+/, "");
  if (!digits) return null;

  // Se vier número BR sem DDI (10 ou 11 dígitos), prefixar 55
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }

  // Regra do 9º dígito brasileiro: DDI 55 + DDD (2) + 8 dígitos -> inserir '9' se celular (>= 6)
  if (digits.startsWith("55") && digits.length === 12) {
    const ddd = digits.slice(2, 4);
    const num = digits.slice(4);
    if (/^[6-9]/.test(num)) {
      digits = `55${ddd}9${num}`;
    }
  }

  return digits.length >= 8 ? digits : null;
}

/**
 * Gera variações equivalentes (com e sem 9º dígito BR) para busca e detecção de duplicidade.
 */
export function buildPhoneCanonicalVariants(phoneCanonical?: string | null): string[] {
  if (!phoneCanonical) return [];
  const set = new Set<string>([phoneCanonical]);
  if (phoneCanonical.startsWith("55") && phoneCanonical.length === 13 && phoneCanonical[4] === "9") {
    set.add(`${phoneCanonical.slice(0, 4)}${phoneCanonical.slice(5)}`);
  } else if (phoneCanonical.startsWith("55") && phoneCanonical.length === 12) {
    set.add(`${phoneCanonical.slice(0, 4)}9${phoneCanonical.slice(4)}`);
  }
  return Array.from(set);
}

export function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

export function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calcDigit = (base: string, weights: number[]) => {
    const sum = weights.reduce((acc, w, idx) => acc + Number(base[idx]) * w, 0);
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calcDigit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(digits[12])) return false;
  const d2 = calcDigit(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(digits[13]);
}

export function normalizeAndValidateDocument(raw?: string | null): {
  canonical: string | null;
  valid: boolean;
  error?: string;
} {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return { canonical: null, valid: true };
  if (digits.length === 11) {
    const ok = isValidCpf(digits);
    return {
      canonical: digits,
      valid: ok,
      error: ok ? undefined : "CPF inválido (dígito verificador incorreto).",
    };
  }
  if (digits.length === 14) {
    const ok = isValidCnpj(digits);
    return {
      canonical: digits,
      valid: ok,
      error: ok ? undefined : "CNPJ inválido (dígito verificador incorreto).",
    };
  }
  return {
    canonical: digits,
    valid: false,
    error: "Documento deve ter 11 dígitos (CPF) ou 14 dígitos (CNPJ).",
  };
}

export function formatDocumentDisplay(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  }
  if (digits.length === 14) {
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  }
  return raw || "";
}

export function normalizeOriginChannel(raw?: string | null): string {
  const clean = String(raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return clean || "nao_informado";
}
