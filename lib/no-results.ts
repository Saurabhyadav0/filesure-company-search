import { CIN, LLPIN } from "./companies";
import { plural } from "./format";
import { normalizeRegistration } from "./normalize";
import type { MatchType } from "./types";

export interface NoResultsMessage {
  title: string;
  detail: string;
}

/** Explains why a query matched no company, before any filters. */
export function explainNoResults(query: string): NoResultsMessage {
  if (!/[\p{L}\p{N}]/u.test(query))
    return {
      title: "Enter a name or number to search",
      detail:
        "This search contains only symbols. Use letters or digits from a company name, former name or CIN.",
    };

  const id = normalizeRegistration(query);
  if (CIN.test(id) || LLPIN.test(id))
    return {
      title: "No company has this registration number",
      detail:
        "The number is correctly formed but is not in this dataset. Check it against your source document, or search by name.",
    };

  // Mostly digits and fairly long: a registration number, not a name.
  if (id.length >= 8 && id.replace(/\D/g, "").length >= id.length / 2)
    return {
      title: "This is not a valid CIN",
      detail:
        id.length === 21
          ? "A CIN is a letter, 5 digits, a 2-letter state code, a 4-digit year, a 3-letter company type and 6 digits."
          : `A CIN has 21 characters and this has ${id.length}. Check for missing or extra characters, or enter just the last 6 digits.`,
    };

  return {
    title: "No matching companies",
    detail:
      "Try fewer words, the first part of the name, a former name or the CIN. To narrow by place, use the State filter instead of typing it.",
  };
}

/** Explains an empty list when filters, not the query, removed every result. */
export function explainFilteredOut({
  query,
  hidden,
  bestMatch,
  filters,
}: {
  query: string;
  hidden: number;
  bestMatch: MatchType | null;
  filters: string;
}): NoResultsMessage {
  if (bestMatch === "registration-similar")
    return {
      title: "No company has this registration number",
      detail: `No company has the number “${query}”. A similar number exists but is hidden by these filters: ${filters}.`,
    };
  if (bestMatch === "fuzzy")
    return {
      title: "No exact match, and similar names are hidden",
      detail: `No name matches “${query}” exactly. ${plural(hidden)} with a similar name ${hidden === 1 ? "is" : "are"} hidden by these filters: ${filters}.`,
    };
  return {
    title: "Your filters hide every match",
    detail: `${plural(hidden)} ${hidden === 1 ? "matches" : "match"}${query ? ` “${query}”` : ""}, but none with these filters: ${filters}.`,
  };
}
