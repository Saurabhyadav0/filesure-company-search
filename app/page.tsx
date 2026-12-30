import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CompanySearch } from "@/components/company-search";
import { parseCompanies } from "@/lib/companies";
import { STATUSES } from "@/lib/types";

const companies = parseCompanies(
  readFileSync(join(process.cwd(), "public", "data", "companies.csv"), "utf8"),
);
const states = [...new Set(companies.map((c) => c.state))].sort();

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Rendered per request so a shared search link arrives with its results in place. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, Param>>;
}) {
  const params = await searchParams;
  const state = one(params.state);
  const status = one(params.status);

  return (
    <CompanySearch
      companies={companies}
      states={states}
      initial={{
        query: one(params.q),
        // Unknown filter values in the URL are ignored.
        state: states.includes(state) ? state : "",
        status: STATUSES.find((s) => s === status) ?? "",
      }}
    />
  );
}
