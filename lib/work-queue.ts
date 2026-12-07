// Each person's queue: the things waiting on the team, one by one, with the loan, how long each has waited against its
// target, and any deadline the law sets. The person's own loans come first, then everything else they could pick up.
import type { Book } from "./book";
import { activeWire, wireVerified } from "./closing";
import { lienReleaseOpen, openExtension, PRE_FUNDING } from "./loan-exits";
import { isMine, needsOfficer } from "./loan-team";
import type { Deal } from "./mockData";
import { firmHeld, latestScreening } from "./ofac";
import { insuranceLapsed, openRenewals } from "./insurance";
import { taxStage, taxTask } from "./property-taxes";
import { dueOf, staleLetter } from "./payoffs";
import { noticeOwed } from "./adverse-action";
import { needsExitAnswer } from "./exit-plans";
import { bonusOf } from "./referrals";
import { budgetBalance, openChanges } from "./budget";
import { brokerStanding, PRIORITY_TIERS } from "./broker-program";
import { openDrawCalls, proceedsToSend, unsettledTransfers } from "./capital-moves";
import { payeeOf } from "./partner-holding";
import { claimDueOn, latestPromise, nextAction, openBankruptcy, promiseState, stageOf } from "./collections";
import { openModification } from "./modifications";
import { askTitle, pendingAsks } from "./late-asks";
import { awaitingReply, covering } from "./replies";
import { openTermChange, settlementHold } from "./term-changes";
import { advancing, noticeStatus, openStop } from "./stop-advance";
import { projectPace } from "./project-pace";
import { needsFollowUp } from "./surveys";
import { answerDueOn } from "./appraisals";

const SERVICED_STATUSES = new Set(SERVICED);
import { clockOf, SLA_TARGETS, type Clock, type Targets } from "./sla";
import { openDefault, SERVICED, servicingDate } from "./servicing";

export type QueueItem = {
  key: string; label: string; href: string;
  deal?: Pick<Deal, "id" | "loanNumber" | "borrowerName" | "address">;
  /** When it started waiting. */
  since?: string;
  /** A deadline the law sets, as a day. */
  due?: string;
  clock?: Clock;
  /** Whose loan it is, when it's someone's. */
  owner?: string;
  mine: boolean;
  /** Lower is more urgent among items with no deadline or clock. */
  priority: number;
  /** A borrower with loans paid as agreed: worked first among items of the same kind (the Rewards page promises it). */
  repeat?: boolean;
  /** The tier of the loan's broker when it's one whose clients go first (lib/broker-program.ts). */
  brokerTier?: string;
};

/** Whether a loan's borrower has earlier LendHous loans paid as agreed, with no late payment pausing it (lib/repeat-borrower.ts). */
export const repeatBorrower = (deal: Pick<Deal, "app">) => Boolean((deal.app.repeat?.loans || deal.app.repeatBorrower) && !deal.app.repeat?.pausedBy);

const tab = (deal: Deal, name?: string) => `/admin/deals/${deal.id}${name ? `?tab=${encodeURIComponent(name)}` : ""}`;
const firstStage = (deal: Deal, statuses: string[]) => (deal.stages ?? []).filter((stage) => statuses.includes(stage.status)).map((stage) => stage.at).sort()[0];
const oldest = (days: (string | undefined)[]) => days.filter((day): day is string => Boolean(day)).sort()[0];

