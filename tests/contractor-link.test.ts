import { describe, expect, it } from "vitest";
import { authorize, scopeBook, type Viewer } from "@/lib/book-access";
import { alertsFor } from "@/lib/book-alerts";
import { demoBook, reducer, serviceDay, type Book, type BookAction } from "@/lib/book";
import { contractorLinkProblem, contractorLinkState, contractorUploadProblem, contractorView } from "@/lib/contractor-link";
import { attachmentSummary, ATTACHMENT_RULES } from "@/lib/draw-attachments";
import { buttonFor } from "@/lib/email-layout";
import { can, type Permission } from "@/lib/permissions";
import type { Deal, DrawRequest, TitleLink } from "@/lib/mockData";

const person = (id: string, roles: Viewer["roleCodes"], organizationId?: string): Viewer => ({ id, name: `${id} name`, roleCodes: roles, ...(organizationId ? { organizationId } : {}) });
const check = (b: Book, viewer: Viewer, action: BookAction, trusted = false) => authorize(b, viewer, action, (permission: Permission, amountCents?: number) => can(viewer.roleCodes, permission, { amountCents }), trusted);
const run = (b: Book, viewer: Viewer, action: BookAction, trusted = false) => {
  const result = check(b, viewer, action, trusted);
  if ("error" in result) throw new Error(result.error);
  return reducer(b, result.action);
};
const deal = (b: Book, id: string) => b.deals.find((item) => item.id === id)!;
const draw = (b: Book, id: string) => b.draws.find((item) => item.id === id)!;
const processor = person("proc", ["PROCESSOR"]);
const drawAdmin = person("draws", ["DRAW_ADMIN"]);
// What the server acts as for whoever holds the link: no roles, so only trusted steps.
const linkHolder: Viewer = { id: "contractor-link:d12", name: "Cam Builder (contractor)", roleCodes: [] };
const link = (change: Partial<TitleLink> = {}): TitleLink => ({ sentTo: "Cam Builder", email: "cam@builder.test", sentBy: "Pat at LendHous", sentAt: "2026-10-30T12:00:00Z", expiresAt: new Date(Date.now() + 86_400_000).toISOString(), status: "open", ...change });
const withLink = (b: Book, dealId: string, change: Partial<TitleLink> = {}): Book => ({ ...b, deals: b.deals.map((item) => (item.id === dealId ? { ...item, contractorLink: link(change) } : item)) });
const withDraw = (b: Book, id: string, change: Partial<DrawRequest>): Book => ({ ...b, draws: b.draws.map((item) => (item.id === id ? { ...item, ...change } : item)) });
const waiver = (party: string, kind: "progress" | "final" = "progress"): BookAction => ({ t: "lienWaiverReceived", drawId: "draw-3", partyKey: party, kind, fileName: `${party}.pdf`, documentId: `doc-${party}`, by: linkHolder.name, via: "contractor" });

