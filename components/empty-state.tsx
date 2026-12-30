import type { NoResultsMessage } from "@/lib/no-results";

export const outlineButton =
  "min-h-11 cursor-pointer rounded-sm border border-accent bg-white px-4 text-sm font-medium text-accent hover:bg-accent-soft";

export function EmptyState({
  message,
  onClearSearch,
  onResetFilters,
}: {
  message: NoResultsMessage;
  /** Omitted when there is no search to clear. */
  onClearSearch?: () => void;
  /** Omitted when resetting filters would not reveal anything. */
  onResetFilters?: () => void;
}) {
  return (
    <div className="border-y border-line bg-white px-4 py-8 lg:border-x lg:px-5">
      <h3 className="text-lg font-semibold">{message.title}</h3>
      <p className="mt-1 max-w-prose text-sm wrap-anywhere text-muted">
        {message.detail}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className={outlineButton}
          >
            Reset filters
          </button>
        )}
        {onClearSearch && (
          <button
            type="button"
            onClick={onClearSearch}
            className={outlineButton}
          >
            Clear search
          </button>
        )}
      </div>
    </div>
  );
}
