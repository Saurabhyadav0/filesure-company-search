import { editDistance, prefixEditDistance } from "./edit-distance";
import { isLegalWord, normalizeRegistration, tokenize } from "./normalize";
import {
  TIERS,
  type Company,
  type MatchType,
  type SearchFilters,
  type SearchMatch,
  type SearchResponse,
  type SearchResult,
} from "./types";

export const MAX_QUERY_LENGTH = 100;

interface IndexedName {
  field: "name" | "formerName";
  original: string;
  text: string;
  tokens: string[];
  /** Tokens without private/limited/llp. */
  core: string[];
  legal: string;
}

interface IndexedCompany {
  company: Company;
  registration: string;
  names: IndexedName[];
}

interface Candidate {
  company: Company;
  match: SearchMatch;
  /** Tie-breakers within a tier, compared left to right; lower is better. */
  rank: number[];
}

function indexName(
  field: IndexedName["field"],
  original: string,
): IndexedName {
  const tokens = tokenize(original);
  return {
    field,
    original,
    text: tokens.join(" "),
    tokens,
    core: tokens.filter((t) => !isLegalWord(t)),
    legal: tokens.filter(isLegalWord).join(" "),
  };
}

const byId = (a: Company, b: Company) =>
  a.registrationNumber < b.registrationNumber ? -1 : 1;

const byName = (a: Company, b: Company) =>
  a.name === b.name ? 0 : a.name < b.name ? -1 : 1;

function compareCandidates(a: Candidate, b: Candidate): number {
  const tier = TIERS.indexOf(a.match.type) - TIERS.indexOf(b.match.type);
  if (tier) return tier;
  for (let i = 0; i < a.rank.length; i++) {
    const difference = a.rank[i]! - (b.rank[i] ?? 0);
    if (difference) return difference;
  }
  return (
    byName(a.company, b.company) ||
    Number(b.company.status === "Active") -
      Number(a.company.status === "Active") ||
    byId(a.company, b.company)
  );
}

// --- Registration numbers -------------------------------------------------

/**
 * Returns null when the query does not look like a registration number, in
 * which case it is searched as a name.
 */
function searchRegistrations(
  index: IndexedCompany[],
  query: string,
): Candidate[] | null {
  const id = normalizeRegistration(query);
  if (id.length < 4 || id.replace(/\D/g, "").length < 3) return null;

  const candidate = (
    { company }: IndexedCompany,
    type: MatchType,
    rank: number,
  ): Candidate => ({
    company,
    match: { type, field: "registrationNumber" },
    rank: [rank],
  });

  const exact = index.filter((e) => e.registration === id);
  if (exact.length) return exact.map((e) => candidate(e, "registration-exact", 0));

  const partial = index.filter((e) => e.registration.includes(id));
  if (partial.length)
    return partial.map((e) =>
      candidate(e, "registration-partial", e.registration.indexOf(id)),
    );

  // Only a full-length CIN is long enough to forgive typing errors safely: any
  // two real CINs in the dataset are at least 5 edits apart. LLPINs are not.
  if (!/^[A-Z0-9]{19,23}$/.test(id) || id.replace(/\D/g, "").length < 12)
    return null;
  return index
    .map((e) => candidate(e, "registration-similar", editDistance(id, e.registration)))
    .filter((c) => c.rank[0]! <= 2);
}

// --- Names ----------------------------------------------------------------

interface NameQuery {
  raw: string;
  text: string;
  /** Words that must all match. */
  required: string[];
  core: string[];
  legal: string;
}

/** Words people add around a name: "M/s X", "The X Company", "X & Y". */
const FILLER_WORDS = new Set(["the", "and", "co", "company", "messrs"]);