/** Every item waiting on the team today, for the viewer, split into their own loans and the rest, most urgent first. */
export function workQueue(book: Book, viewer: { id: string; email?: string }, now: Date, targets: Targets = SLA_TARGETS, newLeads = 0) {
  const items: QueueItem[] = [];
  const add = (item: Omit<QueueItem, "mine" | "owner" | "deal"> & { deal?: Deal }) => {
    const { deal } = item;
    const repeat = Boolean(deal && repeatBorrower(deal));
    const tier = deal?.brokerId ? tierOf(deal.brokerId) : undefined;
    // Someone covering for a colleague who's away has the colleague's loans as their own until they're back (lib/replies.ts).
    items.push({ ...item, deal: deal && { id: deal.id, loanNumber: deal.loanNumber, borrowerName: deal.borrowerName, address: deal.address }, mine: Boolean(deal && (isMine(deal, viewer) || covering(deal, viewer, book.away, today))), owner: deal?.team?.officer?.name ?? deal?.team?.processor?.name, ...(repeat ? { repeat } : {}), ...(tier ? { brokerTier: tier } : {}), ...(repeat || tier ? { priority: item.priority - 0.5 } : {}) });
  };
  const today = servicingDate(now);
  // Each broker's tier once, not once per item.
  const tiers = new Map<string, string | undefined>();
  const tierOf = (brokerId: string) => {
    if (!tiers.has(brokerId)) { const name = brokerStanding(book.deals, brokerId, today).tier?.name; tiers.set(brokerId, name && PRIORITY_TIERS.has(name) ? name : undefined); }
    return tiers.get(brokerId);
  };
  for (const deal of book.deals) {
    const notice = noticeOwed(deal);
    if (notice) add({ key: `notice:${deal.id}`, label: "Send the decline notice (Reg B)", href: tab(deal), deal, due: notice.dueOn, priority: 0 });
    const screening = latestScreening(deal)?.status;
    if (screening === "review" || screening === "match") add({ key: `ofac:${deal.id}`, label: "Review a possible sanctions match", href: tab(deal, "Score & Flags"), deal, priority: 2 });
    if (activeWire(deal) && !wireVerified(deal) && PRE_FUNDING.includes(deal.status)) add({ key: `wire:${deal.id}`, label: "Verify the wire instructions by phone", href: tab(deal, "Closing"), deal, priority: 3 });
    if (deal.status === "closing" && (deal.fundingApprovers?.length ?? 0) < 2) add({ key: `funding:${deal.id}`, label: "Approve the funding", href: tab(deal), deal, priority: 4 });
    // Collections (lib/collections.ts). While a bankruptcy's automatic stay is on, the only thing to do is the claim.
    const bankruptcy = openBankruptcy(deal);
    if (bankruptcy && !bankruptcy.claimFiledOn) add({ key: `claim:${deal.id}`, label: "File the proof of claim in the bankruptcy", href: tab(deal, "Servicing"), deal, due: claimDueOn(bankruptcy), priority: 2 });
    if (deal.paymentsLate && !bankruptcy) add({ key: `late:${deal.id}`, label: "Payment past due", href: tab(deal, "Servicing"), deal, priority: 5 });
    const stage = stageOf(deal, today);
    const promise = latestPromise(deal);
    if (stage && !bankruptcy && promise && promiseState(deal, promise, today).state === "broken") add({ key: `promise:${deal.id}`, label: "Promise to pay broken: call again", href: tab(deal, "Servicing"), deal, since: promise.dueBy, priority: 5 });
    const notices = deal.notices ?? [];
    if (stage && notices.some((notice) => notice.returned && !notices.some((later) => later.kind === notice.kind && later.sentOn > notice.sentOn))) add({ key: `returned:${deal.id}`, label: "A notice came back: send it another way", href: tab(deal, "Servicing"), deal, priority: 5 });
    if (stage === "default") {
      const next = nextAction(deal, today);
      if (/^(Send the notice|Confirm the notice|Cure period over)/.test(next)) add({ key: `default-step:${deal.id}`, label: next, href: tab(deal, "Servicing"), deal, since: openDefault(deal)?.effectiveOn, priority: 6 });
    }
    if (stage === "foreclosure" && deal.foreclosure?.judgment && !deal.foreclosure.sale) add({ key: `sale:${deal.id}`, label: "Foreclosure sale: record who won", href: tab(deal, "Servicing"), deal, due: deal.foreclosure.judgment.saleOn, priority: 6 });
    else if (stage === "foreclosure" && deal.foreclosure?.sale) add({ key: `title:${deal.id}`, label: deal.foreclosure.sale.winner === "third_party" ? "Record the sale money from the clerk" : "Record the certificate of title", href: tab(deal, "Servicing"), deal, since: deal.foreclosure.sale.on, priority: 8 });
    if (stage === "reo" && !deal.reo?.listed) add({ key: `reo:${deal.id}`, label: "List the bank-owned property for sale", href: tab(deal, "Servicing"), deal, since: deal.reo?.since, priority: 9 });
    const modification = openModification(deal);
    if (modification) add({ key: `modification:${deal.id}`, label: modification.status === "proposed" ? "Decide the loan modification" : "Get the loan modification signed", href: tab(deal, "Servicing"), deal, since: modification.proposedAt, priority: 7 });
    if (insuranceLapsed(deal, today)) add({ key: `insurance:${deal.id}`, label: "Insurance lapsed: get the renewal", href: tab(deal, "Servicing"), deal, priority: 5 });
    // Property taxes (lib/property-taxes.ts). A missing parcel number waits for the run-up to the tax deadline, so every
    // loan from before this doesn't crowd the queue at once.
    const taxes = taxStage(deal, today);
    const season = today.slice(5, 7) >= "02" && today.slice(5, 7) <= "05";
    if (taxes && (taxes !== "no_parcel" || season)) add({ key: `taxes:${deal.id}`, label: taxTask(deal, today)!, href: tab(deal, "Servicing"), deal, priority: taxes === "certificate" ? 4 : taxes === "delinquent" ? 5 : 7 });
    const renewals = openRenewals(deal);
    // Renewals from the borrower, and policies from their insurance agent's link (lib/insurance-agent.ts), before funding too.
    const fromAgent = renewals.filter((item) => item.via === "agent").length;
    if (renewals.length) add({ key: `renewal:${deal.id}`, label: fromAgent === renewals.length ? `Check ${fromAgent === 1 ? "a policy" : `${fromAgent} policies`} from the insurance agent` : `Check ${renewals.length === 1 ? "an insurance renewal" : `${renewals.length} insurance renewals`}`, href: tab(deal, SERVICED_STATUSES.has(deal.status) ? "Servicing" : "Closing"), deal, since: oldest(renewals.map((item) => item.at)), priority: fromAgent && !SERVICED_STATUSES.has(deal.status) ? 6 : 12 });
    if (deal.status === "matured" && !bankruptcy) add({ key: `matured:${deal.id}`, label: "Past maturity", href: tab(deal, "Servicing"), deal, priority: 6 });
    else if (!bankruptcy && needsExitAnswer(deal)) add({ key: `exit:${deal.id}`, label: "Call about the exit plan: no answer yet", href: tab(deal, "Servicing"), deal, priority: 6 });
    const extension = openExtension(deal);
    if (extension) add({ key: `extension:${deal.id}`, label: "Decide the extension request", href: tab(deal, "Servicing"), deal, since: extension.requestedAt, clock: clockOf(extension.requestedAt, now, targets.extensionAnswer), priority: 7 });
    // The no-surprises steps (lib/late-asks.ts, lib/term-changes.ts): late asks for a manager, and a settlement statement that doesn't match.
    for (const ask of pendingAsks(deal)) add({ key: `lateask:${ask.id}`, label: `Approve or turn down a late ask: ${askTitle(ask)}`, href: tab(deal, "Conditions"), deal, since: ask.at, priority: 3 });
    const settlement = settlementHold(deal);
    if (settlement) add({ key: `settlement:${deal.id}`, label: "Settlement statement doesn't match the terms", href: tab(deal, "Closing"), deal, since: deal.settlement?.at, priority: 3 });
    // Florida's stop-advance notice (lib/stop-advance.ts) has a legal deadline; a default with holdback left asks the question.
    const stopNotice = noticeStatus(deal, today);
    if (stopNotice?.missing.length) add({ key: `stopnotice:${deal.id}`, label: `Send the stop-advance notice to ${stopNotice.missing.length === 1 ? stopNotice.missing[0].name : `${stopNotice.missing.length} parties`} (Fla. Stat. 713.3471)`, href: tab(deal, "Servicing"), deal, due: stopNotice.due, priority: 1 });
    else if (openDefault(deal) && advancing(deal) && !openStop(deal)) add({ key: `stopask:${deal.id}`, label: "In default with holdback left: decide whether to stop advances", href: tab(deal, "Servicing"), deal, since: openDefault(deal)!.effectiveOn, priority: 6 });
    // A rehab with no draw in weeks (lib/project-pace.ts).
    const pace = projectPace(deal, book.draws, today);
    if (pace?.state === "stalled") add({ key: `stalled:${deal.id}`, label: `Stalled: no draw asked for in ${pace.quietDays} days`, href: tab(deal, "Servicing"), deal, since: pace.lastActivity, priority: 8 });
    // The appraisal (lib/appraisals.ts): a report past its expected day, and a second look the borrower is waiting on.
    const appraisal = deal.appraisal;
    if (appraisal && !appraisal.delivered && appraisal.ordered.dueOn < today && PRE_FUNDING.includes(deal.status)) add({ key: `appraisal:${deal.id}`, label: `Appraisal report late from ${appraisal.ordered.firm}`, href: tab(deal, "Conditions"), deal, since: appraisal.ordered.dueOn, priority: 7 });
    if (appraisal?.review && !appraisal.review.answer) add({ key: `valuereview:${deal.id}`, label: `Answer a second look at the appraisal, promised by ${new Date(`${answerDueOn(appraisal.review.at.slice(0, 10))}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`, href: tab(deal, "Conditions"), deal, since: appraisal.review.at, priority: 4 });
    // A borrower who scored their experience 6 or less hears from a manager (lib/surveys.ts).
    for (const answer of needsFollowUp(deal)) add({ key: `survey:${deal.id}:${answer.stage}`, label: `Follow up a survey score of ${answer.score} out of 10`, href: tab(deal, "Messages"), deal, since: answer.at, priority: 9 });
    const change = openTermChange(deal);
    if (change) add({ key: `termchange:${deal.id}`, label: "Waiting for the borrower to answer a change to their terms", href: tab(deal, "Numbers & Ratios"), deal, since: change.at, priority: 14 });
    if (lienReleaseOpen(deal)) add({ key: `release:${deal.id}`, label: "Record the mortgage release", href: tab(deal, "Servicing"), deal, priority: 8 });
    if (deal.pricingException?.status === "pending") add({ key: `exception:${deal.id}`, label: "Decide the pricing exception", href: tab(deal, "Term sheet"), deal, since: deal.pricingException.requestedAt, priority: 9 });
    if (book.bids.some((bid) => bid.dealId === deal.id && bid.status === "submitted")) add({ key: `bids:${deal.id}`, label: "Decide the partner bids", href: tab(deal, "Capital Routing"), deal, priority: 10 });
    const submitted = (deal.conditions ?? []).filter((item) => item.status === "submitted");
    if (submitted.length) add({ key: `conditions:${deal.id}`, label: `Review ${submitted.length} condition${submitted.length === 1 ? "" : "s"} sent in`, href: tab(deal, "Conditions"), deal, priority: 12 });
    const docs = deal.docs.filter((doc) => doc.status === "uploaded" || doc.status === "in_review");
    if (docs.length) {
      const since = oldest(docs.map((doc) => doc.uploadedAt));
      add({ key: `docs:${deal.id}`, label: `Review ${docs.length} document${docs.length === 1 ? "" : "s"}`, href: tab(deal, "Documents"), deal, since, clock: since ? clockOf(since, now, targets.docReview) : undefined, priority: 13 });
    }
    if (deal.status === "submitted") {
      const since = firstStage(deal, ["submitted"]);
      add({ key: `new:${deal.id}`, label: "Look at the new application", href: tab(deal), deal, since, clock: since ? clockOf(since, now, targets.firstLook) : undefined, priority: 14 });
    }
    if (deal.status === "underwriting" && !(deal.termSheets ?? []).some((sheet) => sheet.status === "sent")) {
      const since = deal.completed?.at ?? firstStage(deal, ["underwriting"]);
      add({ key: `sheet:${deal.id}`, label: "Build and send the term sheet", href: tab(deal, "Term sheet"), deal, since, clock: since ? clockOf(since, now, targets.termSheet) : undefined, priority: 15 });
    }
    const changes = openChanges(deal);
    if (changes.length) add({ key: `change:${deal.id}`, label: `Decide ${changes.length === 1 ? "a change order" : `${changes.length} change orders`}`, href: tab(deal, "Servicing"), deal, since: oldest(changes.map((item) => item.at)), priority: 11 });
    if (SERVICED_STATUSES.has(deal.status) && (deal.scope?.length ?? 0) > 0 && !budgetBalance(deal).inBalance) add({ key: `balance:${deal.id}`, label: "Out of balance: draws held until the overrun is covered", href: tab(deal, "Servicing"), deal, priority: 8 });
    if (bonusOf(deal).state === "earned") add({ key: `referral:${deal.id}`, label: `Pay ${deal.friendReferral!.referrerName}'s referral bonus`, href: tab(deal, "Capital Routing"), deal, since: firstStage(deal, ["funded"]) ?? deal.closingDate, priority: 19 });
    if (needsOfficer(deal)) add({ key: `officer:${deal.id}`, label: "Needs a loan officer", href: tab(deal), deal, priority: 16 });
  }
  // Borrowers and brokers waiting on an answer, against the reply time they were promised (lib/replies.ts).
  for (const deal of book.deals) {
    const waiting = awaitingReply(book.messages, deal.id, deal.replyHandled?.at);
    if (waiting) add({ key: `reply:${deal.id}`, label: `Reply to ${waiting.from}'s message`, href: tab(deal, "Messages"), deal, since: waiting.since, clock: clockOf(waiting.since, now, targets.reply), priority: 6 });
  }
  for (const payoff of book.payoffs) {
    const deal = book.deals.find((item) => item.id === payoff.dealId);
    if (!deal) continue;
    if (payoff.status === "requested") add({ key: `payoff:${payoff.id}`, label: "Send the payoff letter", href: "/admin/servicing", deal, due: dueOf(payoff), priority: 1 });
    else if (payoff.status === "sent" && staleLetter(deal, payoff, today)) add({ key: `payoff:${payoff.id}`, label: "Correct the payoff letter: its figures moved", href: "/admin/servicing", deal, priority: 1 });
  }
  for (const draw of book.draws) {
    const deal = book.deals.find((item) => item.id === draw.dealId);
    if (!deal || draw.status === "funded" || draw.status === "rejected") continue;
    const deciding = draw.status !== "approved";
    add({ key: `draw:${draw.id}`, label: deciding ? "Decide the draw request" : "Release the approved draw", href: "/admin/draws", deal, since: draw.requestedAt, clock: deciding ? clockOf(draw.requestedAt, now, targets.drawDecision) : undefined, priority: 11 });
  }
  // The capital side's loose ends (lib/capital-moves.ts): payoff money owed to partners, share transfers to settle, and
  // partners' shares of released draws still to come in. The partner's own deadline is in the label, not a legal one.
  for (const { partner, proceeds } of proceedsToSend(book.partners)) {
    const deal = book.deals.find((item) => item.id === proceeds.dealId);
    const custodian = payeeOf(partner)?.custodian;
    add({ key: `proceeds:${proceeds.id}`, label: `Send ${partner.name} its payoff money ($${proceeds.toSend.toLocaleString("en-US", { maximumFractionDigits: 2 })})${custodian ? `, to its IRA's custodian, ${custodian}` : ""}`, href: "/admin/capital", deal, since: proceeds.on, priority: 9 });
  }
  for (const { deal, transfer } of unsettledTransfers(book.deals)) add({ key: `transfer:${transfer.id}`, label: "Settle the share that moved", href: tab(deal, "Capital Routing"), deal, since: transfer.on, priority: 9 });
  for (const deal of book.deals) {
    for (const call of openDrawCalls(deal)) {
      const partner = book.partners.find((item) => item.id === call.partnerId)?.name ?? "A partner";
      add({ key: `drawcall:${call.id}`, label: call.sent ? `Confirm ${partner}'s draw share arrived` : `${partner}'s draw share is due ${call.dueOn < today ? "and late" : `by ${call.dueOn.slice(5).replace("-", "/")}`}`, href: "/admin/capital", deal, since: call.calledOn, priority: call.dueOn < today && !call.sent ? 4 : 10 });
    }
  }
  // Partner lenders, loan buyers and brokerages with a possible sanctions match: nothing moves with them until it's reviewed.
  for (const [kind, firms, href] of [["partner", book.partners, "/admin/partners"], ["buyer", book.buyers, "/admin/partners"], ["broker", book.brokers, "/admin/brokers"]] as const) {
    for (const firm of firms) if (firmHeld(firm)) items.push({ key: `ofac-${kind}:${firm.id}`, label: `Review a possible sanctions match: ${firm.name}`, href, mine: false, priority: 2 });
  }
  if (newLeads) items.push({ key: "leads", label: `Answer ${newLeads} quote request${newLeads === 1 ? "" : "s"}`, href: "/admin/leads", mine: false, priority: 17 });
  const offers = book.offers.filter((offer) => offer.status === "submitted").length;
  if (offers) items.push({ key: "offers", label: `Decide ${offers} offer${offers === 1 ? "" : "s"} on loans for sale`, href: "/admin/loan-sales", mine: false, priority: 18 });
  const ranked = items.sort(byUrgency);
  return { mine: ranked.filter((item) => item.mine), team: ranked.filter((item) => !item.mine) };
}

const CLOCK_RANK = { red: 0, amber: 1, ok: 2 } as const;
/** Legal deadlines first, soonest first; then clocks past their target, then nearly there; then by kind; then oldest. */
export function byUrgency(a: QueueItem, b: QueueItem) {
  if (a.due || b.due) return !a.due ? 1 : !b.due ? -1 : a.due.localeCompare(b.due) || a.priority - b.priority;
  const clock = (item: QueueItem) => (item.clock ? CLOCK_RANK[item.clock.state] : 2);
  return clock(a) - clock(b) || a.priority - b.priority || (a.since ?? "9").localeCompare(b.since ?? "9");
}

/** Items past their target, as lines for the owners' morning email: what, which loan, and whose. */
export function pastTarget(book: Book, now: Date, targets: Targets = SLA_TARGETS) {
  const { mine, team } = workQueue(book, { id: "" }, now, targets);
  return [...mine, ...team].filter((item) => item.clock?.state === "red").map((item) => `${item.label} · ${item.deal?.loanNumber ?? ""} · ${item.owner ?? "no one assigned"} · ${item.clock!.text}`);
}
