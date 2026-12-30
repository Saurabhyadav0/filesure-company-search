import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCompanies } from "../lib/companies";
import { editDistance } from "../lib/edit-distance";
import { tokenize } from "../lib/normalize";
import { createSearch, MAX_QUERY_LENGTH } from "../lib/search";
import { STATUSES, type Company, type SearchFilters } from "../lib/types";

const csv = readFileSync(new URL("../public/data/companies.csv", import.meta.url), "utf8");
const companies = parseCompanies(csv);
const search = createSearch(companies);

const ids = (query: string, filters?: SearchFilters) =>
  search(query, filters).results.map((r) => r.company.registrationNumber);
const names = (query: string) =>
  search(query).results.map((r) => r.company.name);
const types = (query: string) => [
  ...new Set(search(query).results.map((r) => r.match?.type)),
];
const first = (query: string) => search(query).results[0];

/** Brand and sector, e.g. "manthan logistics". Every name starts with these. */
const brandAndSector = (name: string) =>
  name.toLowerCase().split(" ").slice(0, 2).join(" ");

// Every "Manthan Logistics ..." row in the CSV.
const MANTHAN_PRIVATE = [
  "U10578RJ2006PTC147813",
  "U16488TG1997PTC100685",
  "U41667KA1994PTC104110",
  "U98736TG2000PTC157129",
  "U36240MH2012PTC125756", // Amalgamated, so after the Active ones
];
const MANTHAN_LIMITED = "U10105KL2018PLC137675";
const MANTHAN_INDIA = "U42931RJ2008PTC175761";
const ALL_MANTHAN = [...MANTHAN_PRIVATE, MANTHAN_LIMITED, MANTHAN_INDIA].sort();

describe("dataset", () => {
  it("parses all 600 rows", () => {
    expect(companies).toHaveLength(600);
    expect(companies.filter((c) => c.formerName)).toHaveLength(90);
  });

  it("rejects malformed rows", () => {
    const lines = csv.trim().split("\n");
    const parse = (...rows: string[]) => () =>
      parseCompanies([lines[0], ...rows].join("\n"));
    expect(parse(lines[1]!, lines[1]!)).toThrow(/line 3: duplicate/);
    expect(parse(lines[1]!.replace("Strike Off", "Closed"))).toThrow(/unknown status/);
    expect(parse(`${lines[1]},extra`)).toThrow(/expected 7 fields/);
  });
});

describe("registration numbers", () => {
  it("finds every company by its own CIN, and only that company", () => {
    for (const { registrationNumber } of companies) {
      expect(ids(registrationNumber)).toEqual([registrationNumber]);
      expect(first(registrationNumber)?.match?.type).toBe("registration-exact");
    }
  });

  it.each([
    "u16488tg1997ptc100685",
    "  U16488 TG1997 PTC100685 ",
    "U16488-TG-1997-PTC-100685",
    "CIN: U16488TG1997PTC100685",
    "CIN No. U16488 TG1997 PTC100685",
    "CIN Number: U16488TG1997PTC100685",
    "Manthan Logistics Private Limited (U16488TG1997PTC100685)",
  ])("ignores formatting: %s", (query) => {
    expect(ids(query)).toEqual(["U16488TG1997PTC100685"]);
    expect(types(query)).toEqual(["registration-exact"]);
  });

  it("finds part of a CIN", () => {
    expect(ids("100685")).toEqual(["U16488TG1997PTC100685"]);
    expect(ids("U16488TG")).toEqual(["U16488TG1997PTC100685"]);
    expect(types("100685")).toEqual(["registration-partial"]);
  });

  it("labels a mistyped CIN as similar, not exact", () => {
    for (const query of [
      "U16488TG1997PTC100658", // swapped
      "U16489TG1997PTC100685", // wrong digit
      "U1648TG1997PTC100685", // missing digit
    ]) {
      expect(ids(query)).toEqual(["U16488TG1997PTC100685"]);
      expect(types(query)).toEqual(["registration-similar"]);
    }
  });

  it("returns nothing for a well-formed CIN that does not exist", () => {
    expect(ids("L99999GA2001PLC999999")).toEqual([]);
  });

  it("matches LLPINs exactly (synthetic: the dataset has no LLPs)", () => {
    const llp = (registrationNumber: string): Company => ({
      ...companies[0]!,
      registrationNumber,
      name: "Example Advisors LLP",
    });
    const llpSearch = createSearch([llp("AAB-1234"), llp("AAB-1235")]);
    for (const query of ["AAB-1234", "aab1234", "LLPIN: AAB 1234"]) {
      const { results } = llpSearch(query);
      expect(results.map((r) => r.company.registrationNumber)).toEqual(["AAB-1234"]);
      expect(results[0]?.match?.type).toBe("registration-exact");
    }
    expect(llpSearch("AAB-1236").results).toEqual([]);
  });
});

