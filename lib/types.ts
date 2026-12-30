export const STATUSES = [
  "Active",
  "Amalgamated",
  "Strike Off",
  "Under Liquidation",
] as const;

export type CompanyStatus = (typeof STATUSES)[number];

export interface Company {
  /** CIN (companies) or LLPIN (LLPs). The only unique identifier. */
  registrationNumber: string;
  name: string;
  formerName: string | null;
  state: string;
  /** ISO date, YYYY-MM-DD. */
  incorporated: string;
  status: CompanyStatus;
  paidUpCapitalInr: number;
}

/** Best first. A result in an earlier tier always outranks one in a later tier. */
export const TIERS = [
  "registration-exact",
  "registration-partial",
  "registration-similar",
  "name-exact",
  "former-name-exact",
  "prefix",
  "token",
  "fuzzy",
] as const;

export type MatchType = (typeof TIERS)[number];

export interface SearchMatch {
  type: MatchType;
  field: "registrationNumber" | "name" | "formerName";
}

export interface SearchResult {
  company: Company;
  /** Null when browsing with an empty query. */
  match: SearchMatch | null;
}

export interface SearchFilters {
  state?: string | null;
  status?: CompanyStatus | null;
}

export interface SearchResponse {
  results: SearchResult[];
  /** Matches before filters, so the UI can tell "no match" from "filtered out". */
  totalBeforeFilters: number;
  /** Best match before filters. Null when browsing or when nothing matched. */
  bestMatch: MatchType | null;
  /** True when the query was cut to MAX_QUERY_LENGTH. */
  truncated: boolean;
}