describe("the contractor's link", () => {
  it("opens from an accepted term sheet until payoff, and only with a contractor on the lien file to sign for", () => {
    const b = demoBook();
    const d12 = deal(b, "d12");
    expect(contractorLinkState(d12)).toBe("off");
    expect(contractorLinkState({ ...d12, contractorLink: link() })).toBe("open");
    expect(contractorLinkState({ ...d12, contractorLink: link({ status: "off" }) })).toBe("off");
    expect(contractorLinkState({ ...d12, contractorLink: link({ expiresAt: "2020-01-01T00:00:00Z" }) })).toBe("expired");
    expect(contractorLinkState({ ...d12, status: "paid_off", contractorLink: link() })).toBe("closed");
    expect(contractorLinkState({ ...d12, lienFile: { ...d12.lienFile!, contractor: " " }, contractorLink: link() })).toBe("closed");
    expect(contractorLinkProblem(d12, true)).toBeNull();
    expect(contractorLinkProblem(deal(b, "d1"), true)).toMatch(/term sheet is accepted/);
    const noContractor: Deal = { ...d12, lienFile: undefined };
    expect(contractorLinkProblem(noContractor, true)).toMatch(/Closing tab/);
    expect(contractorLinkProblem(noContractor, false)).toMatch(/Ask your loan officer/);
  });

  it("is made and stopped only by the server", () => {
    const b = demoBook();
    const open: BookAction = { t: "openContractorLink", dealId: "d12", sentTo: "Cam Builder", email: "cam@builder.test", sentBy: "Pat at LendHous", expiresAt: link().expiresAt };
    expect(check(b, processor, open)).toHaveProperty("error");
    expect(check(b, person("b-blake", ["BORROWER"]), open)).toHaveProperty("error");
    const opened = run(b, processor, open, true);
    expect(deal(opened, "d12").contractorLink).toMatchObject({ sentTo: "Cam Builder", email: "cam@builder.test", status: "open" });
    expect(check(opened, processor, { t: "turnOffContractorLink", dealId: "d12" })).toHaveProperty("error");
    expect(deal(run(opened, processor, { t: "turnOffContractorLink", dealId: "d12" }, true), "d12").contractorLink?.status).toBe("off");
  });

  it("shows each draw's waivers with the form's amount, and nothing personal about the borrower", () => {
    const b = withLink(demoBook(), "d12");
    const view = contractorView(deal(b, "d12"), b.draws, serviceDay(b));
    expect(view).toMatchObject({ address: `${deal(b, "d12").address}, ${deal(b, "d12").city}`, contractor: "Notreal Construction (FAKE)", owner: deal(b, "d12").entityName, sentBy: "Pat at LendHous" });
    const open = view.draws.find((item) => item.id === "draw-3")!;
    expect(open).toMatchObject({ stage: "reviewing", kind: "progress", affidavit: null, takesInvoices: true, waiverAmount: 120_000 });
    expect(open.waivers.map((item) => [item.key, item.party, item.state])).toEqual([["contractor", "Notreal Construction (FAKE)", "needed"], ["nto-demo-1", "Coastal Lumber Supply (FAKE)", "needed"]]);
    // Only this loan's draws, and nothing that names the borrower or the loan.
    expect(view.draws.every((item) => b.draws.find((d) => d.id === item.id)?.dealId === "d12")).toBe(true);
    const shown = JSON.stringify(view);
    expect(shown).not.toContain(deal(b, "d12").borrowerName);
    expect(shown).not.toContain(deal(b, "d12").loanNumber);
  });

  it("takes each waiver once until it's sent back, and the affidavit only on the last draw", () => {
    let b = withLink(demoBook(), "d12");
    const today = serviceDay(b);
    const d12 = () => deal(b, "d12");
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "waiver", drawId: "draw-3", party: "contractor" }, today)).toBeNull();
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "waiver", drawId: "draw-3", party: "someone-else" }, today)).toBe("Choose whose waiver it is.");
    expect(contractorUploadProblem(d12(), draw(b, "draw-1"), { what: "invoice", drawId: "draw-1" }, today)).toBe("That draw isn't on this loan.");
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "affidavit", drawId: "draw-3" }, today)).toMatch(/last draw/);

    b = run(b, linkHolder, waiver("contractor"), true);
    const sent = draw(b, "draw-3").waivers!.at(-1)!;
    expect(sent).toMatchObject({ partyKey: "contractor", via: "contractor", sentBy: "Cam Builder (contractor)", documentId: "doc-contractor" });
    expect(contractorView(d12(), b.draws, today).draws.find((item) => item.id === "draw-3")!.waivers[0].state).toBe("sent");
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "waiver", drawId: "draw-3", party: "contractor" }, today)).toMatch(/already checking/);

    b = run(b, drawAdmin, { t: "rejectLienWaiver", drawId: "draw-3", waiverId: sent.id, reason: "It isn't signed.", by: "" });
    expect(contractorView(d12(), b.draws, today).draws.find((item) => item.id === "draw-3")!.waivers[0]).toMatchObject({ state: "returned", note: "It isn't signed." });
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "waiver", drawId: "draw-3", party: "contractor" }, today)).toBeNull();

    b = run(b, linkHolder, waiver("contractor"), true);
    b = run(b, drawAdmin, { t: "checkLienWaiver", drawId: "draw-3", waiverId: draw(b, "draw-3").waivers!.at(-1)!.id, amount: 120_000, throughOn: today, conditional: true, by: "" });
    expect(contractorView(d12(), b.draws, today).draws.find((item) => item.id === "draw-3")!.waivers[0].state).toBe("checked");
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "waiver", drawId: "draw-3", party: "contractor" }, today)).toMatch(/already checked/);

    // Marked as the last draw: final waivers, and the contractor's affidavit once.
    b = run(b, drawAdmin, { t: "setFinalDraw", drawId: "draw-3", final: true });
    const final = contractorView(d12(), b.draws, today).draws.find((item) => item.id === "draw-3")!;
    expect(final).toMatchObject({ kind: "final", affidavit: "needed" });
    expect(final.waivers.every((item) => item.state === "needed")).toBe(true);
    b = run(b, linkHolder, { t: "affidavitReceived", drawId: "draw-3", fileName: "affidavit.pdf", by: linkHolder.name, via: "contractor" }, true);
    expect(draw(b, "draw-3").affidavit).toMatchObject({ via: "contractor", sentBy: "Cam Builder (contractor)" });
    expect(contractorUploadProblem(d12(), draw(b, "draw-3"), { what: "affidavit", drawId: "draw-3" }, today)).toMatch(/already has the affidavit/);
  });

  it("files invoices on a draw still being reviewed, up to the limit", () => {
    let b = withLink(demoBook(), "d12");
    const invoice: BookAction = { t: "contractorInvoice", drawId: "draw-3", fileName: "Invoice 1042.pdf", documentId: "doc-inv", by: linkHolder.name };
    expect(check(b, processor, invoice)).toHaveProperty("error");
    b = run(b, linkHolder, invoice, true);
    expect(draw(b, "draw-3").attachments?.at(-1)).toMatchObject({ kind: "invoice", name: "Invoice 1042.pdf", documentId: "doc-inv", by: "Cam Builder (contractor)" });
    expect(contractorView(deal(b, "d12"), b.draws, serviceDay(b)).draws.find((item) => item.id === "draw-3")!.invoices).toHaveLength(1);
    expect(attachmentSummary(draw(b, "draw-3").attachments)).toBe("From the contractor: 1 invoice.");
    expect(attachmentSummary([{ id: "a", kind: "receipt", name: "r.pdf", at: "x" }, { id: "b", kind: "invoice", name: "i.pdf", at: "x" }, { id: "c", kind: "invoice", name: "j.pdf", at: "x" }])).toBe("With the request: 1 receipt. From the contractor: 2 invoices.");

    const full = withDraw(b, "draw-3", { attachments: Array.from({ length: ATTACHMENT_RULES.maxInvoices }, (_, index) => ({ id: `i${index}`, kind: "invoice" as const, name: `${index}.pdf`, at: "x" })) });
    expect(check(full, linkHolder, invoice, true)).toEqual({ error: `That draw already has ${ATTACHMENT_RULES.maxInvoices} invoices.` });
    const approved = withDraw(b, "draw-3", { status: "approved", approved: 100_000 });
    expect(check(approved, linkHolder, invoice, true)).toEqual({ error: "Invoices go with a draw that's still being reviewed." });
    // Once approved, the contractor's form is for the approved amount.
    expect(contractorView(deal(approved, "d12"), approved.draws, serviceDay(b)).draws.find((item) => item.id === "draw-3")).toMatchObject({ stage: "approved", waiverAmount: 100_000, takesInvoices: false });
  });

  it("says when a draw was paid and to whom, with the amount only when it was paid to the contractor", () => {
    const b = withLink(demoBook(), "d12");
    const paid = (payee: DrawRequest["payee"]) => contractorView(deal(b, "d12"), withDraw(b, "draw-3", { status: "funded", approved: 100_000, fee: 250, fundedAt: "2026-11-02T15:00:00Z", payee }).draws, serviceDay(b)).draws.find((item) => item.id === "draw-3")!;
    expect(paid("contractor")).toMatchObject({ stage: "released", status: "Released on November 2, 2026, $99,750.00 made out to Notreal Construction (FAKE).", waivers: [], affidavit: null, takesInvoices: false });
    expect(paid("joint").status).toMatch(/and the borrower jointly/);
    expect(paid(undefined).status).toBe("Released on November 2, 2026, paid to the borrower.");
    expect(paid(undefined).status).not.toMatch(/\$/);
  });

  it("tells the team about an invoice, and the contractor about a waiver sent back or a draw paid to it", () => {
    const b = withLink(demoBook(), "d12");
    const invoiced = run(b, linkHolder, { t: "contractorInvoice", drawId: "draw-3", fileName: "inv.pdf", by: linkHolder.name }, true);
    expect(alertsFor(b, invoiced, { t: "contractorInvoice", drawId: "draw-3", fileName: "inv.pdf", by: linkHolder.name })).toEqual([expect.objectContaining({ to: "team", subject: "Invoice from the contractor: LH-DEMO-1012", event: "draw.invoice_received" })]);

    const sent = run(b, linkHolder, waiver("contractor"), true);
    const reject: BookAction = { t: "rejectLienWaiver", drawId: "draw-3", waiverId: draw(sent, "draw-3").waivers!.at(-1)!.id, reason: "It isn't signed.", by: "Pat" };
    const rejected = run(sent, drawAdmin, reject);
    const told = alertsFor(sent, rejected, reject);
    expect(told.map((alert) => alert.to)).toEqual(["borrower", "email"]);
    expect(told[1]).toMatchObject({ email: "cam@builder.test", event: "lien.waiver_rejected" });
    expect(told[1].body).toContain("It isn't signed.");
    expect(told[1].body).not.toContain("http");
    // A waiver the borrower sent isn't the contractor's to hear about, and neither is one after the link is turned off.
    const fromBorrower = run(b, linkHolder, { ...waiver("contractor"), via: undefined } as BookAction, true);
    const reject2: BookAction = { ...reject, waiverId: draw(fromBorrower, "draw-3").waivers!.at(-1)!.id };
    expect(alertsFor(fromBorrower, run(fromBorrower, drawAdmin, reject2), reject2).map((alert) => alert.to)).toEqual(["borrower"]);
    const linkOff = withLink(sent, "d12", { status: "off" });
    expect(alertsFor(linkOff, run(linkOff, drawAdmin, reject), reject).map((alert) => alert.to)).toEqual(["borrower"]);

    const before = withDraw(b, "draw-3", { status: "approved", approved: 100_000 });
    const after = withDraw(b, "draw-3", { status: "funded", approved: 100_000, fundedAt: "2026-11-02T15:00:00Z", payee: "contractor" });
    const released = alertsFor(before, after, { t: "releaseDraw", drawId: "draw-3", payee: "contractor" });
    expect(released.find((alert) => alert.to === "email")).toMatchObject({ email: "cam@builder.test", subject: expect.stringContaining("A draw was released"), event: "draw.released_to_contractor" });
    expect(alertsFor(before, withDraw(after, "draw-3", { payee: "borrower" }), { t: "releaseDraw", drawId: "draw-3", payee: "borrower" }).some((alert) => alert.to === "email")).toBe(false);
  });

  it("is the borrower's and the team's to see, never a partner's or a buyer's", () => {
    const b = demoBook().deals.reduce((book, item) => withLink(book, item.id), demoBook());
    expect(scopeBook(b, person("b-blake", ["BORROWER"])).deals.find((item) => item.id === "d12")?.contractorLink).toMatchObject({ email: "cam@builder.test" });
    for (const viewer of [person("pia", ["PARTNER_LENDER"], "p-a"), person("bella", ["LOAN_BUYER"], "buy-a")]) {
      const seen = scopeBook(b, viewer).deals;
      expect(seen.length).toBeGreaterThan(0);
      for (const item of seen) expect(item.contractorLink).toBeUndefined();
    }
  });

  it("gets its own button in the email", () => {
    expect(buttonFor("https://lendhous.com/contractor/tok")).toBe("Open the draw page");
  });
});