/** `vocabulary` holds every word in the dataset, so real name words are kept. */
function parseNameQuery(
  query: string,
  vocabulary: Set<string>,
): NameQuery | null {
  const all = tokenize(query.replace(/^\s*m\s*\/\s*s\b/i, ""));
  const meaningful = all.filter(
    (t) => !FILLER_WORDS.has(t) || vocabulary.has(t),
  );
  const tokens = meaningful.length ? meaningful : all;
  if (!tokens.length) return null;

  // "manthan logistics pv" is someone midway through typing "pvt".
  const last = tokens.at(-1)!;
  if (tokens.length > 1 && last === "pv") tokens[tokens.length - 1] = "private";
  if (tokens.length > 1 && last === "lt") tokens[tokens.length - 1] = "limited";

  const core = [...new Set(tokens.filter((t) => !isLegalWord(t)))];
  return {
    raw: query.toLowerCase(),
    text: tokens.join(" "),
    required: core.length ? core : [...new Set(tokens)],
    core,
    legal: tokens.filter(isLegalWord).join(" "),
  };
}

/** Exact word, or the start of one. Very short fragments only count as the last word typed. */
function matchesToken(query: NameQuery, position: number, word: string) {
  const token = query.required[position]!;
  if (token === word) return true;
  const isLastOfMany =
    position > 0 && position === query.required.length - 1;
  return (token.length >= 3 || isLastOfMany) && word.startsWith(token);
}

interface WordTypos {
  /** Typos between the two whole words. */
  whole: number;
  /**
   * Typos if the name's word may be unfinished: "kavery" is one typo from
   * "kaveri|ya". More than one is too loose, so that falls back to `whole`.
   */
  unfinished: number;
}

type CompareWords = (token: string, word: string) => WordTypos;

/** Remembers comparisons for one query, because names share few distinct words. */
function createWordComparer(): CompareWords {
  const cache = new Map<string, WordTypos>();
  return (token, word) => {
    const key = `${token} ${word}`;
    let typos = cache.get(key);
    if (!typos) {
      const whole = editDistance(token, word);
      const unfinished = prefixEditDistance(token, word) <= 1 ? 1 : whole;
      typos = { whole, unfinished: Math.min(whole, unfinished) };
      cache.set(key, typos);
    }
    return typos;
  };
}

/** Words found in too many names to identify a company on their own. */
const isGenericWord = (word: string) => isLegalWord(word) || word === "india";

function literalMatch(
  query: NameQuery,
  name: IndexedName,
): { type: MatchType; rank: number[] } | null {
  const isFormer = Number(name.field === "formerName");

  if (name.text === query.text)
    return {
      type: isFormer ? "former-name-exact" : "name-exact",
      // "Infra (India)" and "Infra India" are different companies: exact
      // spelling comes first, the punctuation variant second.
      rank: [Number(name.original.toLowerCase() !== query.raw)],
    };

  const rank = [
    isFormer,
    Number(query.legal !== "" && query.legal !== name.legal),
    name.core.length,
  ];
  if (name.text.startsWith(query.text)) return { type: "prefix", rank };

  const everyToken = query.required.every((_, i) =>
    name.tokens.some((word) => matchesToken(query, i, word)),
  );
  if (everyToken) return { type: "token", rank };

  // Word boundaries in the wrong place: "blue peak infra", "manthanlogistics".
  const joined = query.core.join("");
  if (joined.length >= 5 && name.core.join("").startsWith(joined))
    return { type: "token", rank };

  return null;
}

/**
 * Matches despite typos. The first word of a name (the brand) identifies it, so
 * it is forgiven most. Other words, such as "trading", are easy to hit by
 * accident ("framing"), so they need support from another word in the query.
 */