describe("ranking", () => {
  it("puts exact names first, then the lookalikes", () => {
    const results = search("Manthan Logistics Private Limited").results;
    expect(results.map((r) => r.company.registrationNumber)).toEqual([
      ...MANTHAN_PRIVATE,
      MANTHAN_INDIA,
      MANTHAN_LIMITED,
    ]);
    expect(results.map((r) => r.match?.type)).toEqual([
      ...Array(5).fill("name-exact"),
      "token",
      "token",
    ]);
  });

  it("puts current names before former names", () => {
    const results = search("Harbourly Electricals Private Limited").results;
    expect(
      results.slice(0, 3).map((r) => [r.company.registrationNumber, r.match?.type]),
    ).toEqual([
      ["U78609RJ2019PTC145210", "name-exact"],
      ["U16488TG1997PTC100685", "former-name-exact"],
      ["U80635KL2019PTC169733", "former-name-exact"], // stored as "Pvt Ltd"
    ]);
  });

  it("finds every company by its former name and says so", () => {
    for (const company of companies.filter((c) => c.formerName)) {
      const hit = search(company.formerName!).results.find(
        (r) => r.company === company,
      );
      expect(hit?.match).toEqual({ type: "former-name-exact", field: "formerName" });
    }
  });

  it("finds every company by its current name as an exact match", () => {
    for (const company of companies) {
      const results = search(company.name).results;
      expect(results.find((r) => r.company === company)?.match?.type).toBe("name-exact");
      expect(results[0]?.company.name).toBe(company.name);
    }
  });

  it("ranks prefix matches above word matches", () => {
    // "infra" starts no name; "indrayani" does.
    expect(types("indrayani")).toEqual(["prefix"]);
    expect(types("infra")).toEqual(["token"]);
    expect(types("ind")).toEqual(["prefix", "token"]);
    expect(first("ind")?.company.name).toMatch(/^Indrayani/);
  });

  it("matches words in any order and partial words", () => {
    expect(ids("logistics manthan").sort()).toEqual(ALL_MANTHAN);
    expect(ids("manth logis").sort()).toEqual(ALL_MANTHAN);
    expect(types("logistics manthan")).toEqual(["token"]);
  });

  it("keeps identical names together in broad searches", () => {
    const list = names("manthan");
    const runs = list.filter((name, i) => name !== list[i - 1]);
    expect(runs).toHaveLength(new Set(list).size);
  });

  it("does not combine words from a current and a former name", () => {
    // "X Logistics" formerly called "Manthan Y" must not match.
    for (const { company } of search("manthan logistics").results)
      expect(
        [company.name, company.formerName ?? ""].map(brandAndSector),
      ).toContain("manthan logistics");
  });
});

