// How a partner holds its shares (docs/feature-ideas-2026-11-22.md, rank 12). A person investing in their own name can
// name primary and backup beneficiaries, a trust included. A self-directed IRA holds its shares through its custodian:
// each share is titled to the custodian for the IRA owner, and payoff money and anything else paid out goes to the
// custodian, never to the owner. Pure, so the form, the access rules, the reducer, statements and the Capital desk agree.
import type { Beneficiary, IraType, Partner, PartnerHolding } from "./mockData";

export const IRA_TYPES: Record<IraType, string> = { traditional: "Traditional IRA", roth: "Roth IRA", sep: "SEP IRA", simple: "SIMPLE IRA" };
export const HOLDING_RULES = { maxBeneficiaries: 10 };
/** Days after a change to where an IRA's money goes during which the desk asks for a call to the partner before sending. */
export const CHANGE_WARNING_DAYS = 30;

/** What the form sends: the holding without who saved it or when. */
export type HoldingInput = Omit<PartnerHolding, "by" | "at">;

const blank = (value: string | undefined) => !value?.trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const cents = (n: number) => Math.round(n * 100);

/** Whether this partner can name beneficiaries with LendHous: a person holding in their own name. */
export function namesBeneficiaries(partner: Pick<Partner, "investorStatus">, kind: PartnerHolding["kind"]) {
  return kind === "own" && partner.investorStatus?.entity === "individual";
}

function groupProblem(group: Beneficiary[], label: string, today: string): string | null {
  if (group.length > HOLDING_RULES.maxBeneficiaries) return `Name up to ${HOLDING_RULES.maxBeneficiaries} ${label} beneficiaries.`;
  for (const item of group) {
    if (blank(item.name)) return `Give each ${label} beneficiary's name.`;
    if (item.kind === "trust") {
      if (blank(item.trustee)) return `Give the trustee of ${item.name.trim()}.`;
      if (!item.trustDate || !DAY.test(item.trustDate) || item.trustDate > today) return `Give the date ${item.name.trim()} was signed.`;
    } else if (blank(item.relationship)) return `Give ${item.name.trim()}'s relationship, such as spouse, child or friend.`;
    // A share is a percent to the cent: 33.33, not 33.333.
    if (!Number.isFinite(item.pct) || item.pct < 0.01 || item.pct > 100 || Math.abs(item.pct * 100 - cents(item.pct)) > 1e-6) return `Give ${item.name.trim()} a share from 0.01% to 100%, to two decimals.`;
  }
  if (group.length && group.reduce((sum, item) => sum + cents(item.pct), 0) !== 10_000) return `The ${label} beneficiaries' shares have to add up to 100%.`;
  return null;
}

/** Why this holding can't be saved for this partner, or null. today is the service day, for a trust's date. */
export function holdingProblem(partner: Pick<Partner, "investorStatus">, input: HoldingInput, today: string): string | null {
  if (input.kind === "ira") {
    const ira = input.ira;
    if (!ira || blank(ira.custodian)) return "Give the IRA's custodian, the company that holds it.";
    if (blank(ira.owner)) return "Give the name of the person whose IRA it is.";
    if (!IRA_TYPES[ira.type]) return "Choose the kind of IRA.";
    if (!/^[A-Za-z0-9-]{3,30}$/.test(ira.account.trim())) return "Give the IRA's account number at the custodian: letters, numbers and dashes.";
    if (input.primary.length || input.contingent.length) return "An IRA's beneficiaries are named with its custodian, not with LendHous.";
    return null;
  }
  if (input.ira) return "Only an IRA has a custodian.";
  if ((input.primary.length || input.contingent.length) && !namesBeneficiaries(partner, "own")) return "Beneficiaries are for a person investing in their own name. A company or trust carries on under its own papers.";
  if (input.contingent.length && !input.primary.length) return "Name a primary beneficiary before a backup one.";
  const ids = [...input.primary, ...input.contingent].map((item) => item.id);
  if (new Set(ids).size !== ids.length) return "Each beneficiary is listed once.";
  return groupProblem(input.primary, "primary", today) ?? groupProblem(input.contingent, "backup", today);
}