function fuzzyMatch(
  query: NameQuery,
  name: IndexedName,
  compare: CompareWords,
): { type: MatchType; rank: number[] } | null {
  const brand = name.tokens[0]!;
  // Short words sit close to the start of many longer ones ("heart", "health").
  const distance = (token: string, word: string) =>
    compare(token, word)[token.length >= 6 ? "unfinished" : "whole"];
  const matchesBrand = (token: string) =>
    token.length >= 5 && distance(token, brand) <= (token.length < 7 ? 1 : 2);

  let total = 0;
  for (const [i, token] of query.required.entries()) {
    const others = query.required.filter((_, j) => j !== i);
    const besideExactWord = others.some(
      (other) => !isGenericWord(other) && name.tokens.includes(other),
    );
    const besideBrand = others.some(matchesBrand);

    const costs = name.tokens.flatMap((word) => {
      if (matchesToken(query, i, word)) return [0];

      const cost = besideExactWord
        ? compare(token, word).unfinished
        : distance(token, word);
      let allowed = 0;
      if (isGenericWord(word)) {
        if (token.length >= 5 && (besideExactWord || besideBrand)) allowed = 1;
      } else if (besideExactWord && token.length >= 4) {
        allowed = token.length >= 5 && word.length >= 7 ? 2 : 1;
      } else if (word === brand) {
        if (matchesBrand(token)) allowed = 2;
      } else if (token.length >= 5) {
        if (besideBrand) allowed = token.length < 7 ? 1 : 2;
        else if (token[0] === word[0]) allowed = 1;
      }
      return cost <= allowed ? [cost] : [];
    });
    if (!costs.length) return null;
    total += Math.min(...costs);
  }
  return {
    type: "fuzzy",
    rank: [
      total,
      Number(name.field === "formerName"),
      Number(query.legal !== "" && query.legal !== name.legal),
      name.core.length,
    ],
  };
}

function searchNames(
  index: IndexedCompany[],
  vocabulary: Set<string>,
  query: string,
): Candidate[] {
  const parsed = parseNameQuery(query, vocabulary);
  if (!parsed) return [];

  const run = (
    matcher: (name: IndexedName) => ReturnType<typeof literalMatch>,
  ): Candidate[] =>
    index.flatMap(({ company, names }) => {
      const candidates = names.flatMap((name) => {
        const found = matcher(name);
        return found
          ? [{ company, match: { type: found.type, field: name.field }, rank: found.rank }]
          : [];
      });
      // One result per company: its better-ranked name.
      return candidates.sort(compareCandidates).slice(0, 1);
    });

  // Guess at typos only when nothing matches what was actually typed.
  const literal = run((name) => literalMatch(parsed, name));
  if (literal.length) return literal;
  const compare = createWordComparer();
  return run((name) => fuzzyMatch(parsed, name, compare));
}

// --- Public API -----------------------------------------------------------

/** The part of a query that is actually searched. */
export function limitLength(query: string): { query: string; truncated: boolean } {
  const clean = query.trim().replace(/\s+/g, " ");
  if (clean.length <= MAX_QUERY_LENGTH) return { query: clean, truncated: false };
  const cut = clean.slice(0, MAX_QUERY_LENGTH);
  // Drop a word sliced in half, unless the whole query is one long word.
  const isMidWord = clean[MAX_QUERY_LENGTH] !== " " && cut.includes(" ");
  return {
    query: isMidWord ? cut.slice(0, cut.lastIndexOf(" ")) : cut.trim(),
    truncated: true,
  };
}

/** Indexes the companies once and returns a synchronous search function. */
export function createSearch(companies: readonly Company[]) {
  const index: IndexedCompany[] = companies.map((company) => ({
    company,
    registration: normalizeRegistration(company.registrationNumber),
    names: [
      indexName("name", company.name),
      ...(company.formerName ? [indexName("formerName", company.formerName)] : []),
    ],
  }));
  const vocabulary = new Set(
    index.flatMap(({ names }) => names.flatMap((name) => name.tokens)),
  );
  const browse: SearchResult[] = companies
    .toSorted((a, b) => byName(a, b) || byId(a, b))
    .map((company) => ({ company, match: null }));

  return function search(
    rawQuery: string,
    filters: SearchFilters = {},
  ): SearchResponse {
    const { query, truncated } = limitLength(rawQuery);
    const matches: SearchResult[] = query
      ? (searchRegistrations(index, query) ?? searchNames(index, vocabulary, query))
          .sort(compareCandidates)
          .map(({ company, match }) => ({ company, match }))
      : browse;

    // Filters run last and never change how a query is interpreted. Otherwise a
    // filter hiding every real match would trigger fuzzy guesses in their place.
    const results = matches.filter(
      ({ company }) =>
        (!filters.state || company.state === filters.state) &&
        (!filters.status || company.status === filters.status),
    );
    return {
      results,
      totalBeforeFilters: matches.length,
      bestMatch: matches[0]?.match?.type ?? null,
      truncated,
    };
  };
}
