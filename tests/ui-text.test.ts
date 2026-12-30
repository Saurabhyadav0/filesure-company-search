import { describe, expect, it } from "vitest";
import { formatDate, formatRupees } from "../lib/format";
import { explainFilteredOut, explainNoResults } from "../lib/no-results";

describe("formatting", () => {
  it("formats dates and rupees the Indian way", () => {
    expect(formatDate("1997-10-23")).toBe("23 Oct 1997");
    expect(formatDate("1985-01-05")).toBe("5 Jan 1985");
    expect(formatRupees(42900000)).toBe("₹4,29,00,000");
    expect(formatRupees(200000)).toBe("₹2,00,000");
  });
});

describe("explainNoResults", () => {
  it.each([
    ["!!!", /Enter a name or number/],
    ["L99999GA2001PLC999999", /No company has this registration number/],
    ["AAB-1234", /No company has this registration number/],
    ["U99999GA2001PLC99", /not a valid CIN/],
    ["999999999999999999999", /not a valid CIN/],
    ["tata motors", /No matching companies/],
    ["3i infotech", /No matching companies/],
  ])("%s", (query, title) => {
    expect(explainNoResults(query).title).toMatch(title);
  });

  it("counts characters for an incomplete CIN", () => {
    expect(explainNoResults("U99999GA2001PLC99").detail).toMatch(/this has 17/);
  });
});

describe("explainFilteredOut", () => {
  const message = (bestMatch: "name-exact" | "fuzzy" | "registration-similar") =>
    explainFilteredOut({ query: "abc", hidden: 1, bestMatch, filters: "Kerala" });

  it("only claims a match when there is one", () => {
    expect(message("name-exact").detail).toMatch(/1 company matches “abc”/);
    expect(message("fuzzy").detail).toMatch(/No name matches “abc” exactly/);
    expect(message("registration-similar").detail).toMatch(/No company has/);
  });
});