describe("normalization", () => {
  it.each([
    "MANTHAN LOGISTICS PRIVATE LIMITED",
    "manthan logistics pvt ltd",
    "Manthan Logistics Pvt. Ltd.",
    "Manthan Logistics Pvt.Ltd",
    "Manthan Logistics (P) Ltd",
    "  manthan \t logistics,  private   limited ",
  ])("treats as the same exact name: %s", (query) => {
    expect(ids(query)).toEqual(ids("Manthan Logistics Private Limited"));
    expect(first(query)?.match?.type).toBe("name-exact");
  });

  it.each([
    "M/s Manthan Logistics Pvt Ltd",
    "M/s. Manthan Logistics Pvt Ltd",
    "Messrs Manthan Logistics Pvt Ltd",
    "The Manthan Logistics Company Pvt Ltd",
    "Manthan & Logistics Pvt Ltd",
  ])("ignores filler words: %s", (query) => {
    expect(ids(query)).toEqual(ids("Manthan Logistics Private Limited"));
  });

  it("keeps filler words that are part of a real name", () => {
    const named = (name: string, n: number): Company => ({
      ...companies[0]!,
      name,
      registrationNumber: `U10000MH2000PTC00000${n}`,
    });
    const custom = createSearch([
      named("Salt Limited", 1),
      named("Salt Company Limited", 2),
    ]);
    const { results } = custom("Salt Company Ltd");
    expect(results.map((r) => r.company.name)).toEqual(["Salt Company Limited"]);
  });

  it("keeps finding a company at every keystroke of its name", () => {
    for (const full of [
      "Manthan Logistics Private Limited",
      "Manthan Logistics Pvt. Ltd.",
      "Manthan Logistics (P) Limited",
    ])
      for (let end = 1; end <= full.length; end++)
        expect(ids(full.slice(0, end)), full.slice(0, end)).toContain(
          "U16488TG1997PTC100685",
        );
  });

  it("keeps Limited and Private Limited apart", () => {
    const results = search("Manthan Logistics Ltd").results;
    expect(results[0]?.company.registrationNumber).toBe(MANTHAN_LIMITED);
    expect(results.filter((r) => r.match?.type === "name-exact")).toHaveLength(1);
  });

  it("keeps India and non-India names apart", () => {
    const exact = search("Manthan Logistics India Pvt Ltd").results;
    expect(exact.map((r) => r.company.registrationNumber)).toEqual([MANTHAN_INDIA]);
  });

  it("returns same-named companies as separate results", () => {
    // Same name, state and year; only the CIN differs reliably.
    expect(ids("Everline Agro Private Limited")).toEqual(
      expect.arrayContaining(["U55060GJ1987PTC151649", "U97818GJ1987PTC174665"]),
    );
  });

  it("preserves original names, punctuation included", () => {
    const hit = search("girnar infra india ltd").results[0]!;
    expect(hit.company.name).toBe("Girnar Infra (India) Limited");
    expect(names("")).toEqual(expect.arrayContaining(companies.map((c) => c.name)));
  });

  it("does not turn private and limited into one another", () => {
    expect(tokenize("Foo Pvt")).toEqual(["foo", "private"]);
    expect(tokenize("P Foods Ltd")).toEqual(["p", "foods", "limited"]);
  });
});

