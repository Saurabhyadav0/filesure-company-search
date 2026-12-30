"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { plural } from "@/lib/format";
import { explainFilteredOut, explainNoResults } from "@/lib/no-results";
import { createSearch, limitLength } from "@/lib/search";
import type { Company, MatchType } from "@/lib/types";
import { COLUMNS, CompanyCard } from "./company-card";
import { EmptyState, outlineButton } from "./empty-state";
import { SearchFilters, type Criteria } from "./search-filters";

const PAGE_SIZE = 25;

const EXAMPLES = [
  { label: "Name", query: "Manthan Logistics" },
  { label: "Former name", query: "Harbourly Electricals Pvt Ltd" },
  { label: "CIN", query: "U16488TG1997PTC100685" },
];

/** A caution shown above results that are guesses, not matches. */
function similarityNotice(bestMatch: MatchType | null, query: string) {
  if (bestMatch === "fuzzy")
    return `Nothing is spelled exactly “${query}”. These are the closest names.`;
  if (bestMatch === "registration-similar")
    return "No company has the number you entered. This is the closest one, so compare every character before relying on it.";
  return null;
}

export function CompanySearch({
  companies,
  states,
  initial,
}: {
  companies: Company[];
  states: string[];
  initial: Criteria;
}) {
  const [criteria, setCriteria] = useState(initial);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [announcement, setAnnouncement] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const isFirstRender = useRef(true);

  const search = useMemo(() => createSearch(companies), [companies]);
  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { name } of companies)
      counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  }, [companies]);

  const { query, state, status } = criteria;
  const searched = limitLength(query).query;
  const { results, totalBeforeFilters, bestMatch, truncated } = useMemo(
    () => search(query, { state, status: status || null }),
    [search, query, state, status],
  );

  const filters = [state, status].filter(Boolean).join(", ");
  const notice = similarityNotice(bestMatch, searched);

  let summary = `All ${plural(results.length)}, A to Z`;
  if (searched && results.length && notice)
    summary = `No exact match, ${results.length} similar`;
  else if (searched) summary = `${plural(results.length)} found`;
  else if (filters) summary = `${plural(results.length)} match your filters`;

  const emptyMessage = totalBeforeFilters
    ? explainFilteredOut({
        query: searched,
        hidden: totalBeforeFilters,
        bestMatch,
        filters,
      })
    : explainNoResults(searched);

  // Names the search and filters, so two searches with equal counts differ.
  const spokenSummary = [
    summary + (searched && ` for ${searched}`) + (filters && `, in ${filters}`),
    results.length ? notice : `${emptyMessage.title}. ${emptyMessage.detail}`,
  ]
    .filter(Boolean)
    .join(". ");

  // The form works before React takes over, so on a slow connection people can
  // type or pick a filter first. Adopt whatever the form already shows.
  useEffect(() => {
    if (!formRef.current) return;
    const form = new FormData(formRef.current);
    setCriteria({
      query: String(form.get("q")),
      state: String(form.get("state")),
      status: String(form.get("status")) as Criteria["status"],
    });
  }, []);

  // Once typing pauses, update the URL and tell screen readers the outcome.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (searched) params.set("q", searched);
      if (state) params.set("state", state);
      if (status) params.set("status", status);
      const suffix = params.size ? `?${params}` : "";
      window.history.replaceState(null, "", window.location.pathname + suffix);
      setAnnouncement(spokenSummary);
    }, 400);
    return () => clearTimeout(timer);
  }, [searched, state, status, spokenSummary]);

  function update(change: Partial<Criteria>) {
    setCriteria((current) => ({ ...current, ...change }));
    setVisible(PAGE_SIZE);
  }

  function clearSearch() {
    update({ query: "" });
    inputRef.current?.focus();
  }

  function resetFilters() {
    // The button that was pressed disappears, so move focus somewhere useful.
    flushSync(() => update({ state: "", status: "" }));
    summaryRef.current?.focus();
  }

  function showMore() {
    const firstNew = results[visible]?.company.registrationNumber;
    flushSync(() => setVisible(visible + PAGE_SIZE));
    if (firstNew) document.getElementById(firstNew)?.focus();
  }

  return (
    <>
      <a
        href="#results"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to results
      </a>

      <header className="border-b border-line bg-white">
        <div className="mx-auto max-w-7xl px-4 pt-6 pb-5 lg:px-5">
          <h1 className="text-2xl font-semibold tracking-tight">
            Company search
          </h1>
          <p className="mt-1 text-sm text-muted">
            {companies.length} companies across {states.length} states. Synthetic
            sample data, not an official register.
          </p>

          <SearchFilters
            criteria={criteria}
            states={states}
            truncated={truncated}
            formRef={formRef}
            inputRef={inputRef}
            onChange={update}
            onClearSearch={clearSearch}
            // Results are already live; this also closes the phone keyboard.
            onSubmit={() => summaryRef.current?.focus()}
          />

          {!searched && !filters && (
            <div className="mt-3 text-sm">
              <p className="text-muted">
                Small spelling mistakes are fine. Examples:
              </p>
              <ul className="flex flex-wrap gap-x-5">
                {EXAMPLES.map((example) => (
                  <li key={example.label}>
                    <span className="text-muted">{example.label}: </span>
                    <button
                      type="button"
                      onClick={() => {
                        update({ query: example.query });
                        inputRef.current?.focus();
                      }}
                      className="min-h-8 cursor-pointer text-left font-medium wrap-anywhere text-accent underline underline-offset-4 hover:text-ink"
                    >
                      {example.query}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </header>

      <main
        id="results"
        tabIndex={-1}
        className="mx-auto max-w-7xl pb-12 lg:px-5"
      >
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-4 py-1.5 lg:px-0">
          <h2 ref={summaryRef} tabIndex={-1} className="font-semibold">
            {summary}
          </h2>
          {filters && results.length > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-11 cursor-pointer rounded-sm px-2 text-sm font-medium text-accent underline underline-offset-4 hover:bg-accent-soft"
            >
              Reset filters
            </button>
          )}
        </div>
        <p role="status" className="sr-only">
          {announcement}
        </p>

        {results.length === 0 ? (
          <EmptyState
            message={emptyMessage}
            onResetFilters={totalBeforeFilters ? resetFilters : undefined}
            onClearSearch={searched ? clearSearch : undefined}
          />
        ) : (
          <>
            {notice && (
              <p className="mx-4 mb-3 border-l-2 border-liquidation bg-white px-3 py-2 text-sm wrap-anywhere lg:mx-0">
                {notice}
              </p>
            )}
            <div className="border-y border-line bg-white lg:border-x">
              <div
                aria-hidden
                className={`hidden border-b border-line px-5 py-2 text-xs font-medium text-muted ${COLUMNS}`}
              >
                <span>Registered name</span>
                <span>CIN</span>
                <span>State</span>
                <span>Status</span>
                <span>Incorporated</span>
                <span className="text-right">Paid-up capital</span>
              </div>
              <ol className="divide-y divide-line">
                {results.slice(0, visible).map((result) => (
                  <CompanyCard
                    key={result.company.registrationNumber}
                    result={result}
                    sharedBy={nameCounts.get(result.company.name) ?? 1}
                    announce={setAnnouncement}
                  />
                ))}
              </ol>
            </div>
            {results.length > visible && (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 lg:px-0">
                <button
                  type="button"
                  onClick={showMore}
                  className={outlineButton}
                >
                  Show {Math.min(PAGE_SIZE, results.length - visible)} more
                </button>
                <p className="text-sm text-muted">
                  Showing {visible} of {results.length}
                </p>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
