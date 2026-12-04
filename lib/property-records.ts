// A property's public records from its address: what it is (type, units, beds, baths, square feet, lot, year built), its
// last recorded sale, its taxes and assessed value, its HOA fee, and who owns it. From RentCast's property records API,
// looked up and kept by the server (lib/property-lookup.ts). This part is pure and safe in a browser: the forms use it to
// fill in what the records say, and the loan page to compare the records with the application.

/** The address as the forms keep it. */
export type RecordsAddress = { street: string; city: string; state: string; zip: string };

export type PropertyFacts = {
  /** The address as the records have it. */
  address: string;
  county?: string;
  /** What the records call it: "Single Family", "Condo", "Townhouse", "Multi-Family", "Apartment", "Manufactured", "Land". */
  kind: string;
  units?: number; beds?: number; baths?: number; sqft?: number; lotSqft?: number; yearBuilt?: number;
  lastSale?: { price: number; on: string };
  taxes?: { year: number; total: number };
  assessed?: { year: number; value: number };
  hoaMonthly?: number;
  /** Staff only: the owners of record. On a refinance the borrower should be one of them. */
  owners?: string[]; ownerType?: string; ownerOccupied?: boolean;
};
/** The records as kept on a loan: when they were looked up, and where from. */
export type PropertyRecords = PropertyFacts & { source: "RentCast" | "sample"; at: string };

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** The latest year's entry in RentCast's by-year lists (taxAssessments, propertyTaxes). */
function latest<T extends { year?: unknown }>(byYear: unknown): T | undefined {
  if (!byYear || typeof byYear !== "object") return undefined;
  return Object.values(byYear as Record<string, T>).filter((entry) => entry && typeof entry === "object" && num(entry.year)).sort((a, b) => Number(b.year) - Number(a.year))[0];
}

/** One RentCast property record as LendHous keeps it, or null if it isn't one. */
export function readRecord(record: unknown): PropertyFacts | null {
  if (!record || typeof record !== "object") return null;
  const r = record as Record<string, unknown>;
  const address = text(r.formattedAddress) ?? [text(r.addressLine1), text(r.city), text(r.state), text(r.zipCode)].filter(Boolean).join(", ");
  if (!address) return null;
  const features = (r.features && typeof r.features === "object" ? r.features : {}) as Record<string, unknown>;
  const owner = (r.owner && typeof r.owner === "object" ? r.owner : {}) as Record<string, unknown>;
  const sold = text(r.lastSaleDate)?.slice(0, 10);
  const salePrice = num(r.lastSalePrice);
  const taxes = latest<{ year: number; total?: number }>(r.propertyTaxes);
  const assessed = latest<{ year: number; value?: number }>(r.taxAssessments);
  const owners = Array.isArray(owner.names) ? owner.names.map(text).filter((name): name is string => Boolean(name)) : [];
  const hoa = r.hoa && typeof r.hoa === "object" ? num((r.hoa as Record<string, unknown>).fee) : undefined;
  return {
    address,
    ...(text(r.county) ? { county: text(r.county)!.replace(/\s+County$/i, "") } : {}),
    kind: text(r.propertyType) ?? "",
    ...(num(features.unitCount) ? { units: num(features.unitCount) } : {}),
    ...(num(r.bedrooms) ? { beds: num(r.bedrooms) } : {}),
    ...(num(r.bathrooms) ? { baths: num(r.bathrooms) } : {}),
    ...(num(r.squareFootage) ? { sqft: Math.round(num(r.squareFootage)!) } : {}),
    ...(num(r.lotSize) ? { lotSqft: Math.round(num(r.lotSize)!) } : {}),
    ...(num(r.yearBuilt) ? { yearBuilt: num(r.yearBuilt) } : {}),
    ...(sold && salePrice && /^\d{4}-\d{2}-\d{2}$/.test(sold) ? { lastSale: { price: Math.round(salePrice), on: sold } } : {}),
    ...(taxes && num(taxes.total) ? { taxes: { year: Number(taxes.year), total: Math.round(num(taxes.total)!) } } : {}),
    ...(assessed && num(assessed.value) ? { assessed: { year: Number(assessed.year), value: Math.round(num(assessed.value)!) } } : {}),
    ...(hoa ? { hoaMonthly: Math.round(hoa) } : {}),
    ...(owners.length ? { owners } : {}),
    ...(text(owner.type) ? { ownerType: text(owner.type) } : {}),
    ...(typeof r.ownerOccupied === "boolean" ? { ownerOccupied: r.ownerOccupied } : {}),
  };
}

/** The address as RentCast takes it: "Street, City, State, Zip". */
export const recordsQuery = (address: RecordsAddress) => [address.street, address.city, address.state, address.zip.slice(0, 5)].map((part) => part.trim()).join(", ");

/** Enough of an address to look up: a street with a number, a city, a two-letter state and a five-digit ZIP. */
export const lookupReady = (address: RecordsAddress) => /\d/.test(address.street) && address.street.trim().length >= 4 && address.city.trim().length >= 2 && /^[A-Za-z]{2}$/.test(address.state.trim()) && /^\d{5}/.test(address.zip.trim());

