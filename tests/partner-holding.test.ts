import { describe, expect, it } from "vitest";
import { authorize, scopeBook, type Viewer } from "@/lib/book-access";
import { parseAction } from "@/lib/book-actions";
import { alertsFor } from "@/lib/book-alerts";
import { demoBook, reducer, type Book, type BookAction } from "@/lib/book";
import { holdingKindLock, rolloverOf } from "@/lib/capital-moves";
import { statementFor } from "@/lib/investor-statements";
import { payoffOn } from "@/lib/loan-exits";
import { DEMO_PARTNER_ID, type Beneficiary, type Partner, type PartnerHolding } from "@/lib/mockData";
import { routeNotice } from "@/lib/notice-topics";
import { holdingProblem, holdingSummary, iraTitle, payeeChanged, payeeOf, recentlyChanged, titleOf, type HoldingInput } from "@/lib/partner-holding";
import { can, type Permission } from "@/lib/permissions";
import { workQueue } from "@/lib/work-queue";

const person = (id: string, roles: Viewer["roleCodes"], organizationId?: string): Viewer => ({ id, name: `${id} name`, roleCodes: roles, organizationId });
const check = (b: Book, viewer: Viewer, action: BookAction) => authorize(b, viewer, action, (permission: Permission, amountCents?: number) => can(viewer.roleCodes, permission, { amountCents, member: viewer }), false);
const run = (b: Book, viewer: Viewer, action: BookAction) => {
  const result = check(b, viewer, action);
  if ("error" in result) throw new Error(result.error);
  return { after: reducer(b, result.action), action: result.action };
};
const errorOf = (b: Book, viewer: Viewer, action: BookAction) => { const result = check(b, viewer, action); return "error" in result ? result.error : null; };

const owner = person("owner", ["ADMIN_OWNER"]);
const pia = person("pia", ["PARTNER_LENDER"], DEMO_PARTNER_ID);
const ivy = person("ivy", ["PARTNER_LENDER"], "p-ivy");
const TODAY = "2026-11-01";

// A person investing in their own name, who holds nothing yet.
const ivyFirm: Partner = {
  id: "p-ivy", name: "Ivy Investor (FAKE)", ndaSigned: true, buyBox: demoBook().partners[0].buyBox,
  investorStatus: { entity: "individual", basis: "accredited_investor", how: "income", evidence: "self_certified", on: "2026-06-01", expiresOn: "2027-06-01", signedName: "Ivy Investor (FAKE)", by: "Ivy Investor (FAKE)", at: "2026-06-01T15:00:00Z" },
};
const withIvy = (b: Book = demoBook()): Book => ({ ...b, partners: [...b.partners, ivyFirm] });
const setHolding = (b: Book, partnerId: string, holding: PartnerHolding): Book => ({ ...b, partners: b.partners.map((p) => (p.id === partnerId ? { ...p, holding } : p)) });

const spouse = (pct = 100, id = "b1"): Beneficiary => ({ id, kind: "person", name: " Sam Spouse (FAKE) ", relationship: " Spouse ", pct });
const trust = (pct: number, id = "t1"): Beneficiary => ({ id, kind: "trust", name: "The Sample Family Trust (FAKE)", trustee: "Tia Trustee (FAKE)", trustDate: "2020-01-15", pct });
const IRA = { custodian: "Sample Trust Company (FAKE)", owner: "Pia Partner (FAKE)", type: "roth" as const, account: "A-12345" };
const iraInput: HoldingInput = { kind: "ira", ira: IRA, primary: [], contingent: [] };
const iraHolding: PartnerHolding = { ...iraInput, by: "Pia", at: "2026-10-01T15:00:00Z" };
const own = (primary: Beneficiary[], contingent: Beneficiary[] = []): HoldingInput => ({ kind: "own", primary, contingent });
const deal = (b: Book, id: string) => b.deals.find((d) => d.id === id)!;
// The demo partner holds half of d11, a funded bridge loan.
const payOff = (b: Book, on = "2026-10-30") => run(b, owner, { t: "recordPayoff", dealId: "d11", amount: payoffOn(deal(b, "d11"), on).quote.total, receivedOn: on, method: "wire", reference: "PAYOFF", by: "x" });

