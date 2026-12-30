import { STATUSES, type Company } from "./types";

const HEADER =
  "company_number,name,old_name,state,incorporated,status,paid_up_capital_inr";
export const CIN = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
export const LLPIN = /^[A-Z]{3}-?\d{4}$/;

/**
 * Parses the supplied CSV and throws on anything malformed, so bad data stops
 * the build instead of reaching users. The file has no quoted fields; if one
 * ever appears we fail loudly rather than split it incorrectly.
 */
export function parseCompanies(csv: string): Company[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== HEADER) throw new Error(`Unexpected CSV header: ${header}`);

  const seen = new Set<string>();
  return lines.map((line, index) => {
    const fail = (reason: string): never => {
      throw new Error(`companies.csv line ${index + 2}: ${reason}`);
    };
    if (line.includes('"')) fail("quoted fields are not supported");

    const fields = line.split(",");
    if (fields.length !== 7) fail(`expected 7 fields, got ${fields.length}`);
    const [number, name, oldName, state, incorporated, status, capital] =
      fields as [string, string, string, string, string, string, string];

    if (!CIN.test(number) && !LLPIN.test(number))
      fail(`invalid registration number "${number}"`);
    if (seen.has(number)) fail(`duplicate registration number "${number}"`);
    seen.add(number);
    if (!name || !state) fail("name and state are required");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(incorporated))
      fail(`invalid date "${incorporated}"`);
    if (!/^\d+$/.test(capital)) fail(`invalid capital "${capital}"`);

    return {
      registrationNumber: number,
      name,
      formerName: oldName || null,
      state,
      incorporated,
      status:
        STATUSES.find((s) => s === status) ?? fail(`unknown status "${status}"`),
      paidUpCapitalInr: Number(capital),
    };
  });
}
