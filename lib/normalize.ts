/**
 * Normalised text is only ever used for comparison. It is never displayed and
 * never used as an identity: two companies may normalise to the same text and
 * still be returned as two results.
 */

const LEGAL_ALIASES: Record<string, string[]> = {
  pvt: ["private"],
  ltd: ["limited"],
  pvtltd: ["private", "limited"],
};

const LEGAL_WORDS = new Set(["private", "limited", "llp"]);

export const isLegalWord = (token: string) => LEGAL_WORDS.has(token);

/** "M/s. BLUE-PEAK  Infra Pvt. Ltd." -> ["m","s","blue","peak","infra","private","limited"] */
export function tokenize(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\bl l p\b/g, "llp")
    // "(P) Ltd", including while "Ltd" is still being typed.
    .replace(/\bp (?=(ltd|limited)\b|l(t|i|im|imi|imit|imite)?$)/g, "private ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .flatMap((token) =>
      Object.hasOwn(LEGAL_ALIASES, token) ? LEGAL_ALIASES[token]! : [token],
    );
}

/**
 * Registration numbers: ignore case, spaces, hyphens and a "CIN No." label. If a
 * complete CIN appears anywhere in the text, such as after a company name, only
 * the CIN is returned.
 */
export function normalizeRegistration(text: string): string {
  const id = text
    .normalize("NFKC")
    .trim()
    .replace(/^(cin|llpin)\b[\s:.#-]*((no|number)\b[\s:.#-]*)?/i, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return id.match(/[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}/)?.[0] ?? id;
}
