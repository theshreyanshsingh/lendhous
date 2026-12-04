"use client";
import { Building2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { factsLine, lookupReady, recordsKey, recordsWarning, type PropertyFacts, type RecordsAddress } from "@/lib/property-records";

export type LookupState = { status: "idle" } | { status: "looking" } | { status: "missing" } | { status: "found"; facts: PropertyFacts } | { status: "error"; error: string };

// Off for the rest of the visit once the server says there's no key, so finishing an address doesn't keep asking.
let recordsOff = false;

/**
 * Looks up a property's public records once its address is complete (picked from Google's suggestions, or typed in full),
 * once per address. onFound gets the records, for the form to fill in what's still blank.
 */
export function usePropertyLookup(onFound: (facts: PropertyFacts) => void) {
  const [state, setState] = useState<LookupState>({ status: "idle" });
  const asked = useRef("");
  const found = useRef(onFound);
  found.current = onFound;
  const look = useCallback(async (address: RecordsAddress) => {
    if (recordsOff || !lookupReady(address)) return;
    const key = recordsKey(address);
    if (key === asked.current) return;
    asked.current = key;
    setState({ status: "looking" });
    try {
      const reply = await fetch(`/api/property-records?${new URLSearchParams({ street: address.street, city: address.city, state: address.state, zip: address.zip })}`);
      const body = (await reply.json()) as { enabled?: boolean; found?: boolean; facts?: PropertyFacts; error?: string };
      if (asked.current !== key) return;
      if (body.enabled === false) { recordsOff = true; setState({ status: "idle" }); return; }
      if (body.found && body.facts) { setState({ status: "found", facts: body.facts }); found.current(body.facts); return; }
      if (body.found === false) { setState({ status: "missing" }); return; }
      // Tried again if the address is finished again.
      asked.current = "";
      setState({ status: "error", error: body.error || "The property's records couldn't be looked up just now." });
    } catch {
      asked.current = "";
      setState({ status: "error", error: "The property's records couldn't be looked up just now." });
    }
  }, []);
  return { state, look };
}

const usd = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const day = (on: string) => new Date(`${on}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * What the records say, under the address: the property in a line, which fields were filled in from them, and anything
 * LendHous doesn't lend on. With details, the sale, taxes, HOA and (for the team) the owners of record too.
 */
export function PropertyFound({ state, filled = [], details = false, variant = "panel", testid = "property-records" }: { state: LookupState; filled?: string[]; details?: boolean; variant?: "panel" | "site"; testid?: string }) {
  if (state.status === "idle") return null;
  const site = variant === "site";
  const box = site ? "panel quote-small" : "rounded-[2px] border border-border bg-muted/40 p-3 text-sm";
  if (state.status === "looking") return <p className={box} role="status" data-testid={testid} data-state="looking">Looking up the property&apos;s public records…</p>;
  if (state.status === "missing") return <p className={box} role="status" data-testid={testid} data-state="missing">This address isn&apos;t in the public records we check. Fill in the property&apos;s details yourself.</p>;
  if (state.status === "error") return <p className={box} role="status" data-testid={testid} data-state="error">{state.error} Fill in the property&apos;s details yourself.</p>;
  const { facts } = state;
  const warning = recordsWarning(facts);
  const rows = details ? [
    facts.lastSale ? ["Last sale", `${usd(facts.lastSale.price)} on ${day(facts.lastSale.on)}`] : null,
    facts.taxes ? [`Taxes (${facts.taxes.year})`, usd(facts.taxes.total)] : null,
    facts.assessed ? [`Assessed (${facts.assessed.year})`, usd(facts.assessed.value)] : null,
    facts.hoaMonthly ? ["HOA", `${usd(facts.hoaMonthly)} a month`] : null,
    facts.owners?.length ? ["Owner of record", `${facts.owners.join(", ")}${facts.ownerOccupied ? " (lives there)" : ""}`] : null,
  ].filter((row): row is [string, string] => Boolean(row)) : [];
  return (
    <div className={box} role="status" data-testid={testid} data-state="found">
      <p className="flex items-start gap-2"><Building2 size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="min-w-0"><b className="font-medium">Public records:</b> <span data-testid={`${testid}-line`}>{factsLine(facts) || facts.address}</span></span></p>
      {warning && <p className={site ? "" : "mt-1 text-warn"} data-testid={`${testid}-warning`}>{warning}</p>}
      {rows.length > 0 && <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr]" data-testid={`${testid}-details`}>{rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}</dl>}
      {filled.length > 0 && <p className={site ? "" : "mt-1 text-xs text-muted-foreground"} data-testid={`${testid}-filled`}>Filled in from the records: {filled.join(", ")}. Change anything that&apos;s wrong.</p>}
    </div>
  );
}
