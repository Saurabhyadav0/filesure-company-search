"use client";

import { useEffect, useState, type ReactNode } from "react";
import { formatDate, formatRupees } from "@/lib/format";
import type { CompanyStatus, SearchResult } from "@/lib/types";

/** Shared by the column headings and every row so they line up on wide screens. */
export const COLUMNS =
  "xl:grid xl:grid-cols-[minmax(0,1fr)_14.5rem_7rem_9rem_6rem_7rem] xl:gap-x-4";

const STATUS_COLOUR: Record<CompanyStatus, string> = {
  Active: "text-active",
  Amalgamated: "text-amalgamated",
  "Strike Off": "text-struck",
  "Under Liquidation": "text-liquidation",
};

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted xl:sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function CopyButton({
  value,
  announce,
}: {
  value: string;
  announce: (message: string) => void;
}) {
  const [label, setLabel] = useState("Copy");

  useEffect(() => {
    if (label === "Copy") return;
    const timer = setTimeout(() => setLabel("Copy"), 2000);
    return () => clearTimeout(timer);
  }, [label]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setLabel("Copied");
      announce(`Copied ${value}`);
    } catch {
      setLabel("Failed");
      announce("Could not copy. Select the number and copy it manually.");
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="min-h-8 min-w-14 cursor-pointer rounded-sm px-1.5 text-xs font-medium text-accent hover:bg-accent-soft"
    >
      {label}
      <span className="sr-only"> registration number {value}</span>
    </button>
  );
}

export function CompanyCard({
  result: { company, match },
  sharedBy,
  announce,
}: {
  result: SearchResult;
  /** How many companies in the dataset have exactly this name. */
  sharedBy: number;
  announce: (message: string) => void;
}) {
  return (
    <li
      id={company.registrationNumber}
      tabIndex={-1}
      className={`px-4 py-3 text-sm xl:items-baseline xl:px-5 ${COLUMNS}`}
    >
      <div>
        <h3 className="text-base leading-snug font-semibold">{company.name}</h3>
        {company.formerName &&
          (match?.field === "formerName" ? (
            <p className="mt-1 border-l-2 border-accent bg-accent-soft px-2 py-1">
              Your search matches this company’s former name,{" "}
              <strong className="font-semibold">{company.formerName}</strong>
            </p>
          ) : (
            <p className="mt-0.5 text-muted">Formerly {company.formerName}</p>
          ))}
        {sharedBy > 1 && (
          <p className="mt-0.5 text-muted">
            {sharedBy} companies have this exact name
          </p>
        )}
      </div>

      <dl className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-4 gap-y-2 sm:grid-cols-4 xl:contents">
        <Field label="CIN" className="col-span-full flex flex-wrap items-center gap-x-2 xl:col-span-1">
          <span className="flex flex-wrap items-center gap-x-1 xl:-my-1.5">
            <span className="font-mono text-[0.8125rem] font-medium wrap-anywhere">
              {company.registrationNumber}
            </span>
            <CopyButton value={company.registrationNumber} announce={announce} />
          </span>
        </Field>
        <Field label="State">{company.state}</Field>
        <Field label="Status">
          <span className={`font-medium ${STATUS_COLOUR[company.status]}`}>
            <span
              aria-hidden
              className="mr-1.5 inline-block size-2 rounded-full bg-current"
            />
            {company.status}
          </span>
        </Field>
        <Field label="Incorporated">{formatDate(company.incorporated)}</Field>
        <Field label="Paid-up capital" className="tabular-nums xl:text-right">
          {formatRupees(company.paidUpCapitalInr)}
        </Field>
      </dl>
    </li>
  );
}