/** The same address however it was typed: what the server keeps a lookup under. */
export const recordsKey = (address: RecordsAddress) => recordsQuery(address).toLowerCase().replace(/[.#,]/g, " ").replace(/\s+/g, " ").trim();

/** What a member of the public sees: everything but the owners. */
export const publicFacts = ({ owners: _owners, ownerType: _ownerType, ownerOccupied: _occupied, ...facts }: PropertyFacts): PropertyFacts => facts;

/** The quote form's property type (lib/quote.ts PROPERTY_TYPES) the records point to, if any. */
export function quoteType(facts: Pick<PropertyFacts, "kind" | "units">): "sfr" | "2_4" | "condo" | "townhome" | "5plus" | "land" | undefined {
  switch (facts.kind) {
    case "Single Family": return "sfr";
    case "Condo": return "condo";
    case "Townhouse": return "townhome";
    case "Multi-Family": return facts.units && facts.units > 4 ? "5plus" : "2_4";
    case "Apartment": return "5plus";
    case "Land": return "land";
    default: return undefined;
  }
}

/** The application's property type (the four LendHous lends on) the records point to, if any. */
export function applicationType(facts: Pick<PropertyFacts, "kind" | "units">): "sfr" | "2_4" | "condo" | "townhome" | undefined {
  const type = quoteType(facts);
  return type === "5plus" || type === "land" ? undefined : type;
}

const KIND_WORDS: Record<string, string> = { "Single Family": "Single-family", Condo: "Condo", Townhouse: "Townhome", "Multi-Family": "Multifamily", Apartment: "Apartment building", Manufactured: "Manufactured home", Land: "Land" };
export const acres = (lotSqft: number) => lotSqft / 43_560;
const lotWords = (lotSqft: number) => (acres(lotSqft) >= 0.1 ? `${acres(lotSqft).toFixed(acres(lotSqft) >= 10 ? 0 : 2)} acre lot` : `${lotSqft.toLocaleString("en-US")} sq ft lot`);

/** What the property is, in a line: "Single-family · 3 bd · 2 ba · 1,878 sq ft · built 1973 · 0.20 acre lot". */
export function factsLine(facts: PropertyFacts) {
  return [
    facts.kind ? `${KIND_WORDS[facts.kind] ?? facts.kind}${facts.units && facts.units > 1 ? `, ${facts.units} units` : ""}` : "",
    facts.beds ? `${facts.beds} bd` : "",
    facts.baths ? `${facts.baths} ba` : "",
    facts.sqft ? `${facts.sqft.toLocaleString("en-US")} sq ft` : "",
    facts.yearBuilt ? `built ${facts.yearBuilt}` : "",
    facts.lotSqft ? lotWords(facts.lotSqft) : "",
  ].filter(Boolean).join(" · ");
}

/** Something about the property LendHous doesn't lend on, or should look at, from the records alone. */
export function recordsWarning(facts: Pick<PropertyFacts, "kind" | "units">) {
  if (facts.kind === "Apartment" || (facts.kind === "Multi-Family" && facts.units && facts.units > 4)) return `The records show ${facts.units ? `${facts.units} units` : "an apartment building"}. LendHous lends on one to four units.`;
  if (facts.kind === "Manufactured") return "The records show a manufactured home.";
  if (facts.kind === "Land") return "The records show land with no building.";
  return null;
}

/** The words in a name that tell people apart: no LLC, Inc, Trust, initials or punctuation. */
const nameWords = (name: string) => name.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["llc", "inc", "ltd", "corp", "trust", "the", "and", "company", "holdings", "properties", "property", "group", "real", "estate", "investments", "investment", "capital", "ventures", "rentals", "homes", "partners", "fake"].includes(word));

/**
 * Whether the owners of record include the borrower or their entity: on a refinance they should. True when any owner
 * shares a distinguishing word with the borrower's or the entity's name; null when the records name no owner.
 */
export function ownerMatches(owners: string[] | undefined, names: string[]) {
  if (!owners?.length) return null;
  const wanted = new Set(names.flatMap(nameWords));
  return owners.some((owner) => nameWords(owner).some((word) => wanted.has(word)));
}

/**
 * The form fields to fill from the records: each one still blank, or still holding what the records filled in last time
 * (so picking a different address replaces it), never one the person typed. Returns the changes and the fields filled.
 */
export function fillFrom<K extends string>(current: Record<K, string>, proposed: Partial<Record<K, string>>, filledBefore: Partial<Record<K, string>> = {}) {
  const changes: Partial<Record<K, string>> = {};
  for (const key of Object.keys(proposed) as K[]) {
    const value = proposed[key];
    if (!value) continue;
    const now = current[key] ?? "";
    if (now === "" || now === filledBefore[key]) changes[key] = value;
  }
  return { changes, filled: Object.keys(changes) as K[] };
}
