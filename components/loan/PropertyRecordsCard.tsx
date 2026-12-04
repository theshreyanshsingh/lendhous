"use client";
import { useState } from "react";
import { lookUpRecords } from "@/actions/property-facts";
import { Section, shortDate, usd } from "@/components/ui";
import { shortDay } from "@/lib/format";
import type { Deal } from "@/lib/mockData";
import { factsLine, type PropertyRecords } from "@/lib/property-records";
import { recordsChecks } from "@/lib/records-checks";
import { useStore } from "@/lib/store";

const KIND = { sfr: "Single Family", "2_4": "Multi-Family", condo: "Condo", townhome: "Townhouse" } as const;

/** A demo seat never reaches the records service: a sample answer from the loan's own numbers, marked as one. */
export const sampleRecords = (deal: Deal): PropertyRecords => ({
  address: `${deal.address}, ${deal.city}, FL ${deal.zip}`, county: deal.app.county, kind: KIND[deal.app.propertyType], ...(deal.app.propertyType === "2_4" ? { units: 2 } : {}),
  beds: 3, baths: 2, sqft: 1650, lotSqft: 7405, yearBuilt: 1978,
  lastSale: { price: Math.round((deal.app.purchasePrice * 0.7) / 1000) * 1000, on: "2019-06-14" },
  taxes: { year: 2025, total: Math.round(deal.app.purchasePrice * 0.018) }, assessed: { year: 2025, value: Math.round((deal.app.purchasePrice * 0.8) / 1000) * 1000 },
  owners: [deal.app.purpose === "purchase" ? "Jordan Seller (FAKE)" : deal.entityName], ownerType: deal.app.purpose === "purchase" ? "Individual" : "Organization", ownerOccupied: false,
  source: "sample", at: new Date().toISOString(),
});

/**
 * The property's public records for the team: what it is, its last sale, taxes and HOA, who owns it, and where that
 * disagrees with the application (lib/records-checks.ts). Looked up when the application came in; again from here.
 */
export function PropertyRecordsCard({ deal }: { deal: Deal }) {
  const { applyReply, dispatch, local, propertyRecords } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const records = deal.records;
  if (!records && !local && !propertyRecords) return null;
  const checks = recordsChecks(deal);
  const look = async () => {
    setBusy(true); setError("");
    if (local) await dispatch({ t: "recordPropertyRecords", dealId: deal.id, records: sampleRecords(deal) });
    else { const reply = await lookUpRecords(deal.id); applyReply(reply); if (reply.error) setError(reply.error); }
    setBusy(false);
  };
  const rows = records ? [
    ["Last sale", records.lastSale ? `${usd(records.lastSale.price)} on ${shortDay(records.lastSale.on)}` : "None recorded"],
    ...(records.taxes ? [[`Taxes (${records.taxes.year})`, usd(records.taxes.total)]] : []),
    ...(records.assessed ? [[`Assessed (${records.assessed.year})`, usd(records.assessed.value)]] : []),
    ...(records.hoaMonthly ? [["HOA", `${usd(records.hoaMonthly)} a month`]] : []),
    ["Owner of record", records.owners?.length ? `${records.owners.join(", ")}${records.ownerOccupied ? " (lives there)" : ""}` : "Not listed"],
  ] : [];
  return (
    <Section title="Public records" right={(local || propertyRecords) && <button type="button" className="btn-ghost h-9! px-3! text-xs!" data-testid="look-up-records" disabled={busy} onClick={() => void look()}>{busy ? "Looking up…" : records ? "Look up again" : "Look up the records"}</button>}>
      <div className="space-y-2 text-sm" data-testid="property-records-card">
        {records ? <>
          <p data-testid="records-line">{factsLine(records) || records.address}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">{rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}</dl>
          {checks.length > 0 && <ul className="space-y-1" data-testid="records-checks">{checks.map((check) => <li key={check} className="rounded-md bg-warn/12 px-2 py-1 text-warn">{check}</li>)}</ul>}
          <p className="text-[11px] text-faint">{records.source === "sample" ? "Demo: a sample answer, not the public records." : `From the county's public records via RentCast, looked up ${shortDate(records.at)}. Records can be months behind.`}</p>
        </> : <p className="text-muted-foreground">Not looked up yet. It&apos;s done on its own when an application comes in.</p>}
        {error && <p className="text-bad" role="alert">{error}</p>}
      </div>
    </Section>
  );
}
