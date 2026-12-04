import { afterEach, describe, expect, it } from "vitest";
import { demoBook } from "@/lib/book";
import type { Deal } from "@/lib/mockData";
import { fetchRecord, lookupsPerDay } from "@/lib/property-lookup";
import { applicationType, factsLine, fillFrom, lookupReady, ownerMatches, publicFacts, quoteType, readRecord, recordsKey, recordsQuery, recordsWarning, type PropertyRecords } from "@/lib/property-records";
import { recordsChecks } from "@/lib/records-checks";

// RentCast's own example record, trimmed (developers.rentcast.io/reference/property-records).
const RECORD = {
  id: "5500-Grand-Lake-Dr,-San-Antonio,-TX-78244", formattedAddress: "5500 Grand Lake Dr, San Antonio, TX 78244", addressLine1: "5500 Grand Lake Dr", city: "San Antonio", state: "TX", zipCode: "78244", county: "Bexar",
  latitude: 29.475962, longitude: -98.351442, propertyType: "Single Family", bedrooms: 3, bathrooms: 2, squareFootage: 1878, lotSize: 8850, yearBuilt: 1973,
  lastSaleDate: "2024-11-18T00:00:00.000Z", lastSalePrice: 270000, hoa: { fee: 175 },
  features: { cooling: true, floorCount: 1, garage: true, unitCount: 1 },
  taxAssessments: { 2023: { year: 2023, value: 225790, land: 59380, improvements: 166410 }, 2024: { year: 2024, value: 216513, land: 59380, improvements: 157133 } },
  propertyTaxes: { 2023: { year: 2023, total: 4201 }, 2024: { year: 2024, total: 4065 } },
  owner: { names: ["Rolando Villarreal"], type: "Individual", mailingAddress: { formattedAddress: "5500 Grand Lake Dr, San Antonio, TX 78244" } }, ownerOccupied: true,
};