/** The holding as kept: trimmed, with only the fields each kind of beneficiary has. */
export function cleanHolding(input: HoldingInput): HoldingInput {
  const person = (item: Beneficiary): Beneficiary =>
    item.kind === "trust"
      ? { id: item.id, kind: "trust", name: item.name.trim(), trustee: item.trustee?.trim(), trustDate: item.trustDate, pct: item.pct }
      : { id: item.id, kind: "person", name: item.name.trim(), relationship: item.relationship?.trim(), pct: item.pct };
  if (input.kind === "ira") {
    const ira = input.ira!;
    return { kind: "ira", ira: { custodian: ira.custodian.trim(), owner: ira.owner.trim(), type: ira.type, account: ira.account.trim() }, primary: [], contingent: [] };
  }
  return { kind: "own", primary: input.primary.map(person), contingent: input.contingent.map(person) };
}

/** The IRA's vesting: "Sample Trust Company, Custodian FBO Pat Investor Roth IRA #12345". */
export const iraTitle = (ira: NonNullable<PartnerHolding["ira"]>) => `${ira.custodian}, Custodian FBO ${ira.owner} ${IRA_TYPES[ira.type]} #${ira.account}`;

/** The name a partner's shares are titled in, and that its statements are made out to. */
export const titleOf = (partner: Pick<Partner, "name" | "holding">) => (partner.holding?.kind === "ira" && partner.holding.ira ? iraTitle(partner.holding.ira) : partner.name);

/** Where money owed to the partner goes when it isn't the partner itself: its IRA's custodian. */
export function payeeOf(partner: Pick<Partner, "holding">): { custodian: string; title: string; changedOn: string; by: string } | null {
  const holding = partner.holding;
  if (holding?.kind !== "ira" || !holding.ira) return null;
  return { custodian: holding.ira.custodian, title: iraTitle(holding.ira), changedOn: holding.at.slice(0, 10), by: holding.by };
}

/** Whether a change to where the money goes is recent enough that the desk should call the partner before sending. */
export function recentlyChanged(changedOn: string, today: string) {
  return Date.parse(`${today}T12:00:00Z`) - Date.parse(`${changedOn}T12:00:00Z`) < CHANGE_WARNING_DAYS * 86_400_000;
}

const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const shareText = (item: Beneficiary) => `${item.name} (${item.kind === "trust" ? `trust dated ${longDay(item.trustDate ?? "")}, ${item.trustee}, trustee` : item.relationship}), ${item.pct}%`;

/** One line for the team's card and the partner's summary. */
export function holdingSummary(partner: Pick<Partner, "name" | "holding" | "investorStatus">): string {
  const holding = partner.holding;
  if (holding?.kind === "ira" && holding.ira) return `Held by an IRA: titled to ${iraTitle(holding.ira)}. Money from it goes to ${holding.ira.custodian}.`;
  const named = holding?.primary.length ? ` Beneficiaries: ${holding.primary.map(shareText).join("; ")}${holding.contingent.length ? `. If none of them survives: ${holding.contingent.map(shareText).join("; ")}` : ""}.` : "";
  return `In ${partner.name}'s own name.${named}`;
}

/** Whether a change moves where the money goes: from or to an IRA, or a different custodian or account. */
export function payeeChanged(before: PartnerHolding | undefined, after: PartnerHolding | undefined) {
  const key = (holding: PartnerHolding | undefined) => (holding?.kind === "ira" && holding.ira ? `${holding.ira.custodian.toLowerCase()}|${holding.ira.account.toLowerCase()}|${holding.ira.owner.toLowerCase()}` : "own");
  return key(before) !== key(after);
}
