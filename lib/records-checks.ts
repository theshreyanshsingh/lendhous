// What the public records say against the application (lib/property-records.ts): a different property type, a building
// LendHous doesn't lend on, a refinance the borrower doesn't own or lives in, a purchase the borrower already owns, and
// taxes lower than the county's bill. Each is a question for the team, not a decision: records can be out of date. Pure.
import { PRE_FUNDING } from "./loan-exits";
import type { Deal } from "./mockData";
import { applicationType, ownerMatches, recordsWarning } from "./property-records";

const TYPE_WORDS = { sfr: "single-family", "2_4": "2–4 units", condo: "a condo", townhome: "a townhome" } as const;
const usd = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function recordsChecks(deal: Pick<Deal, "records" | "app" | "borrowerName" | "entityName" | "status">): string[] {
  const records = deal.records;
  if (!records) return [];
  const checks: string[] = [];
  const warning = recordsWarning(records);
  if (warning) checks.push(warning);
  const type = applicationType(records);
  if (type && type !== deal.app.propertyType) checks.push(`The application says ${TYPE_WORDS[deal.app.propertyType]}; the records say ${TYPE_WORDS[type]}.`);
  const owns = ownerMatches(records.owners, [deal.borrowerName, deal.entityName]);
  const owners = records.owners?.join(", ");
  if (deal.app.purpose !== "purchase" && owns === false) checks.push(`On a refinance the borrower should own the property, but the records show ${owners}. Check how title is held.`);
  if (deal.app.purpose === "purchase" && owns === true && PRE_FUNDING.includes(deal.status)) checks.push(`The records show ${owners} already owns it. On a purchase, check who the seller is.`);
  if (deal.app.purpose !== "purchase" && records.ownerOccupied) checks.push("The records say the owner lives there (a homestead). LendHous lends on investment property only.");
  if (deal.app.product === "dscr" && records.taxes && (deal.app.taxesAnnual ?? 0) < records.taxes.total * 0.9) checks.push(`The application counts ${usd(deal.app.taxesAnnual ?? 0)} a year in taxes; the ${records.taxes.year} bill was ${usd(records.taxes.total)}.`);
  return checks;
}