describe("a property's public records", () => {
  it("are read into what the forms and the loan use, with the latest year's taxes", () => {
    expect(readRecord(RECORD)).toEqual({
      address: "5500 Grand Lake Dr, San Antonio, TX 78244", county: "Bexar", kind: "Single Family", units: 1, beds: 3, baths: 2, sqft: 1878, lotSqft: 8850, yearBuilt: 1973,
      lastSale: { price: 270000, on: "2024-11-18" }, taxes: { year: 2024, total: 4065 }, assessed: { year: 2024, value: 216513 }, hoaMonthly: 175,
      owners: ["Rolando Villarreal"], ownerType: "Individual", ownerOccupied: true,
    });
  });
  it("leave out what a record doesn't have, and aren't anything without an address", () => {
    expect(readRecord({ addressLine1: "1 Main St", city: "Miami", state: "FL", zipCode: "33101", county: "Miami-Dade County", propertyType: "Condo", bedrooms: 0, lastSalePrice: 100 })).toEqual({ address: "1 Main St, Miami, FL, 33101", county: "Miami-Dade", kind: "Condo" });
    expect(readRecord({ propertyType: "Condo" })).toBeNull();
    expect(readRecord(null)).toBeNull();
    expect(readRecord("x")).toBeNull();
  });
  it("go to the public without the owners", () => {
    const facts = readRecord(RECORD)!;
    expect(publicFacts(facts)).not.toHaveProperty("owners");
    expect(publicFacts(facts)).not.toHaveProperty("ownerOccupied");
    expect(publicFacts(facts).lastSale).toEqual(facts.lastSale);
  });
  it("say what the property is in a line", () => {
    expect(factsLine(readRecord(RECORD)!)).toBe("Single-family · 3 bd · 2 ba · 1,878 sq ft · built 1973 · 0.20 acre lot");
    expect(factsLine({ address: "x", kind: "Multi-Family", units: 4, lotSqft: 3000 })).toBe("Multifamily, 4 units · 3,000 sq ft lot");
  });
  it("point to the forms' property types, and warn about what LendHous doesn't lend on", () => {
    expect(quoteType({ kind: "Single Family" })).toBe("sfr");
    expect(quoteType({ kind: "Townhouse" })).toBe("townhome");
    expect(quoteType({ kind: "Multi-Family", units: 3 })).toBe("2_4");
    expect(quoteType({ kind: "Multi-Family", units: 6 })).toBe("5plus");
    expect(quoteType({ kind: "Apartment" })).toBe("5plus");
    expect(quoteType({ kind: "Land" })).toBe("land");
    expect(quoteType({ kind: "Manufactured" })).toBeUndefined();
    expect(applicationType({ kind: "Multi-Family", units: 6 })).toBeUndefined();
    expect(applicationType({ kind: "Condo" })).toBe("condo");
    expect(recordsWarning({ kind: "Multi-Family", units: 6 })).toBe("The records show 6 units. LendHous lends on one to four units.");
    expect(recordsWarning({ kind: "Manufactured" })).toMatch(/manufactured/);
    expect(recordsWarning({ kind: "Single Family" })).toBeNull();
  });
  it("are asked for and kept under the address however it was typed", () => {
    const address = { street: "123 Main St.", city: "Hollywood", state: "FL", zip: "33020-1234" };
    expect(recordsQuery(address)).toBe("123 Main St., Hollywood, FL, 33020");
    expect(recordsKey(address)).toBe(recordsKey({ street: "123  main st", city: "HOLLYWOOD", state: "fl", zip: "33020" }));
    expect(lookupReady(address)).toBe(true);
    expect(lookupReady({ ...address, zip: "330" })).toBe(false);
    expect(lookupReady({ ...address, street: "Main St" })).toBe(false);
    expect(lookupReady({ ...address, state: "Florida" })).toBe(false);
  });
  it("tell whether the borrower or their company is an owner of record", () => {
    expect(ownerMatches(["SAMPLE FLIPS LLC"], ["Alex Sample", "Sample Flips LLC"])).toBe(true);
    expect(ownerMatches(["Rolando Villarreal"], ["Alex Sample", "Sample Flips LLC"])).toBe(false);
    // Words every company has don't count as a match.
    expect(ownerMatches(["Coastal Real Estate Holdings LLC"], ["Bay Real Estate Investments LLC"])).toBe(false);
    expect(ownerMatches(undefined, ["Alex Sample"])).toBeNull();
  });
});

describe("filling a form from the records", () => {
  it("fills blanks, keeps what a person typed, and replaces what it filled for an address picked before", () => {
    expect(fillFrom({ beds: "", baths: "3", sqft: "" }, { beds: "4", baths: "2", sqft: "1,900" })).toEqual({ changes: { beds: "4", sqft: "1,900" }, filled: ["beds", "sqft"] });
    expect(fillFrom({ beds: "4", baths: "3", sqft: "1,900" }, { beds: "2", baths: "1", sqft: "800" }, { beds: "4", sqft: "1,900" })).toEqual({ changes: { beds: "2", sqft: "800" }, filled: ["beds", "sqft"] });
    expect(fillFrom({ beds: "", baths: "" }, { beds: undefined, baths: "" })).toEqual({ changes: {}, filled: [] });
  });
});

