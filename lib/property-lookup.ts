// The server's side of property records (lib/property-records.ts): asks RentCast with RENTCAST_API_KEY, which never
// reaches a browser, and keeps each answer under its address, so a property looked up on the quote form isn't paid for
// again on the application or the loan. Every paid lookup counts against a daily cap (PROPERTY_LOOKUPS_PER_DAY), since
// the quote form is public and RentCast bills each one. Without a key, lookups are off and people type the details.
// Server only.
import { prisma } from "@/lib/prisma";
import { readRecord, recordsKey, recordsQuery, type PropertyFacts, type RecordsAddress } from "@/lib/property-records";
import { consumeRateLimit } from "@/lib/rate-limit";

const API = "https://api.rentcast.io/v1/properties";
export const recordsApiKey = () => process.env.RENTCAST_API_KEY || "";
export const propertyRecordsOn = () => Boolean(recordsApiKey());

/** How long an answer is reused: a record a month, an address the records don't have a week. */
export const KEEP_DAYS = { found: 30, missing: 7 };
/** Paid lookups a day across the whole site, unless PROPERTY_LOOKUPS_PER_DAY says otherwise. */
export const lookupsPerDay = () => { const set = Number(process.env.PROPERTY_LOOKUPS_PER_DAY); return Number.isFinite(set) && set >= 0 ? Math.floor(set) : 40; };

export type LookupResult = { facts: PropertyFacts } | { missing: true } | { error: string; off?: boolean };

/** RentCast's record for the address: the first match, or missing when it has none. */
export async function fetchRecord(address: RecordsAddress, fetcher: typeof fetch = fetch): Promise<LookupResult> {
  const key = recordsApiKey();
  if (!key) return { error: "Property records aren't set up.", off: true };
  try {
    const reply = await fetcher(`${API}?address=${encodeURIComponent(recordsQuery(address))}&limit=1`, { headers: { "X-Api-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (reply.status === 404) return { missing: true };
    if (!reply.ok) return { error: `The property records service answered ${reply.status}.` };
    const body = await reply.json();
    const facts = readRecord(Array.isArray(body) ? body[0] : body);
    return facts ? { facts } : { missing: true };
  } catch {
    return { error: "The property records service didn't answer." };
  }
}

/**
 * The property's records: the kept answer while it's fresh, else RentCast's, kept for next time. A paid lookup past the
 * day's cap isn't made. A failed lookup isn't kept, so it's simply tried again.
 */
export async function lookUpProperty(address: RecordsAddress, options: { fetcher?: typeof fetch; now?: Date } = {}): Promise<LookupResult> {
  if (!propertyRecordsOn()) return { error: "Property records aren't set up.", off: true };
  const now = options.now ?? new Date();
  const key = recordsKey(address);
  const kept = await prisma.propertyLookup.findUnique({ where: { key } });
  if (kept && now.getTime() - kept.fetchedAt.getTime() < (kept.found ? KEEP_DAYS.found : KEEP_DAYS.missing) * 86_400_000) return kept.found && kept.facts ? { facts: kept.facts as PropertyFacts } : { missing: true };
  if (!(await consumeRateLimit("property-records:paid", lookupsPerDay(), 86_400_000, now.getTime()))) return { error: "Property lookups are used up for today. Type the details instead." };
  const result = await fetchRecord(address, options.fetcher);
  if ("error" in result) return result;
  const data = "facts" in result ? { found: true, facts: result.facts, fetchedAt: now } : { found: false, facts: undefined, fetchedAt: now };
  await prisma.propertyLookup.upsert({ where: { key }, create: { key, ...data }, update: data });
  return result;
}