describe("how a partner holds its shares", () => {
  it("checks an IRA's custodian, owner and account, and keeps its beneficiaries with the custodian", () => {
    expect(holdingProblem(ivyFirm, iraInput, TODAY)).toBeNull();
    expect(holdingProblem(ivyFirm, { ...iraInput, ira: { ...IRA, custodian: " " } }, TODAY)).toMatch(/custodian/);
    expect(holdingProblem(ivyFirm, { ...iraInput, ira: { ...IRA, owner: "" } }, TODAY)).toMatch(/whose IRA/);
    expect(holdingProblem(ivyFirm, { ...iraInput, ira: { ...IRA, account: "12" } }, TODAY)).toMatch(/account number/);
    expect(holdingProblem(ivyFirm, { ...iraInput, ira: { ...IRA, account: "12 34;" } }, TODAY)).toMatch(/account number/);
    expect(holdingProblem(ivyFirm, { ...iraInput, primary: [spouse()] }, TODAY)).toMatch(/named with its custodian/);
    expect(holdingProblem(ivyFirm, { ...own([]), ira: IRA }, TODAY)).toMatch(/Only an IRA/);
  });

  it("takes beneficiaries only from a person in their own name, each group adding up to 100%", () => {
    expect(holdingProblem(ivyFirm, own([spouse()], [trust(100)]), TODAY)).toBeNull();
    expect(holdingProblem(ivyFirm, own([spouse(33.33, "a"), spouse(33.33, "b"), spouse(33.34, "c")]), TODAY)).toBeNull();
    expect(holdingProblem(ivyFirm, own([spouse(33.333, "a"), spouse(66.667, "b")]), TODAY)).toMatch(/two decimals/);
    expect(holdingProblem(ivyFirm, own([spouse(60, "a"), spouse(30, "b")]), TODAY)).toMatch(/primary beneficiaries' shares have to add up to 100%/);
    expect(holdingProblem(ivyFirm, own([spouse()], [trust(50)]), TODAY)).toMatch(/backup beneficiaries' shares/);
    expect(holdingProblem(ivyFirm, own([], [trust(100)]), TODAY)).toMatch(/primary beneficiary before a backup/);
    expect(holdingProblem(ivyFirm, own([spouse(50, "x"), spouse(50, "x")]), TODAY)).toMatch(/once/);
    expect(holdingProblem(ivyFirm, own([{ ...spouse(), relationship: "" }]), TODAY)).toMatch(/relationship/);
    expect(holdingProblem(ivyFirm, own([{ ...trust(100), trustee: "" }]), TODAY)).toMatch(/trustee/);
    expect(holdingProblem(ivyFirm, own([{ ...trust(100), trustDate: "2026-12-01" }]), TODAY)).toMatch(/date/);
    expect(holdingProblem(ivyFirm, own([{ ...spouse(), name: "" }]), TODAY)).toMatch(/name/);
    expect(holdingProblem(ivyFirm, own(Array.from({ length: 11 }, (_, n) => spouse(100 / 11, `s${n}`))), TODAY)).toMatch(/up to 10/);
    // A company or trust carries on under its own papers; a firm with no status yet can't name any either.
    const llc = demoBook().partners.find((p) => p.id === DEMO_PARTNER_ID)!;
    expect(holdingProblem(llc, own([spouse()]), TODAY)).toMatch(/person investing in their own name/);
    expect(holdingProblem({ investorStatus: undefined }, own([spouse()]), TODAY)).toMatch(/person investing in their own name/);
    expect(holdingProblem(llc, own([]), TODAY)).toBeNull();
  });

  it("titles an IRA's shares to the custodian, for the owner's IRA", () => {
    expect(iraTitle(IRA)).toBe("Sample Trust Company (FAKE), Custodian FBO Pia Partner (FAKE) Roth IRA #A-12345");
    expect(titleOf({ name: "Pia's firm", holding: iraHolding })).toBe(iraTitle(IRA));
    expect(titleOf({ name: "Pia's firm", holding: { ...own([]), by: "x", at: "2026-10-01T00:00:00Z" } })).toBe("Pia's firm");
    expect(payeeOf({ holding: iraHolding })).toMatchObject({ custodian: IRA.custodian, title: iraTitle(IRA), changedOn: "2026-10-01" });
    expect(payeeOf({})).toBeNull();
    expect(holdingSummary({ name: "Ivy", holding: { ...own([{ ...spouse(), name: "Sam Spouse (FAKE)", relationship: "Spouse" }], [trust(100)]), by: "x", at: "x" } })).toBe("In Ivy's own name. Beneficiaries: Sam Spouse (FAKE) (Spouse), 100%. If none of them survives: The Sample Family Trust (FAKE) (trust dated January 15, 2020, Tia Trustee (FAKE), trustee), 100%.");
    expect(recentlyChanged("2026-10-01", "2026-10-30")).toBe(true);
    expect(recentlyChanged("2026-10-01", "2026-11-01")).toBe(false);
  });

  it("is the partner's to save, or the capital team's on its word, and is kept trimmed", () => {
    const b = withIvy();
    const save: BookAction = { t: "saveHolding", partnerId: "p-ivy", holding: own([spouse()], [trust(100)]), by: "spoofed" };
    expect(errorOf(b, pia, save)).toBeTruthy();
    expect(errorOf(b, person("blake", ["BORROWER"]), save)).toBeTruthy();
    expect(errorOf(b, person("pat", ["PROCESSOR"]), save)).toBeTruthy();
    expect(errorOf(b, person("cam", ["CAPITAL_MANAGER"]), save)).toBeNull();
    const { after } = run(b, ivy, save);
    const held = after.partners.find((p) => p.id === "p-ivy")!.holding!;
    expect(held).toMatchObject({ kind: "own", by: "ivy name", primary: [{ name: "Sam Spouse (FAKE)", relationship: "Spouse", pct: 100 }], contingent: [{ kind: "trust", trustee: "Tia Trustee (FAKE)", trustDate: "2020-01-15" }] });
    expect(held.primary[0]).not.toHaveProperty("trustee");
    expect(held.contingent[0]).not.toHaveProperty("relationship");
    expect(after.audit[0].text).toContain("2 beneficiaries named");
    expect(after.audit[0].text).not.toContain("Sam Spouse");
    // The reducer re-checks what it's given.
    expect(reducer(b, { ...save, holding: own([spouse(50)]) })).toBe(b);
  });

  it("arrives from the browser bounded, and nothing else rides along", () => {
    const parsed = parseAction({ t: "saveHolding", partnerId: "p-ivy", by: "x", extra: 1, holding: { kind: "ira", ira: { ...IRA, routing: "021000021" }, primary: [], contingent: [], sneaky: true } });
    expect(parsed).toEqual({ t: "saveHolding", partnerId: "p-ivy", by: "x", holding: { kind: "ira", ira: IRA, primary: [], contingent: [] } });
    expect(parseAction({ t: "saveHolding", partnerId: "p-ivy", by: "x", holding: { kind: "own", primary: [{ ...spouse(), trustDate: "soon" }], contingent: [] } })).toBeNull();
    expect(parseAction({ t: "saveHolding", partnerId: "p-ivy", by: "x", holding: { kind: "own", primary: Array.from({ length: 11 }, (_, n) => spouse(1, `s${n}`)), contingent: [] } })).toBeNull();
  });

  it("can't switch between its own name and an IRA while it holds shares, but can move to a new custodian", () => {
    const b = demoBook();
    expect(holdingKindLock(b, DEMO_PARTNER_ID)).toMatch(/Shares already held/);
    expect(errorOf(b, pia, { t: "saveHolding", partnerId: DEMO_PARTNER_ID, holding: iraInput, by: "x" })).toMatch(/Shares already held/);
    // Its own-name record can still change, and an IRA can move to another custodian.
    expect(errorOf(b, pia, { t: "saveHolding", partnerId: DEMO_PARTNER_ID, holding: own([]), by: "x" })).toBeNull();
    const ira = setHolding(b, DEMO_PARTNER_ID, iraHolding);
    expect(errorOf(ira, pia, { t: "saveHolding", partnerId: DEMO_PARTNER_ID, holding: { ...iraInput, ira: { ...IRA, custodian: "Other Custodian (FAKE)" } }, by: "x" })).toBeNull();
    expect(errorOf(ira, pia, { t: "saveHolding", partnerId: DEMO_PARTNER_ID, holding: own([]), by: "x" })).toMatch(/Shares already held/);
    expect(reducer(b, { t: "saveHolding", partnerId: DEMO_PARTNER_ID, holding: iraInput, by: "x" })).toBe(b);
    // Once paid off, the payoff money still owed holds it; once sent, it's free (it holds nothing else).
    const paid = payOff(b).after;
    const others = paid.bids.filter((bid) => bid.partnerId === DEMO_PARTNER_ID && bid.status === "accepted" && !bid.until && deal(paid, bid.dealId).status !== "paid_off");
    expect(others).toEqual([]);
    expect(holdingKindLock(paid, DEMO_PARTNER_ID)).toMatch(/Payoff money/);
    const item = paid.partners.find((p) => p.id === DEMO_PARTNER_ID)!.proceeds![0];
    const sent = run(paid, owner, { t: "sendProceeds", partnerId: DEMO_PARTNER_ID, proceedsId: item.id, on: "2026-10-31", reference: "FED", by: "x" }).after;
    expect(holdingKindLock(sent, DEMO_PARTNER_ID)).toBeNull();
    // Rolled-over money waiting for a next loan holds it too.
    const rolled = payOff(run(b, pia, { t: "setRollover", partnerId: DEMO_PARTNER_ID, choice: "all", by: "x" }).after).after;
    expect(holdingKindLock(rolled, DEMO_PARTNER_ID)).toMatch(/Rolled-over money/);
    expect(holdingKindLock(withIvy(), "p-ivy")).toBeNull();
  });

  it("sends an IRA's payoff money back to its custodian, never rolled over", () => {
    const b = setHolding({ ...demoBook(), partners: demoBook().partners.map((p) => (p.id === DEMO_PARTNER_ID ? { ...p, rollover: { choice: "all", by: "x", at: "x" } } : p)) }, DEMO_PARTNER_ID, iraHolding);
    expect(rolloverOf(b.partners.find((p) => p.id === DEMO_PARTNER_ID))).toBe("send");
    const { after } = payOff(b);
    const [item] = after.partners.find((p) => p.id === DEMO_PARTNER_ID)!.proceeds!;
    expect(item).toMatchObject({ choice: "send", rolled: 0 });
    expect(item.toSend).toBeCloseTo(item.principal + item.interest, 2);
    expect(errorOf(b, pia, { t: "setRollover", partnerId: DEMO_PARTNER_ID, choice: "all", by: "x" })).toMatch(/custodian/);
    expect(errorOf(b, pia, { t: "setRollover", partnerId: DEMO_PARTNER_ID, choice: "send", by: "x" })).toBeNull();
    // Someone else asking learns nothing about the IRA.
    expect(errorOf(b, person("other", ["PARTNER_LENDER"], "p-b"), { t: "setRollover", partnerId: DEMO_PARTNER_ID, choice: "all", by: "x" })).not.toMatch(/IRA/);
    // The desk's work queue and the partner's notice name the custodian.
    const queue = workQueue(after, { id: "" }, new Date("2026-10-31T16:00:00Z"));
    expect([...queue.mine, ...queue.team].find((entry) => entry.key === `proceeds:${item.id}`)?.label).toContain("to its IRA's custodian, Sample Trust Company (FAKE)");
    const sent = run(after, owner, { t: "sendProceeds", partnerId: DEMO_PARTNER_ID, proceedsId: item.id, on: "2026-10-31", reference: "FED 1", by: "x" });
    expect(alertsFor(after, sent.after, sent.action)[0].body).toContain("your IRA's custodian, Sample Trust Company (FAKE),");
  });

  it("makes an IRA's statement out to the custodian", () => {
    const b = setHolding(demoBook(), DEMO_PARTNER_ID, iraHolding);
    expect(statementFor(b, { type: "partner", id: DEMO_PARTNER_ID }, "2026-10").investor.name).toBe(iraTitle(IRA));
    expect(statementFor(demoBook(), { type: "partner", id: DEMO_PARTNER_ID }, "2026-10").investor.name).toBe(demoBook().partners.find((p) => p.id === DEMO_PARTNER_ID)!.name);
  });

  it("tells the team to call, and the partner, whenever where its money goes changes", () => {
    const b = withIvy();
    const toIra = run(b, ivy, { t: "saveHolding", partnerId: "p-ivy", holding: { ...iraInput, ira: { ...IRA, owner: "Ivy Investor (FAKE)" } }, by: "x" });
    const alerts = alertsFor(b, toIra.after, toIra.action);
    expect(alerts).toMatchObject([{ to: "team", event: "investor.payee_changed" }, { to: "partner", firmId: "p-ivy", event: "investor.payee_changed" }]);
    expect(alerts[0].body).toContain("call the partner on a number you already have");
    expect(alerts[1].body).toContain("If you didn't make this change");
    // Beneficiaries alone don't move the money; neither does saving the same custodian again.
    const named = run(b, ivy, { t: "saveHolding", partnerId: "p-ivy", holding: own([spouse()]), by: "x" });
    expect(alertsFor(b, named.after, named.action)).toEqual([]);
    const again = run(toIra.after, ivy, { t: "saveHolding", partnerId: "p-ivy", holding: { ...iraInput, ira: { ...IRA, owner: "ivy investor (fake)" } }, by: "x" });
    expect(alertsFor(toIra.after, again.after, again.action)).toEqual([]);
    expect(payeeChanged(undefined, { ...own([]), by: "x", at: "x" })).toBe(false);
    // The partner's copy is sent at once even if it chose a daily summary.
    expect(routeNotice({ eventCode: "investor.payee_changed", legal: false, email: true, inApp: true, choices: { investors: "daily" }, hasAccount: true })).toMatchObject({ email: true, summary: false });
    expect(routeNotice({ eventCode: "investor.proceeds_sent", legal: false, email: true, inApp: true, choices: { investors: "daily" }, hasAccount: true })).toMatchObject({ email: false, summary: true });
  });

  it("is the partner's own and the team's to see, no other partner's or buyer's", () => {
    const b = setHolding(withIvy(), "p-ivy", { ...own([spouse()]), by: "x", at: "2026-10-01T00:00:00Z" });
    expect(scopeBook(b, ivy).partners.find((p) => p.id === "p-ivy")?.holding?.primary[0].name).toContain("Sam Spouse");
    expect(scopeBook(b, owner).partners.find((p) => p.id === "p-ivy")?.holding).toBeDefined();
    for (const viewer of [pia, person("bella", ["LOAN_BUYER"], "buy-a"), person("blake", ["BORROWER"]), person("bo", ["BROKER"], "br-a")]) {
      expect(scopeBook(b, viewer).partners.some((p) => p.id === "p-ivy")).toBe(false);
    }
  });
});