describe("spelling mistakes", () => {
  it.each([
    ["mantan logistcs", "manthan logistics"],
    ["vasundhara chemicals", "vasundhra chemicals"],
    ["kavery trading", "kaveriya trading"],
    ["zefyrus steel", "zephyrus steels"],
    ["orkidale foods", "orchidale foods"],
    ["girnaar infra", "girnar infra"],
    ["uayan steels", "udayan steels"],
    ["amnthan logistics", "manthan logistics"],
    ["blue peak infra", "bluepeak infra"],
    ["udayan argo", "udayan agro"],
    ["westbrooke fods", "westbrooke foods"],
    ["quillon stel", "quillon steels"],
    ["qulon steels", "quillon steels"],
    ["chndka textiles", "chandika textiles"],
    ["manthanlogistics", "manthan logistics"],
  ])("%s finds only %s", (query, expected) => {
    const { results } = search(query);
    const wanted = companies.filter((c) =>
      [c.name, c.formerName ?? ""].some((n) => brandAndSector(n) === expected),
    );
    expect(wanted.length).toBeGreaterThan(0);
    expect(new Set(results.map((r) => r.company))).toEqual(new Set(wanted));
  });

  it("recovers one typo in a sector of 4+ typed letters beside an exact brand", () => {
    const failures: string[] = [];
    for (const target of new Set(companies.map((c) => brandAndSector(c.name)))) {
      const [brand, sector] = target.split(" ") as [string, string];
      for (let i = 0; i < sector.length; i++) {
        const before = sector.slice(0, i);
        const typos = [
          before + sector.slice(i + 1),
          `${before}z${sector.slice(i + 1)}`,
          `${before}z${sector.slice(i)}`,
          before + (sector[i + 1] ?? "") + sector[i] + sector.slice(i + 2),
        ];
        for (const typo of typos.filter((t) => t.length >= 4))
          if (!names(`${brand} ${typo}`).some((n) => brandAndSector(n) === target))
            failures.push(`${brand} ${typo}`);
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);

  it("tolerates a misspelled suffix but still respects it", () => {
    expect(ids("mantan logistics privte limted")).toEqual([
      ...MANTHAN_PRIVATE,
      MANTHAN_INDIA,
    ]);
  });

  it("recovers every one-letter omission in every brand + sector", () => {
    const failures: string[] = [];
    for (const target of new Set(companies.map((c) => brandAndSector(c.name)))) {
      const [brand, sector] = target.split(" ") as [string, string];
      for (let i = 0; i < brand.length; i++) {
        const query = `${brand.slice(0, i)}${brand.slice(i + 1)} ${sector}`;
        const top = first(query)?.company.name ?? "";
        if (brandAndSector(top) !== target) failures.push(`${query} -> ${top}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("corrects a lone word", () => {
    const { results } = search("logistcs");
    expect(results.length).toBeGreaterThan(0);
    for (const { company } of results)
      expect(`${company.name} ${company.formerName}`).toContain("Logistics");
    expect(first("mantan")?.company.name).toMatch(/^Manthan/);
  });

  it("does not guess when something matches literally", () => {
    expect(types("manthan")).not.toContain("fuzzy");
  });
});

describe("irrelevant matches", () => {
  it.each([
    "tata motors",
    "reliance industries",
    "sun pharma",
    "indian oil",
    "wipro",
    "agra", // one letter from "Agro"
    "wealth", // Healthcare
    "framing", // Trading
    "training",
    "select", // Electricals
    "primate", // Private
    "unlimited",
    "heart",
    "paver", // Kaveriya
    "xz",
    "asdfgh",
    "!!!",
    "महाराष्ट्र",
    "constructor",
  ])("returns nothing for %s", (query) => {
    expect(ids(query)).toEqual([]);
  });

  it("only matches the start of a name for one or two letters", () => {
    for (const query of ["m", "in"]) {
      expect(types(query)).toEqual(["prefix"]);
    }
  });
});

describe("empty and long queries", () => {
  it.each(["", "   \n "])("browses all companies for a blank query", (query) => {
    const { results, totalBeforeFilters } = search(query);
    expect(results).toHaveLength(600);
    expect(totalBeforeFilters).toBe(600);
    expect(results[0]?.match).toBeNull();
  });

  it("truncates long queries without losing the match", () => {
    const response = search("manthan logistics ".repeat(5000));
    expect(response.truncated).toBe(true);
    expect(response.results.map((r) => r.company.registrationNumber).sort()).toEqual(
      ALL_MANTHAN,
    );
    expect(search("x".repeat(MAX_QUERY_LENGTH)).truncated).toBe(false);
    expect(search("x".repeat(MAX_QUERY_LENGTH + 1)).truncated).toBe(true);
  });
});

describe("filters", () => {
  it("applies each state and status to the full list", () => {
    for (const state of new Set(companies.map((c) => c.state)))
      for (const status of STATUSES) {
        const expected = companies.filter(
          (c) => c.state === state && c.status === status,
        );
        const { results } = search("", { state, status });
        expect(new Set(results.map((r) => r.company))).toEqual(new Set(expected));
      }
  });

  it("combines with a query and keeps the ranking", () => {
    expect(ids("manthan logistics pvt ltd", { state: "Telangana" })).toEqual([
      "U16488TG1997PTC100685",
      "U98736TG2000PTC157129",
    ]);
    expect(
      ids("manthan logistics", { state: "Rajasthan", status: "Amalgamated" }),
    ).toEqual([MANTHAN_INDIA]);
  });

  it("applies to registration number searches", () => {
    expect(ids("U16488TG1997PTC100685", { state: "Kerala" })).toEqual([]);
  });

  it("reports hidden matches instead of guessing at others", () => {
    const response = search("manthan logistics", { state: "Gujarat" });
    expect(response.results).toEqual([]);
    expect(response.totalBeforeFilters).toBe(7);
  });

  it("treats blank filters as no filter", () => {
    expect(ids("", { state: "", status: null })).toHaveLength(600);
  });
});

describe("editDistance", () => {
  it("counts a swap as one edit", () => {
    expect(editDistance("manthan", "amnthan")).toBe(1);
    expect(editDistance("zefyrus", "zephyrus")).toBe(2);
    expect(editDistance("", "abc")).toBe(3);
  });

  it("keeps CINs far enough apart for a two-edit tolerance", () => {
    let closest = Infinity;
    companies.forEach((a, i) =>
      companies.slice(i + 1).forEach((b) => {
        closest = Math.min(
          closest,
          editDistance(a.registrationNumber, b.registrationNumber),
        );
      }),
    );
    expect(closest).toBeGreaterThan(4);
  });
});
