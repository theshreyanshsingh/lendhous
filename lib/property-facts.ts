// What the server looks up about a property for itself (docs/next-features-prompt.md, L): its place on the map, from the
// U.S. Census geocoder, and its flood zone, from FEMA's National Flood Hazard Layer. Both are free and need no key. They run
// after an application or a draw comes in, from the button on a loan, and nightly for any funded or open loan still
// missing them. A failed lookup records nothing, so it's simply tried again. Server only.
import type { Viewer } from "@/lib/book-access";
import { sendAlerts } from "@/lib/book-alerts";
import type { Book } from "@/lib/book";
import { readBook, runAction } from "@/lib/book-store";
import { floodAt } from "@/lib/fema";
import type { FloodAnswer } from "@/lib/flood-zones";
import { geocode } from "@/lib/geocode";
import { PRE_FUNDING } from "@/lib/loan-exits";
import { lookUpProperty, propertyRecordsOn } from "@/lib/property-lookup";
import { SERVICED } from "@/lib/servicing";

/** Who the server acts as. No roles: placing and mapping are server-only steps. */
export const PROPERTY_FACTS: Viewer = { id: "system", name: "LendHous property facts", roleCodes: [] };

export type MapResult = { placed: boolean; flood: FloodAnswer | null; after?: Book; error?: string };

/**
 * Puts a loan's property on the map and looks up its flood zone: whichever it's missing, or the flood zone again when asked.
 * The flood zone needs the place, so a property the geocoder can't find stops there.
 */
export async function mapProperty(dealId: string, options: { again?: boolean; actor?: Viewer; fetcher?: typeof fetch } = {}): Promise<MapResult> {
  const actor = options.actor ?? PROPERTY_FACTS;
  const fetcher = options.fetcher ?? fetch;
  let { book } = await readBook();
  let deal = book.deals.find((item) => item.id === dealId);
  if (!deal) return { placed: false, flood: null, error: "That loan no longer exists." };
  let placed = false;
  if (!deal.geo) {
    const place = await geocode(deal, fetcher);
    if (!place) return { placed: false, flood: null, error: "The Census Bureau's geocoder couldn't place this address. Check the street, city and ZIP." };
    const result = await runAction(actor, { t: "placeProperty", dealId, ...place }, { trusted: true });
    if ("error" in result) return { placed: false, flood: null, error: result.error };
    book = result.after; deal = book.deals.find((item) => item.id === dealId)!; placed = true;
  }
  // A portfolio loan's other properties each get their own place and flood zone.
  for (const property of (deal.properties ?? []).slice(1).filter((item) => !item.released && (options.again || !item.geo || !item.floodMap))) {
    const point = property.geo ?? (await geocode(property, fetcher));
    if (!point) continue;
    if (!property.geo) { const result = await runAction(actor, { t: "placeProperty", dealId, propertyId: property.id, lat: point.lat, lng: point.lng }, { trusted: true }); if (!("error" in result)) book = result.after; }
    const answer = await floodAt(point, fetcher);
    if ("error" in answer) continue;
    const result = await runAction(actor, { t: "recordFloodMap", dealId, propertyId: property.id, map: answer.mapped ? { mapped: true, zone: answer.zone, sfha: answer.sfha, ...(answer.subtype ? { subtype: answer.subtype } : {}), at: new Date().toISOString() } : { mapped: false, zone: "", sfha: false, at: new Date().toISOString() } }, { trusted: true });
    if (!("error" in result)) { await sendAlerts(result.before, result.after, result.action); book = result.after; }
  }
  deal = book.deals.find((item) => item.id === dealId)!;
  if (deal.floodMap && !options.again) return { placed, flood: null, after: book };
  const flood = await floodAt(deal.geo!, fetcher);
  if ("error" in flood) return { placed, flood, after: book, error: flood.error };
  const map = flood.mapped ? { mapped: true, zone: flood.zone, sfha: flood.sfha, ...(flood.subtype ? { subtype: flood.subtype } : {}), at: new Date().toISOString() } : { mapped: false, zone: "", sfha: false, at: new Date().toISOString() };
  const result = await runAction(actor, { t: "recordFloodMap", dealId, map }, { trusted: true });
  if ("error" in result) return { placed, flood, after: book, error: result.error };
  await sendAlerts(result.before, result.after, result.action);
  return { placed, flood, after: result.after };
}

/**
 * Looks up a loan's property in the public records (lib/property-lookup.ts) and keeps them on the loan: after an application
 * comes in, and from the button on the loan. Not nightly, since each lookup is billed. A loan that has records keeps them
 * unless asked again. Off without RENTCAST_API_KEY.
 */
export async function recordProperty(dealId: string, options: { again?: boolean; actor?: Viewer; fetcher?: typeof fetch; now?: Date } = {}): Promise<{ after?: Book; error?: string; missing?: boolean }> {
  if (!propertyRecordsOn()) return { error: "Property records aren't set up on this server." };
  const { book } = await readBook();
  const deal = book.deals.find((item) => item.id === dealId);
  if (!deal) return { error: "That loan no longer exists." };
  if (deal.records && !options.again) return { after: book };
  const now = options.now ?? new Date();
  const found = await lookUpProperty({ street: deal.address, city: deal.city, state: deal.app.state || "FL", zip: deal.zip }, { fetcher: options.fetcher, now });
  if ("error" in found) return { error: found.error };
  if ("missing" in found) return { missing: true, error: "The public records don't have this address. Check the street, city and ZIP." };
  const result = await runAction(options.actor ?? PROPERTY_FACTS, { t: "recordPropertyRecords", dealId, records: { ...found.facts, source: "RentCast", at: now.toISOString() } }, { trusted: true });
  return "error" in result ? { error: result.error } : { after: result.after };
}

/** The nightly pass: open and funded loans not yet on the map or without a flood zone, a few a night so neither service is hammered. */
export async function mapMissing(limit = 25, fetcher: typeof fetch = fetch) {
  const { book } = await readBook();
  const open = book.deals.filter((deal) => (PRE_FUNDING.includes(deal.status) || SERVICED.includes(deal.status)) && (!deal.geo || !deal.floodMap || (deal.properties ?? []).some((property) => !property.released && (!property.geo || !property.floodMap)))).slice(0, limit);
  let placed = 0; let mapped = 0; let failed = 0;
  for (const deal of open) {
    const result = await mapProperty(deal.id, { fetcher });
    if (result.placed) placed++;
    if (result.flood && !("error" in result.flood)) mapped++;
    if (result.error) failed++;
  }
  return `placed ${placed} properties and looked up ${mapped} flood zones${failed ? `; ${failed} couldn't be looked up` : ""}`;
}