describe("the records against the application", () => {
  const base = demoBook().deals.find((deal) => deal.id === "d1")!;
  const records = (change: Partial<PropertyRecords> = {}): PropertyRecords => ({ address: "x", kind: "Single Family", owners: ["Jordan Seller"], ownerOccupied: false, source: "RentCast", at: "2026-12-01T00:00:00Z", ...change });
  const deal = (change: Partial<Deal> = {}, app: Partial<Deal["app"]> = {}): Deal => ({ ...base, status: "underwriting", borrowerName: "Alex Sample", entityName: "Sample Flips LLC", ...change, app: { ...base.app, product: "fix_flip", purpose: "purchase", propertyType: "sfr", ...app } });

  it("find nothing when they agree, or when there are none", () => {
    expect(recordsChecks(deal({ records: records() }))).toEqual([]);
    expect(recordsChecks(deal())).toEqual([]);
  });
  it("flag a different property type and a building LendHous doesn't lend on", () => {
    expect(recordsChecks(deal({ records: records({ kind: "Condo" }) }))).toEqual(["The application says single-family; the records say a condo."]);
    expect(recordsChecks(deal({ records: records({ kind: "Multi-Family", units: 8 }) }))[0]).toMatch(/8 units/);
  });
  it("on a refinance, flag a borrower who isn't an owner of record, or an owner who lives there", () => {
    expect(recordsChecks(deal({ records: records() }, { purpose: "refi_rt" }))).toEqual(["On a refinance the borrower should own the property, but the records show Jordan Seller. Check how title is held."]);
    expect(recordsChecks(deal({ records: records({ owners: ["Sample Flips LLC"], ownerOccupied: true }) }, { purpose: "refi_co" }))).toEqual(["The records say the owner lives there (a homestead). LendHous lends on investment property only."]);
  });
  it("on a purchase not yet funded, flag a borrower who already owns it", () => {
    expect(recordsChecks(deal({ records: records({ owners: ["Sample Flips LLC"] }) }))[0]).toMatch(/already owns it/);
    expect(recordsChecks(deal({ status: "servicing_current", records: records({ owners: ["Sample Flips LLC"] }) }))).toEqual([]);
  });
  it("flag a rental's taxes well under the county's last bill", () => {
    expect(recordsChecks(deal({ records: records({ taxes: { year: 2025, total: 6000 } }) }, { product: "dscr", taxesAnnual: 4000 }))).toEqual(["The application counts $4,000 a year in taxes; the 2025 bill was $6,000."]);
    expect(recordsChecks(deal({ records: records({ taxes: { year: 2025, total: 6000 } }) }, { product: "dscr", taxesAnnual: 5800 }))).toEqual([]);
  });
});

describe("asking RentCast", () => {
  afterEach(() => { delete process.env.RENTCAST_API_KEY; delete process.env.PROPERTY_LOOKUPS_PER_DAY; });
  const address = { street: "5500 Grand Lake Dr", city: "San Antonio", state: "TX", zip: "78244" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("doesn't, without a key", async () => {
    let calls = 0;
    expect(await fetchRecord(address, async () => { calls++; return reply([RECORD]); })).toEqual({ error: "Property records aren't set up.", off: true });
    expect(calls).toBe(0);
  });
  it("sends the address with the server's key, and reads the first record", async () => {
    process.env.RENTCAST_API_KEY = "test-key";
    const asked: { url: string; key: string | null }[] = [];
    const found = await fetchRecord(address, async (url, init) => { asked.push({ url: String(url), key: new Headers(init?.headers).get("X-Api-Key") }); return reply([RECORD]); });
    expect(asked).toEqual([{ url: "https://api.rentcast.io/v1/properties?address=5500%20Grand%20Lake%20Dr%2C%20San%20Antonio%2C%20TX%2C%2078244&limit=1", key: "test-key" }]);
    expect(found).toMatchObject({ facts: { kind: "Single Family", beds: 3 } });
  });
  it("says missing when RentCast has no record, and an error when it fails", async () => {
    process.env.RENTCAST_API_KEY = "test-key";
    expect(await fetchRecord(address, async () => reply([]))).toEqual({ missing: true });
    expect(await fetchRecord(address, async () => reply({ status: 404 }, 404))).toEqual({ missing: true });
    expect(await fetchRecord(address, async () => reply({ error: "auth/api-key-invalid" }, 401))).toEqual({ error: "The property records service answered 401." });
    expect(await fetchRecord(address, async () => { throw new Error("offline"); })).toEqual({ error: "The property records service didn't answer." });
  });
  it("caps paid lookups at 40 a day unless set", () => {
    expect(lookupsPerDay()).toBe(40);
    process.env.PROPERTY_LOOKUPS_PER_DAY = "5";
    expect(lookupsPerDay()).toBe(5);
    process.env.PROPERTY_LOOKUPS_PER_DAY = "lots";
    expect(lookupsPerDay()).toBe(40);
  });
});
