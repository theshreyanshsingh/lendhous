"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Reveal } from "@/components/motion";
import { Badge, Section, shortDate } from "@/components/ui";
import { serviceDay } from "@/lib/book";
import type { Beneficiary, IraType, Partner } from "@/lib/mockData";
import { holdingKindLock } from "@/lib/capital-moves";
import { holdingProblem, holdingSummary, HOLDING_RULES, IRA_TYPES, namesBeneficiaries, type HoldingInput } from "@/lib/partner-holding";
import { useStore } from "@/lib/store";

const small = "h-9! px-3! text-xs!";
const newId = () => `ben-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const blankPerson = (pct: number): Beneficiary => ({ id: newId(), kind: "person", name: "", relationship: "", pct });
const total = (group: Beneficiary[]) => Math.round(group.reduce((sum, item) => sum + (Number.isFinite(item.pct) ? item.pct : 0), 0) * 100) / 100;
const startFrom = (partner: Partner): HoldingInput => {
  const held = partner.holding;
  if (!held) return { kind: "own", primary: [], contingent: [] };
  return { kind: held.kind, ira: held.ira, primary: held.primary, contingent: held.contingent };
};

/** One group of beneficiaries: who, how each is related (or, for a trust, its trustee and date), and their shares. */
function Group({ label, hint, group, onChange, today, testid, related }: { label: string; hint: string; group: Beneficiary[]; onChange: (group: Beneficiary[]) => void; today: string; testid: string; related: string }) {
  const set = (id: string, change: Partial<Beneficiary>) => onChange(group.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const sum = total(group);
  return (
    <fieldset className="space-y-2" data-testid={testid}>
      <legend className="text-sm font-medium">{label}</legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {group.map((item, n) => (
        <div key={item.id} className="grid gap-2 rounded-[2px] border border-border p-2 @min-[30rem]:grid-cols-[8rem_1fr_6rem_auto]" data-testid={`${testid}-row`}>
          <label className="block min-w-0"><span className="label">Is a</span><select className="desk-input" data-testid="beneficiary-kind" value={item.kind} onChange={(event) => set(item.id, event.target.value === "trust" ? { kind: "trust", relationship: undefined, trustee: item.trustee ?? "", trustDate: item.trustDate ?? "" } : { kind: "person", trustee: undefined, trustDate: undefined, relationship: item.relationship ?? "" })}><option value="person">Person</option><option value="trust">Trust</option></select></label>
          <label className="block min-w-0"><span className="label">{item.kind === "trust" ? "The trust's name" : "Full name"}</span><input className="desk-input" data-testid="beneficiary-name" maxLength={120} placeholder={item.kind === "trust" ? "The Sample Family Trust" : ""} value={item.name} onChange={(event) => set(item.id, { name: event.target.value })} /></label>
          <label className="block min-w-0"><span className="label">Share (%)</span><input className="desk-input" type="number" inputMode="decimal" min={0.01} max={100} step={0.01} data-testid="beneficiary-pct" value={Number.isFinite(item.pct) ? item.pct : ""} onChange={(event) => set(item.id, { pct: event.target.value === "" ? Number.NaN : Number(event.target.value) })} /></label>
          <button type="button" className={`btn-ghost order-last justify-self-start self-end @min-[30rem]:order-none @min-[30rem]:justify-self-auto ${small}`} aria-label={`Remove ${item.name || `beneficiary ${n + 1}`}`} data-testid="beneficiary-remove" onClick={() => onChange(group.filter((other) => other.id !== item.id))}><X size={14} aria-hidden="true" /><span className="@min-[30rem]:hidden">Remove</span></button>
          {item.kind === "trust" ? (
            <>
              <label className="block min-w-0 @min-[30rem]:col-span-2"><span className="label">Trustee</span><input className="desk-input" data-testid="beneficiary-trustee" maxLength={120} value={item.trustee ?? ""} onChange={(event) => set(item.id, { trustee: event.target.value })} /></label>
              <label className="block min-w-0 @min-[30rem]:col-span-2"><span className="label">Dated</span><input className="desk-input" type="date" max={today} data-testid="beneficiary-trust-date" value={item.trustDate ?? ""} onChange={(event) => set(item.id, { trustDate: event.target.value })} /></label>
            </>
          ) : (
            <label className="block min-w-0 @min-[30rem]:col-span-4"><span className="label">{related}</span><input className="desk-input" data-testid="beneficiary-relationship" maxLength={60} placeholder="Spouse, child, sibling, friend…" value={item.relationship ?? ""} onChange={(event) => set(item.id, { relationship: event.target.value })} /></label>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {group.length < HOLDING_RULES.maxBeneficiaries && <button type="button" className={`btn-ghost ${small}`} data-testid={`${testid}-add`} onClick={() => onChange([...group, blankPerson(group.length ? 0 : 100)])}><Plus size={14} aria-hidden="true" /> {group.length ? "Add another" : `Add a ${label.toLowerCase().replace(/ beneficiaries$/, "")} beneficiary`}</button>}
        {group.length > 0 && <span className={`text-xs ${sum === 100 ? "text-good" : "text-warn"}`} data-testid={`${testid}-total`}>Shares add up to {sum}%{sum === 100 ? "" : ", not 100%"}</span>}
      </div>
    </fieldset>
  );
}

/**
 * How a partner holds its shares (lib/partner-holding.ts): in its own name, where a person can name primary and backup
 * beneficiaries (a trust included), or by a self-directed IRA, when each share is titled to the custodian and money from
 * it goes to the custodian. The partner fills it in on its portfolio; the team can record it from Partners & buyers.
 */
export function PartnerHoldingPanel({ partnerId, side }: { partnerId: string; side: "firm" | "team" }) {
  const { s, dispatch, viewerName } = useStore();
  const partner = s.partners.find((item) => item.id === partnerId);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<HoldingInput>(() => (partner ? startFrom(partner) : { kind: "own", primary: [], contingent: [] }));
  const [saved, setSaved] = useState(false);
  if (!partner) return null;
  const today = serviceDay(s);
  const person = namesBeneficiaries(partner, "own");
  const problem = holdingProblem(partner, form, today);
  // Shares already titled one way stay that way: the other choice waits until nothing is held or owed.
  const current = partner.holding?.kind ?? "own";
  const lock = holdingKindLock(s, partnerId);
  const you = side === "firm" ? "you" : "the partner";
  const related = side === "firm" ? "Related to you as" : "Related to the partner as";
  const save = async () => {
    if (await dispatch({ t: "saveHolding", partnerId, holding: form, by: viewerName })) { setOpen(false); setSaved(true); }
  };
  const ira = form.ira ?? { custodian: "", owner: "", type: "traditional" as IraType, account: "" };
  const kindChoice = (kind: HoldingInput["kind"], label: string, detail: string) => (
    <label className="flex items-start gap-2">
      <input type="radio" name={`holding-${side}-${partnerId}`} className="mt-1" data-testid={`holding-${kind}`} checked={form.kind === kind} disabled={Boolean(lock) && kind !== current} onChange={() => setForm(kind === "ira" ? { kind: "ira", ira, primary: [], contingent: [] } : { kind: "own", primary: partner.holding?.kind === "own" ? partner.holding.primary : [], contingent: partner.holding?.kind === "own" ? partner.holding.contingent : [] })} />
      <span><span className="font-medium">{label}</span><small className="block text-xs text-muted-foreground">{detail}</small></span>
    </label>
  );

  const badge = partner.holding?.kind === "ira" ? <Badge tone="blue">IRA</Badge> : partner.holding?.primary.length ? <Badge tone="green">Beneficiaries named</Badge> : null;
  const body = (
    <>
      <p className="text-xs text-muted-foreground" data-testid="holding-summary">{partner.holding ? holdingSummary(partner) : side === "firm" ? `In ${partner.name}'s own name. If you invest through a self-directed IRA, or want to name who gets your shares if you die, say so here.` : `In ${partner.name}'s own name, as far as LendHous knows.`}</p>
      {partner.holding && <p className="text-xs text-muted-foreground">Saved by {partner.holding.by} on {shortDate(partner.holding.at)}.</p>}
      {saved && !open && <p className="text-xs text-good" role="status" data-testid="holding-saved">Saved.{partner.holding?.kind === "ira" ? " Statements and payoff money now go in the custodian's name." : ""}</p>}
      {!open && <button type="button" className={`btn-ghost ${small}`} data-testid="holding-open" onClick={() => { setForm(startFrom(partner)); setSaved(false); setOpen(true); }}>{partner.holding ? "Change it" : side === "firm" ? "Set it up" : "Record it"}</button>}
      <Reveal open={open}>
        <div className="@container space-y-4 rounded-[2px] border border-border p-3" data-testid="holding-form">
          <fieldset className="space-y-2">
            <legend className="sr-only">How the shares are held</legend>
            {kindChoice("own", `In ${partner.name}'s own name`, "Money from a loan goes to " + (side === "firm" ? "you" : "the partner") + ".")}
            {kindChoice("ira", "By a self-directed IRA, through its custodian", "Each share is titled to the custodian for the IRA, and money from it goes to the custodian, never to the IRA's owner.")}
            {lock && <p className="text-xs text-muted-foreground" data-testid="holding-locked">{lock}</p>}
          </fieldset>

          {form.kind === "ira" ? (
            <div className="space-y-2" data-testid="holding-ira">
              <div className="grid gap-2 @min-[30rem]:grid-cols-2">
                <label className="block min-w-0"><span className="label">Custodian</span><input className="desk-input" data-testid="ira-custodian" maxLength={120} placeholder="The company that holds the IRA" value={ira.custodian} onChange={(event) => setForm({ ...form, ira: { ...ira, custodian: event.target.value } })} /></label>
                <label className="block min-w-0"><span className="label">Whose IRA</span><input className="desk-input" data-testid="ira-owner" maxLength={120} value={ira.owner} onChange={(event) => setForm({ ...form, ira: { ...ira, owner: event.target.value } })} /></label>
                <label className="block min-w-0"><span className="label">Kind of IRA</span><select className="desk-input" data-testid="ira-type" value={ira.type} onChange={(event) => setForm({ ...form, ira: { ...ira, type: event.target.value as IraType } })}>{(Object.keys(IRA_TYPES) as IraType[]).map((key) => <option key={key} value={key}>{IRA_TYPES[key]}</option>)}</select></label>
                <label className="block min-w-0"><span className="label">Account number at the custodian</span><input className="desk-input font-mono" data-testid="ira-account" maxLength={30} value={ira.account} onChange={(event) => setForm({ ...form, ira: { ...ira, account: event.target.value } })} /></label>
              </div>
              {ira.custodian.trim() && ira.owner.trim() && ira.account.trim() && <p className="text-xs" data-testid="ira-title-preview">Titled: <b className="wrap-anywhere">{ira.custodian.trim()}, Custodian FBO {ira.owner.trim()} {IRA_TYPES[ira.type]} #{ira.account.trim()}</b></p>}
              <p className="text-xs text-muted-foreground">The custodian sends {side === "firm" ? "your" : "its"} share at closing from the IRA, and LendHous sends payoff money back to the custodian on the custodian&apos;s own wire instructions. The IRA&apos;s beneficiaries are named with the custodian. For the tax form, send the W-9 the custodian gives {you}: an IRA is an exempt payee, code 1.</p>
              <p className="text-xs text-muted-foreground">If {side === "firm" ? "your" : "the"} IRA owns a company that invests (checkbook control), choose the first option: the shares are titled to that company.</p>
            </div>
          ) : person ? (
            <div className="space-y-4" data-testid="holding-beneficiaries">
              <p className="text-xs text-muted-foreground">Who {side === "firm" ? "your" : "the partner's"} shares go to on {side === "firm" ? "your" : "their"} death, as the participation agreement allows. Leave it empty and they pass with {side === "firm" ? "your" : "their"} estate.</p>
              <Group label="Primary beneficiaries" hint="They share it all, in the shares given here." related={related} group={form.primary} today={today} testid="beneficiaries-primary" onChange={(primary) => setForm({ ...form, primary, contingent: primary.length ? form.contingent : [] })} />
              {form.primary.length > 0 && <Group label="Backup beneficiaries" hint="They take it only if no primary beneficiary is alive." related={related} group={form.contingent} today={today} testid="beneficiaries-contingent" onChange={(contingent) => setForm({ ...form, contingent })} />}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="holding-no-beneficiaries">{partner.investorStatus ? "Beneficiaries are for a person investing in their own name. A company or trust carries on under its own papers." : `Beneficiaries are for a person investing in their own name. ${side === "firm" ? "If that's you, first say so in your investor status on your deal feed." : "If that's this partner, first record its investor status as a person."}`}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`btn-primary ${small}`} data-testid="holding-save" disabled={Boolean(problem)} onClick={() => void save()}>Save</button>
            <button type="button" className={`btn-ghost ${small}`} onClick={() => setOpen(false)}>Cancel</button>
            {problem && <span className="text-xs text-muted-foreground" data-testid="holding-problem">{problem}</span>}
          </div>
        </div>
      </Reveal>
    </>
  );
  if (side === "firm") return <Section title="How you hold your shares" right={badge}><div className="space-y-2 text-sm" data-testid="partner-holding-firm">{body}</div></Section>;
  return (
    <div className="space-y-2 text-sm" data-testid="partner-holding-team">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">How it holds its shares</p>{badge}</div>
      {body}
    </div>
  );
}
