import type { RefObject } from "react";
import { MAX_QUERY_LENGTH } from "@/lib/search";
import { STATUSES, type CompanyStatus } from "@/lib/types";

export interface Criteria {
  query: string;
  state: string;
  status: CompanyStatus | "";
}

const control =
  "h-11 w-full rounded-sm border border-field bg-white px-2 text-base sm:px-3";

export function SearchFilters({
  criteria: { query, state, status },
  states,
  truncated,
  formRef,
  inputRef,
  onChange,
  onClearSearch,
  onSubmit,
}: {
  criteria: Criteria;
  states: string[];
  truncated: boolean;
  formRef: RefObject<HTMLFormElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (change: Partial<Criteria>) => void;
  onClearSearch: () => void;
  onSubmit: () => void;
}) {
  return (
    <form
      ref={formRef}
      role="search"
      className="mt-5 grid gap-x-3 gap-y-3 min-[23.4rem]:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_13rem] lg:gap-x-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="min-[23.4rem]:col-span-2 lg:col-span-1">
        <label htmlFor="q" className="mb-1 block text-sm font-medium">
          Company name, former name or CIN
        </label>
        <div className="relative">
          <input
            ref={inputRef}
            id="q"
            name="q"
            type="search"
            value={query}
            onChange={(event) => onChange({ query: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                onClearSearch();
              }
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-describedby={truncated ? "q-truncated" : undefined}
            className={`${control} ${query ? "pr-18" : ""}`}
          />
          {query && (
            <button
              type="button"
              onClick={onClearSearch}
              className="absolute inset-y-1 right-1 cursor-pointer rounded-sm bg-white px-3 text-sm font-medium text-accent hover:bg-accent-soft"
            >
              Clear<span className="sr-only"> search</span>
            </button>
          )}
        </div>
        {truncated && (
          <p id="q-truncated" className="mt-1 text-sm text-liquidation">
            Only the first {MAX_QUERY_LENGTH} characters are searched.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="state" className="mb-1 block text-sm font-medium">
          State
        </label>
        <select
          id="state"
          name="state"
          value={state}
          onChange={(event) => onChange({ state: event.target.value })}
          className={control}
        >
          <option value="">All states</option>
          {states.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="status" className="mb-1 block text-sm font-medium">
          Status
        </label>
        <select
          id="status"
          name="status"
          value={status}
          onChange={(event) =>
            onChange({ status: event.target.value as Criteria["status"] })
          }
          className={control}
        >
          <option value="">All statuses</option>
          {STATUSES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
    </form>
  );
}
