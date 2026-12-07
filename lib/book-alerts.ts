// Who hears about what. Competitors' borrowers get told when their loan moves; so do these, and so does the team.
// Only names the loan number and what happened: details stay behind sign-in.
import { payeeEmail } from "./draw-payee";
import { brokerMilestones } from "./broker-milestones";
import { serviceDay, type Book, type BookAction } from "@/lib/book";
import { notify, notifyTeam } from "@/lib/email";
import { TEAM_ROLE_LABEL, teamEmails } from "@/lib/loan-team";
import { evaluate } from "@/lib/engine";
import type { Deal } from "@/lib/mockData";
import { currentPricing } from "@/lib/pricing-versions";
import { DEFAULT_KINDS, maturityAfter, WITHDRAW_REASONS } from "@/lib/loan-exits";
import { latestSheet } from "@/lib/term-sheets";
import { policiesOf, policyWord } from "@/lib/insurance";
import { bonusOf, PAY_WITHIN_BUSINESS_DAYS } from "@/lib/referrals";
import { budgetBalance } from "@/lib/budget";
import { FLOOD_CONDITION } from "@/lib/flood-zones";
import { currentBids, ROLLOVER, rolloverOf } from "@/lib/capital-moves";
import { afterCheck, exposureLines } from "@/lib/storms";
import { dueOf, fromThirdParty, letterChanges, receivedOf, requesterLine, staleLetter } from "@/lib/payoffs";
import { prisma } from "@/lib/prisma";
import { addDays, defaultInterestFrom, defaultRateOf, ledger, maturityOf, SERVICED, servicingTermsOf } from "@/lib/servicing";
import { BANKRUPTCY_ENDS, COLLECTIONS, inBankruptcy, PAUSED_IN_BANKRUPTCY } from "@/lib/collections";
import { modificationWords } from "@/lib/modifications";
import { toSend } from "@/lib/draw-review";
import { askTitle } from "@/lib/late-asks";
import { moveLine, partyLabel } from "@/lib/closing-moves";
import { settlementLines, termValue } from "@/lib/term-changes";
import { coverEmails } from "@/lib/replies";
import { clause, noticeDueOn, STOP_REASONS, stopRecipients } from "@/lib/stop-advance";
import { paceWords, projectPace } from "@/lib/project-pace";
import { LOW_SCORE } from "@/lib/surveys";
import { answerDueOn, belowPlan, currentValues, loanAt } from "@/lib/appraisals";
import { failedChecks } from "@/lib/insurance-agent";
import { payeeChanged, payeeOf } from "@/lib/partner-holding";

const origin = () => (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

/** "email" is someone with no account here, like a title company that asked for a payoff letter. */
type Alert = { to: "team" | "borrower" | "broker" | "partner" | "buyer" | "email" | "user"; dealId?: string; firmId?: string; email?: string; userId?: string; subject: string; body: string; event: string };

/** The partner lenders and loan buyers who hold part of a loan, from who it's allocated to. */
const holdersOf = (deal?: Deal) => (deal?.allocations ?? []).flatMap((item): Pick<Alert, "to" | "firmId">[] => (item.sourceId.startsWith("partner:") ? [{ to: "partner", firmId: item.sourceId.slice(8) }] : item.sourceId.startsWith("buyer:") ? [{ to: "buyer", firmId: item.sourceId.slice(6) }] : []));

const dollars = (amount: number) => `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** What the nightly check found on one loan: payments that just went late, 30 and 90 days past due, maturity coming or passed. */
function servicingAlerts(before: Deal, after: Deal): Alert[] {
  const was = ledger(before); const now = ledger(after);
  const alerts: Alert[] = [];
  const both = (subject: string, body: string, event: string, team = body) => alerts.push({ to: "borrower", dealId: after.id, subject, body, event }, { to: "team", subject, body: `${after.borrowerName}: ${team}`, event });
  const wasLate = new Set(was.rows.filter((row) => row.late).map((row) => row.due));
  for (const row of now.rows.filter((item) => item.status === "late" && !wasLate.has(item.due))) {
    const fee = row.fee ? ` A late fee of ${dollars(row.fee)} has been added.` : "";
    both(`Payment late: ${after.loanNumber}`, `The payment of ${dollars(row.amount)} due ${longDate(row.due)} hasn't arrived.${fee} To bring the loan current, pay ${dollars(now.amountDue)}. If you've already sent it, contact your LendHous servicing team.`, "payment.late", `the payment of ${dollars(row.amount)} due ${longDate(row.due)} is late. ${dollars(now.amountDue)} is past due.`);
  }
  const { delinquentDays, defaultNoticeDays } = servicingTermsOf(after);
  if (was.daysPastDue < delinquentDays && now.daysPastDue >= delinquentDays) both(`${delinquentDays} days past due: ${after.loanNumber}`, `Your loan is ${now.daysPastDue} days past due. ${dollars(now.amountDue)} brings it current. Please pay it now or call us to talk about it.`, "loan.delinquent", `the loan is ${now.daysPastDue} days past due, ${dollars(now.amountDue)} owed.`);
  if (was.daysPastDue < defaultNoticeDays && now.daysPastDue >= defaultNoticeDays) alerts.push({ to: "team", subject: `${defaultNoticeDays} days past due: ${after.loanNumber}`, body: `${after.borrowerName}'s loan is ${now.daysPastDue} days past due. Decide whether to send a notice of default; talk to counsel first.`, event: "loan.default_review" });
  // The exit plan question: on its own, or added to a maturity notice going out the same night.
  const askedNow = (after.exitAsked ?? []).filter((days) => !(before.exitAsked ?? []).includes(days));
  const planLink = `Tell us how you'll pay it off, so we can help in time: ${origin()}/admin/borrower/${after.id}#exit-plan`;
  const notice = (after.maturityNotices ?? []).filter((days) => !(before.maturityNotices ?? []).includes(days));
  if (askedNow.length && !notice.length && !now.matured) alerts.push({ to: "borrower", dealId: after.id, subject: `How will you pay off ${after.loanNumber}?`, body: `Your loan matures in ${now.daysToMaturity} days, on ${longDate(now.maturity)}. Are you selling, refinancing (LendHous makes rental loans too), asking for an extension, or paying it off another way? ${planLink}`, event: "exit.asked" });
  if (notice.length && !now.matured) both(`Your loan matures ${longDate(now.maturity)}: ${after.loanNumber}`, `Your loan matures in ${now.daysToMaturity} days, on ${longDate(now.maturity)}. Plan to pay it off by then: you can ask for a payoff statement on your loan page. If you need more time, talk to us before it matures.${askedNow.length ? ` ${planLink}` : ""}`, "loan.maturity_notice", `the loan matures in ${now.daysToMaturity} days, on ${longDate(now.maturity)}.`);
  if (after.status === "matured" && before.status !== "matured") both(`Your loan has matured: ${after.loanNumber}`, `Your loan matured on ${longDate(now.maturity)} and the full balance is now due. From then, interest runs at the default rate of ${defaultRateOf(after).toFixed(2)}%. Sign in to ask for a payoff statement.`, "loan.matured", `the loan matured on ${longDate(now.maturity)} and hasn't been paid off.`);
  return alerts;
}

/**
 * A payoff letter whose figures this change moved: a payment, a reversal, a waived fee, a draw, a default. LendHous is
 * held to a letter it sent, and a correction only takes its place if it reaches them a business day before they pay,
 * so the team hears straight away.
 */
function staleLetterAlerts(before: Book, after: Book): Alert[] {
  const today = serviceDay(after);
  return after.payoffs.flatMap((payoff) => {
    const deal = after.deals.find((item) => item.id === payoff.dealId);
    const prior = before.deals.find((item) => item.id === payoff.dealId);
    const was = before.payoffs.find((item) => item.id === payoff.id);
    if (!deal || !prior || !was || (deal === prior && was === payoff)) return [];
    const stale = staleLetter(deal, payoff, today);
    if (!stale || staleLetter(prior, was, today)) return [];
    return [{ to: "team" as const, subject: `Payoff letter out of date: ${deal.loanNumber}`, body: `Letter ${stale.letter.number} to ${requesterLine(payoff)} says ${dollars(stale.letter.total)} through ${longDate(stale.letter.goodThrough)}; it's now ${dollars(stale.now.total)} (${letterChanges(stale.letter, stale.now).join("; ")}). Send a corrected letter from the loan's Servicing tab today. It only replaces the old one if they get it by 3 p.m. their time at least one business day before they pay.`, event: "payoff.stale" }];
  });
}

/** The alerts one action causes. Pure, so it can be tested. */
export function alertsFor(before: Book, after: Book, action: BookAction): Alert[] {
  // Every step of a brokered loan reaches its broker, whichever change made it (lib/broker-milestones.ts).
  const milestones = brokerMilestones(before, after).map((item): Alert => ({ to: "broker", ...item }));
  const all = [...actionAlerts(before, after, action), ...staleLetterAlerts(before, after), ...referralAlerts(before, after), ...milestones];
  // The automatic stay: nothing that asks a borrower in bankruptcy to pay goes to them or their broker (lib/collections.ts).
  const stayed = (alert: Alert) => (alert.to === "borrower" || alert.to === "broker") && PAUSED_IN_BANKRUPTCY.has(alert.event) && inBankruptcy(after.deals.find((deal) => deal.id === alert.dealId) ?? {});
  return all.filter((alert) => !stayed(alert));
}

/**
 * A referred friend's loan funding earns the borrower who referred them their bonus, and recording it paid tells them it's
 * on its way. The referrer hears nothing else about the friend's loan.
 */
function referralAlerts(before: Book, after: Book): Alert[] {
  return after.deals.flatMap((deal): Alert[] => {
    const was = before.deals.find((item) => item.id === deal.id);
    const referral = deal.friendReferral;
    if (!was || !referral) return [];
    const amount = dollars(bonusOf(deal).amount);
    if (bonusOf(was).state === "expected" && bonusOf(deal).state === "earned") return [
      { to: "user", userId: referral.referrerId, subject: "You've earned a LendHous referral bonus", body: `A friend you referred to LendHous has closed their loan, so you've earned your ${amount} referral bonus. We'll send it within ${PAY_WITHIN_BUSINESS_DAYS} business days and email you when it's on its way. Thank you for sending them our way.`, event: "referral.earned" },
      { to: "team", dealId: deal.id, subject: `Referral bonus to pay: ${deal.loanNumber}`, body: `${deal.loanNumber} funded, so ${referral.referrerName} has earned the ${amount} referral bonus for referring ${deal.borrowerName}. Record it on the loan's Capital Routing tab once it's sent.`, event: "referral.earned" },
    ];
    if (!was.friendReferral?.paid && referral.paid) return [{ to: "user", userId: referral.referrerId, subject: "Your LendHous referral bonus is on its way", body: `We sent your ${dollars(referral.paid.amount)} referral bonus on ${longDate(referral.paid.on)}${referral.paid.reference ? ` (${referral.paid.reference})` : ""}. Thank you for the referral.`, event: "referral.paid" }];
    return [];
  });
}

function actionAlerts(before: Book, after: Book, action: BookAction): Alert[] {
  const loan = (dealId?: string) => after.deals.find((deal) => deal.id === dealId);
  const number = (dealId?: string) => loan(dealId)?.loanNumber ?? "your loan";
  switch (action.t) {
    case "postInvestorUpdate": case "setWorkout": {
      // Only the partners and buyers who hold the loan hear about it.
      const deal = loan(action.dealId);
      if (!deal) return [];
      const text = action.t === "postInvestorUpdate" ? action.text.trim() : action.on ? `The loan is in a workout: ${action.note.trim()}` : `The workout ended: ${action.note.trim()}`;
      return holdersOf(deal).map((holder): Alert => ({ ...holder, subject: `Update on ${deal.loanNumber}`, body: `${deal.loanNumber}, the ${deal.app.product === "dscr" ? "rental" : "loan"} on ${deal.city}: ${text}`, event: "investor.update" }));
    }
    case "requestChangeOrder": {
      const deal = loan(action.dealId);
      const order = deal?.changeOrders?.find((item) => item.id === action.orderId);
      if (!deal || !order || order.byTeam) return [];
      const line = (id: string) => deal.scope?.find((item) => item.id === id)?.division ?? "a line";
      return [{ to: "team", dealId: deal.id, subject: `Change order to decide: ${deal.loanNumber}`, body: `${deal.borrowerName} asks to move ${dollars(order.amount)} from ${line(order.from)} to ${order.to === "new" ? `a new line, ${order.newDivision}` : line(order.to)}: ${order.reason}${order.arv ? ` New after-repair value: ${dollars(order.arv)}.` : ""} Decide it on the loan's Servicing tab.`, event: "budget.change_requested" }];
    }
    case "decideChangeOrder": {
      const deal = loan(action.dealId);
      const order = deal?.changeOrders?.find((item) => item.id === action.orderId);
      if (!deal || !order || order.status === "requested") return [];
      return [{ to: "borrower", dealId: deal.id, subject: `Your change order was ${order.status === "approved" ? "approved" : "declined"}: ${deal.loanNumber}`, body: order.status === "approved" ? `Your budget now has ${dollars(order.amount)} moved to ${order.newDivision ?? deal.scope?.find((item) => item.id === order.to)?.division ?? "the line you asked for"}. Draws against it can go ahead.${order.decided?.note ? ` ${order.decided.note}` : ""}` : `We couldn't move the money as asked: ${order.decided?.note ?? ""}`, event: `budget.change_${order.status}` }];
    }
    case "recordOverrun": {
      const deal = loan(action.dealId);
      const balance = deal ? budgetBalance(deal) : null;
      return deal && balance && !balance.inBalance ? [{ to: "borrower", dealId: deal.id, subject: `Your loan's budget is short: ${deal.loanNumber}`, body: `The inspection found the work will cost ${dollars(action.amount)} more than budgeted: ${action.note.trim()} That leaves the loan out of balance by ${dollars(balance.shortfall)}, so draws are on hold until it's covered. Pay the contractor the difference yourself and send us the receipt, or ask to move money from another line on your loan page.`, event: "budget.out_of_balance" }, { to: "team", dealId: deal.id, subject: `Out of balance: ${deal.loanNumber}`, body: `${deal.borrowerName}'s loan is out of balance by ${dollars(balance.shortfall)} after an overrun of ${dollars(action.amount)} was recorded. Draws are held until it's covered.`, event: "budget.out_of_balance" }] : [];
    }
    case "assignLoanTeam": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const label = TEAM_ROLE_LABEL[action.role].toLowerCase();
      // Nobody needs an email about taking a loan themselves.
      return deal && action.member && action.member.name !== action.by ? [{ to: "email", email: action.member.email, subject: `You're the ${label} on ${deal.loanNumber}`, body: `${action.by} made you the ${label} on ${deal.loanNumber}: ${deal.borrowerName}, ${deal.address}, ${deal.city}. It's under "Mine" in the pipeline.`, event: "loan.assigned" }] : [];
    }
    case "submitApp": {
      const deal = after.deals.find((item) => !before.deals.some((old) => old.id === item.id));
      if (!deal) return [];
      const submitted: Alert = { to: "team", subject: `New application: ${deal.loanNumber}`, body: `${deal.borrowerName} applied for a loan on ${deal.address}, ${deal.city}.`, event: "loan.submitted" };
      // A client a broker referred who comes back on their own is still the broker's, and the broker hears so.
      return deal.referredBy && !action.client?.brokerId ? [submitted, { to: "broker", dealId: deal.id, subject: `Your client applied with LendHous: ${deal.loanNumber}`, body: `${deal.borrowerName}, whom you referred on ${longDate(deal.referredBy.on)}, applied with LendHous directly for a loan on ${deal.address}, ${deal.city}. Under your broker agreement the loan is yours: it's on your deals page, and your fee is set before the term sheet goes out.`, event: "broker.client_direct" }] : [submitted];
    }
    case "advanceLoan": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      // Starting conditions adds the standard ones: the borrower hears what's theirs to send.
      if (deal.status === "conditions") {
        const prior = before.deals.find((item) => item.id === deal.id);
        const mine = (deal.conditions ?? []).filter((item) => item.owner === "borrower" && !prior?.conditions?.some((old) => old.id === item.id));
        if (!mine.length) return [];
        const body = `To get to closing we need: ${mine.map((item) => item.title).join("; ")}. Sign in to see what each one needs and send it.`;
        return [{ to: "borrower", dealId: deal.id, subject: `What we need to close: ${deal.loanNumber}`, body, event: "condition.added" }, { to: "broker", dealId: deal.id, subject: `What we need to close your client's loan: ${deal.loanNumber}`, body, event: "condition.added" }];
      }
      const told: Partial<Record<string, string>> = { clear_to_close: "Your loan is clear to close.", funded: "Your loan has funded." };
      const body = told[deal.status];
      return body ? [{ to: "borrower", dealId: deal.id, subject: `Update on ${deal.loanNumber}`, body, event: `loan.${deal.status}` }, { to: "broker", dealId: deal.id, subject: `Update on ${deal.loanNumber}`, body: body.replace("Your", "Your client's"), event: `loan.${deal.status}` }] : [];
    }
    case "recordReasonsRequest": {
      const deal = loan(action.dealId);
      const request = deal?.adverseAction?.request;
      return deal && request ? [{ to: "team", subject: `Decline reasons requested: ${deal.loanNumber}`, body: `${deal.borrowerName} asked in writing for the reasons their application was declined. The statement of reasons is due by ${longDate(request.dueOn)} (12 CFR 1002.9(a)(3)(ii)).`, event: "adverse_action.requested" }] : [];
    }
    case "recordAdverseNotice": {
      const deal = loan(action.dealId);
      return deal && action.result === "failed" ? [{ to: "team", subject: `Decline letter not delivered: ${deal.loanNumber}`, body: `The ${action.kind === "notice" ? "notice of action" : "statement of reasons"} to ${deal.borrowerName} couldn't be emailed. Download it from the loan's page and mail it today.`, event: "adverse_action.undelivered" }] : [];
    }
    case "addNoticeToOwner": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "borrower", dealId: deal.id, subject: `Notice to owner received: ${deal.loanNumber}`, body: `${action.lienor.trim()} served a notice to owner on your project, so each draw from now on needs their lien waiver as well as your contractor's. Make sure your contractor pays them.`, event: "lien.notice_to_owner" }] : [];
    }
    case "lienWaiverReceived": case "affidavitReceived": {
      const draw = after.draws.find((item) => item.id === action.drawId);
      const deal = draw && loan(draw.dealId);
      if (!deal) return [];
      const what = action.t === "affidavitReceived" ? "the contractor's final payment affidavit" : `a ${action.kind} lien waiver from ${draw.waivers?.at(-1)?.party ?? "a lienor"}`;
      return [{ to: "team", subject: `Draw paperwork received: ${deal.loanNumber}`, body: `${action.by} sent ${what}. Check it against the statutory form on the Draws page.`, event: "lien.waiver_received" }];
    }
    case "contractorInvoice": {
      const draw = after.draws.find((item) => item.id === action.drawId);
      const deal = draw && loan(draw.dealId);
      return deal ? [{ to: "team", subject: `Invoice from the contractor: ${deal.loanNumber}`, body: `${action.by} sent an invoice for the draw asked for on ${longDate(draw.requestedAt.slice(0, 10))}. It's on the draw's card on the Draws page.`, event: "draw.invoice_received" }] : [];
    }
    case "rejectLienWaiver": {
      const draw = after.draws.find((item) => item.id === action.drawId);
      const waiver = draw?.waivers?.find((item) => item.id === action.waiverId);
      const deal = draw && loan(draw.dealId);
      if (!deal || !waiver) return [];
      // One the contractor sent through its link goes back to the contractor too, at the address the link went to.
      const link = waiver.via === "contractor" && deal.contractorLink?.status === "open" ? deal.contractorLink : undefined;
      const contractor: Alert[] = link ? [{ to: "email", email: link.email, subject: `A lien waiver needs another look: ${deal.address}`, body: `Hello ${link.sentTo},\n\nLendHous couldn't accept the ${waiver.kind} lien waiver from ${waiver.party} for the draw at ${deal.address}, ${deal.city}: ${action.reason.trim()}\n\nIt has to be on Florida's statutory form (Fla. Stat. 713.20). The page LendHous sent you has the form filled in for this draw; please send a new one from there.`, event: "lien.waiver_rejected" }] : [];
      return [{ to: "borrower", dealId: deal.id, subject: `A lien waiver needs another look: ${deal.loanNumber}`, body: `The ${waiver.kind} lien waiver from ${waiver.party} wasn't accepted: ${action.reason.trim()} It has to be on Florida's statutory form (Fla. Stat. 713.20). Please send a new one.`, event: "lien.waiver_rejected" }, ...contractor];
    }
    case "overrideDrawHolds": {
      const draw = after.draws.find((item) => item.id === action.drawId);
      const deal = draw && loan(draw.dealId);
      return deal && draw?.override ? [{ to: "team", subject: `Draw cleared past its holds: ${deal.loanNumber}`, body: `${action.by} cleared the draw to be released despite: ${draw.override.holds.join(" ")} Why: ${draw.override.reason}`, event: "lien.override" }] : [];
    }
    case "checkTaxes": {
      // One step reached per loan tonight (lib/property-taxes.ts): the borrower is asked to pay or send the receipt, and the team gets one list.
      const reached = after.deals.flatMap((deal) => {
        const added = (deal.taxes?.reminded ?? []).filter((key) => !before.deals.find((item) => item.id === deal.id)?.taxes?.reminded?.includes(key));
        return added.map((key) => ({ deal, year: key.split(":")[0], stage: key.split(":")[1] }));
      });
      if (!reached.length) return [];
      const told: Record<string, (year: string) => string> = {
        due_soon: (year) => `Your ${year} property taxes on the property securing your loan are due by March 31, and delinquent on April 1. If they're paid, please send us the receipt; if not, please pay them by then.`,
        delinquent: (year) => `Our records show the ${year} property taxes on the property securing your loan haven't been paid, and they were due by March 31. Unpaid Florida taxes lead to a tax certificate being sold on the property by June 1. Please pay them now and send us the receipt.`,
        certificate: (year) => `The ${year} property taxes on the property securing your loan are still unpaid, and a tax certificate is sold or about to be sold on it. Please call your LendHous team today.`,
      };
      return [
        ...reached.map(({ deal, year, stage }): Alert => ({ to: "borrower", dealId: deal.id, subject: `Property taxes: ${deal.loanNumber}`, body: told[stage]?.(year) ?? "", event: `taxes.${stage}` })),
        { to: "team", subject: `Property taxes to check: ${reached.length}`, body: `${reached.map(({ deal, year, stage }) => `${deal.loanNumber} (${deal.address}): ${year} taxes ${stage === "due_soon" ? "due by March 31" : stage === "delinquent" ? "delinquent" : "tax certificate sold or due"}`).join("\n")}\n\nCheck each on the county tax collector's site and record it on the loan's Servicing tab.`, event: "taxes.check" },
      ];
    }
    case "checkInsurance":
      return after.deals.flatMap((deal): Alert[] => {
        const was = before.deals.find((item) => item.id === deal.id);
        if (!was) return [];
        return policiesOf(deal).flatMap((now): Alert[] => {
          const prior = policiesOf(was).find((item) => item.kind === now.kind);
          const kind = policyWord(now.kind);
          if (now.lapseNoticeOn && !prior?.lapseNoticeOn) return [{ to: "borrower", dealId: deal.id, subject: `Your insurance has lapsed: ${deal.loanNumber}`, body: `The ${kind} policy on ${deal.address}, ${deal.city} ended on ${longDate(now.expiresOn)}. The property has to stay insured under your loan, and no draws can be released until we have the renewal. Send it from your loan page now.`, event: "insurance.lapsed" }, { to: "team", subject: `Insurance lapsed: ${deal.loanNumber}`, body: `${deal.borrowerName}'s ${kind} policy on ${deal.address}, ${deal.city} ended on ${longDate(now.expiresOn)}. Draws are held. Chase the renewal today.`, event: "insurance.lapsed" }];
          if (now.remindedOn && !prior?.remindedOn) return [{ to: "borrower", dealId: deal.id, subject: `Your insurance renews soon: ${deal.loanNumber}`, body: `The ${kind} policy on ${deal.address}, ${deal.city} ends on ${longDate(now.expiresOn)}. Please send the renewal from your loan page before then, naming LendHous as mortgagee; draws can't be released on a lapsed policy.`, event: "insurance.expiring" }, { to: "team", subject: `Insurance ending soon: ${deal.loanNumber}`, body: `${deal.borrowerName}'s ${kind} policy on ${deal.address}, ${deal.city} ends on ${longDate(now.expiresOn)}.`, event: "insurance.expiring" }];
          return [];
        });
      });
    case "insuranceRenewal": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "team", dealId: deal.id, subject: `Insurance renewal to check: ${deal.loanNumber}`, body: `${action.by} sent the renewed ${policyWord(action.kind)} policy, to ${longDate(action.expiresOn)}. Check it names LendHous as mortgagee and covers enough, then accept it on the loan's Servicing tab.`, event: "insurance.renewal_sent" }] : [];
    }
    case "decideRenewal": {
      const deal = loan(action.dealId);
      const renewal = deal?.insurance?.renewals?.find((item) => item.id === action.renewalId);
      if (!deal || !renewal) return [];
      return action.accept ? [{ to: "borrower", dealId: deal.id, subject: `Insurance renewal accepted: ${deal.loanNumber}`, body: `Thank you. The ${policyWord(renewal.kind)} policy is on file through ${longDate(renewal.expiresOn)}.`, event: "insurance.renewal_accepted" }] : [{ to: "borrower", dealId: deal.id, subject: `Your insurance renewal needs another look: ${deal.loanNumber}`, body: `We couldn't accept the ${policyWord(renewal.kind)} policy you sent: ${action.note.trim().replace(/\.$/, "")}. Please send a corrected one from your loan page.`, event: "insurance.renewal_returned" }];
    }
    case "addCondition": case "addDocRequest": case "decideLateAsk": {
      const deal = loan(action.dealId);
      const was = before.deals.find((old) => old.id === action.dealId);
      if (!deal || !was) return [];
      // A late ask that waits for a manager tells the team, not the borrower (lib/late-asks.ts).
      const waiting = deal.lateAsks?.find((item) => item.status === "pending" && !was.lateAsks?.some((old) => old.id === item.id));
      if (waiting) return [{ to: "team", dealId: deal.id, subject: `A late ask needs a manager: ${deal.loanNumber}`, body: `${waiting.by} asked for "${askTitle(waiting)}" close to closing: ${waiting.reason} Approve it or turn it down on the loan's Conditions tab.`, event: "condition.late_ask" }];
      if (action.t === "decideLateAsk" && !action.approve) {
        const ask = deal.lateAsks?.find((item) => item.id === action.askId);
        return ask ? [{ to: "team", dealId: deal.id, subject: `Late ask turned down: ${deal.loanNumber}`, body: `${action.by} turned down "${askTitle(ask)}", asked for by ${ask.by}: ${action.note.trim()}`, event: "condition.late_ask" }] : [];
      }
      const why = (asked?: { reason: string; late: boolean }) => (asked?.reason ? ` ${asked.late ? "Why we're asking this close to closing" : "Why we're asking again"}: ${asked.reason}` : "");
      const condition = deal.conditions?.find((item) => !was.conditions?.some((prior) => prior.id === item.id));
      if (condition) {
        if (condition.owner !== "borrower") return [];
        const body = `We need one more thing for your loan: ${condition.title}.${condition.detail ? ` ${condition.detail}` : ""}${condition.dueOn ? ` Please send it by ${longDate(condition.dueOn)}.` : ""}${why(condition.asked)} Sign in to send it.`;
        return [{ to: "borrower", dealId: deal.id, subject: `We need something for your loan: ${deal.loanNumber}`, body, event: "condition.added" }, { to: "broker", dealId: deal.id, subject: `We need something for your client's loan: ${deal.loanNumber}`, body, event: "condition.added" }];
      }
      const doc = deal.docs.find((item) => !was.docs.some((prior) => prior.id === item.id));
      return doc ? [{ to: "borrower", dealId: deal.id, subject: `We need a document: ${deal.loanNumber}`, body: `Please upload: ${doc.name}.${why(doc.asked)}`, event: "doc.requested" }] : [];
    }
    case "proposeTermChange": {
      const deal = loan(action.dealId);
      const change = deal?.termChanges?.find((item) => item.id === action.changeId);
      if (!deal || !change) return [];
      const lines = change.lines.map((line) => `${line.label}: ${termValue(line.key, line.before)} → ${termValue(line.key, line.after)}`).join("\n");
      const body = `LendHous asks to change the terms you accepted on ${deal.loanNumber}. Why: ${change.reason}\n\n${lines}\n\nNothing changes unless you agree. Sign in to agree or say no.`;
      return [{ to: "borrower", dealId: deal.id, subject: `A change to your loan's terms: ${deal.loanNumber}`, body, event: "loan.terms_change" }, { to: "broker", dealId: deal.id, subject: `A change to your client's terms: ${deal.loanNumber}`, body: body.replace("the terms you accepted", "the terms your client accepted").replace("unless you agree. Sign in to agree or say no.", "unless your client agrees."), event: "loan.terms_change" }];
    }
    case "answerTermChange": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const what = action.agree ? `${action.signedName.trim()} agreed to the change to the terms. The new numbers are in.` : `The borrower turned down the change to the terms${action.note.trim() ? `: ${action.note.trim()}` : "."} The numbers stay as they were.`;
      return [{ to: "team", dealId: deal.id, subject: `Change to the terms ${action.agree ? "agreed" : "turned down"}: ${deal.loanNumber}`, body: what, event: "loan.terms_change" }, { to: "broker", dealId: deal.id, subject: `Change to your client's terms ${action.agree ? "agreed" : "turned down"}: ${deal.loanNumber}`, body: what, event: "loan.terms_change" }];
    }
    case "withdrawTermChange":
      return [{ to: "borrower", dealId: action.dealId, subject: `Change to your terms withdrawn: ${number(action.dealId)}`, body: "LendHous withdrew the change it asked you to agree to. Your terms stay as you accepted them.", event: "loan.terms_change" }];
    case "saveSettlement": {
      const deal = loan(action.dealId);
      const off = deal ? settlementLines(deal).filter((line) => line.off) : [];
      if (!deal || !off.length) return [];
      return [{ to: "team", dealId: deal.id, subject: `Settlement statement doesn't match the terms: ${deal.loanNumber}`, body: `${action.by} entered the settlement statement. These lines differ from the agreed terms: ${off.map((line) => `${line.label} ${dollars(line.stated)} (terms say ${dollars(line.expected)})`).join("; ")}. Funding waits until it's fixed or someone explains it on the Closing tab.`, event: "closing.settlement" }];
    }
    case "moveClosingDate": {
      const deal = loan(action.dealId);
      const move = deal?.closingMoves?.find((item) => item.id === action.moveId);
      if (!deal || !move) return [];
      const body = `The target closing for ${deal.loanNumber} (${deal.address}, ${deal.city}) moved from ${longDate(move.from)} to ${longDate(move.to)}${move.to > move.from ? `, waiting on ${partyLabel(move.party)}` : ""}: ${move.reason}`;
      const subject = `Closing date moved to ${longDate(move.to)}: ${deal.loanNumber}`;
      const title = deal.closing?.email ? [{ to: "email" as const, email: deal.closing.email, subject: `Closing date moved: ${deal.address}, ${deal.city}`, body: `${body}\n\nYour file: ${deal.closing.fileNumber || "number not given"}.`, event: "closing.date_moved" }] : [];
      return [{ to: "borrower", dealId: deal.id, subject, body, event: "closing.date_moved" }, { to: "broker", dealId: deal.id, subject, body, event: "closing.date_moved" }, { to: "team", dealId: deal.id, subject, body: moveLine(move), event: "closing.date_moved" }, ...title];
    }
    case "stopAdvances": case "resumeAdvances": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const stopping = action.t === "stopAdvances";
      const why = stopping ? STOP_REASONS[action.reason] + (action.note.trim() ? `: ${clause(action.note)}` : "") : clause(action.note);
      const borrower = stopping
        ? `Draws on ${deal.loanNumber} are paused from ${longDate(action.on)}. ${why}. Your loan team will be in touch about what's needed to start them again.`
        : `Draws on ${deal.loanNumber} can go ahead again from ${longDate(action.on)}. ${why}.`;
      const parties = stopRecipients(deal);
      const team = stopping
        ? `Construction advances on ${deal.loanNumber} stopped from ${longDate(action.on)} (${why}). Florida's notice goes to ${parties.length ? parties.map((party) => party.name).join(", ") : "the contractor and each lienor who served a notice to owner (none on file)"} by ${longDate(noticeDueOn(action.on))} (Fla. Stat. 713.3471). Record each one on the Servicing tab.`
        : `Construction advances on ${deal.loanNumber} started again from ${longDate(action.on)}: ${why}.`;
      return [
        { to: "borrower", dealId: deal.id, subject: `${stopping ? "Draws paused" : "Draws can go ahead again"}: ${deal.loanNumber}`, body: borrower, event: "draw.advances" },
        { to: "team", dealId: deal.id, subject: `Advances ${stopping ? "stopped" : "started again"}: ${deal.loanNumber}`, body: team, event: "draw.advances" },
        ...holdersOf(deal).map((holder): Alert => ({ ...holder, subject: `Update on ${deal.loanNumber}`, body: `${deal.loanNumber}: construction advances ${stopping ? `stopped from ${longDate(action.on)}` : `started again from ${longDate(action.on)}`}.`, event: "investor.update" })),
      ];
    }
    case "checkPace": {
      // Each loan asked tonight: the borrower is asked for an update with photos; the team gets one list.
      const asked = after.deals.filter((deal) => (deal.paceAsked ?? []).includes(action.asOf) && !before.deals.find((item) => item.id === deal.id)?.paceAsked?.includes(action.asOf));
      if (!asked.length) return [];
      const line = (deal: (typeof asked)[number]) => { const pace = projectPace(deal, after.draws, action.asOf); return `${deal.loanNumber} (${deal.borrowerName}): ${pace ? paceWords(pace) : "no recent draw"}`; };
      return [
        ...asked.map((deal): Alert => { const pace = projectPace(deal, after.draws, action.asOf); return { to: "borrower", dealId: deal.id, subject: `How's the work going? ${deal.loanNumber}`, body: `We haven't had a draw request on ${deal.address} in ${pace?.quietDays ?? "several"} days. Please send us a quick update: a few photos of the work on your loan page, or a message about what's holding it up. If something's in the way, the sooner we know, the more we can help: ${origin()}/admin/borrower/${deal.id}#property-photos`, event: "draw.pace" }; }),
        { to: "team", subject: `${asked.length} stalled rehab${asked.length === 1 ? "" : "s"}`, body: `No draw asked for in weeks; the borrowers were asked for an update tonight:\n${asked.map(line).join("\n")}`, event: "draw.pace" },
      ];
    }
    case "answerSurvey": {
      if (action.score > LOW_SCORE) return [];
      const deal = loan(action.dealId);
      return deal ? [{ to: "team", dealId: deal.id, subject: `Low survey score from ${deal.borrowerName}: ${action.score} out of 10`, body: `${deal.borrowerName} scored ${deal.loanNumber} ${action.score} out of 10 ${action.stage === "funded" ? "after closing" : "at payoff"}${action.comment.trim() ? `: "${action.comment.trim()}"` : ", with no comment"}. A manager should call them; record what you heard on the loan's Messages tab.`, event: "survey.low" }] : [];
    }
    // The appraisal, as it moves (lib/appraisals.ts): the borrower and their broker hear each step; the team hears a second look asked.
    case "orderAppraisal": case "appraisalDates": case "appraisalDelivered": case "answerValueReview": {
      const deal = loan(action.dealId);
      const file = deal?.appraisal;
      if (!deal || !file) return [];
      const page = `${origin()}/admin/borrower/${deal.id}#appraisal`;
      const values = (v: { asIs: number; arv?: number }) => `${dollars(v.asIs)} as it is${v.arv !== undefined ? ` and ${dollars(v.arv)} after the work` : ""}`;
      let subject = "", body = "";
      if (action.t === "orderAppraisal") { subject = `Appraisal ordered: ${deal.loanNumber}`; body = `We've ordered the appraisal for ${deal.address} from ${file.ordered.firm}. The appraiser will call you to set a time to see the property, and we expect the report by ${longDate(file.ordered.dueOn)}. Follow it on your loan page: ${page}`; }
      if (action.t === "appraisalDates") {
        const was = before.deals.find((item) => item.id === deal.id)?.appraisal;
        const moved = was && was.ordered.dueOn !== file.ordered.dueOn;
        const visit = action.inspectionOn !== undefined && was?.inspectionOn !== action.inspectionOn;
        if (!moved && !visit) return [];
        subject = moved ? `Appraisal now expected ${longDate(file.ordered.dueOn)}: ${deal.loanNumber}` : `Appraiser's visit set: ${deal.loanNumber}`;
        body = [visit ? `The appraiser's visit to ${deal.address} is set for ${longDate(action.inspectionOn!)}.` : "", moved ? `The report is now expected by ${longDate(file.ordered.dueOn)}, not ${longDate(was!.ordered.dueOn)}: ${action.reason.trim()}` : "", `Follow it on your loan page: ${page}`].filter(Boolean).join(" ");
      }
      if (action.t === "appraisalDelivered") {
        const low = belowPlan(deal);
        const at = loanAt(deal, file.delivered!);
        subject = `Your appraisal is in: ${deal.loanNumber}`;
        const now = evaluate(deal.app).noteAmount;
        const same = at.eligible && at.noteAmount >= now - 0.5;
        body = `The appraisal of ${deal.address} came in at ${values(file.delivered!)}. ${low ? `${same ? `That's under what the loan was sized on, but your loan stays at ${dollars(now)}.` : `That's under what the loan was sized on, so at these values the loan can be up to ${dollars(at.noteAmount)} (it's ${dollars(now)} now).`} If you think the value is wrong, you can ask for a second look with up to five recent sales on your loan page: ${page}` : `It supports your loan as planned.`} A copy of the report is on its way to you.`;
      }
      if (action.t === "answerValueReview") { subject = `The second look at your appraisal is back: ${deal.loanNumber}`; body = `The appraiser looked again and the value is now ${values(currentValues(file)!)}. ${action.note.trim()} See it on your loan page: ${page}`; }
      return [{ to: "borrower", dealId: deal.id, subject, body, event: "appraisal.update" }, { to: "broker", dealId: deal.id, subject, body: body.replace(page, `${origin()}/admin/broker`), event: "appraisal.update" }];
    }
    case "askValueReview": {
      const deal = loan(action.dealId);
      const review = deal?.appraisal?.review;
      if (!deal || !review) return [];
      return [{ to: "team", dealId: deal.id, subject: `Second look at an appraisal asked for: ${deal.loanNumber}`, body: `${review.by} thinks the appraisal of ${deal.address} is low: ${review.reason}\n\nSales they'd compare with:\n${review.sales.map((sale) => `- ${sale.address}, ${dollars(sale.price)} on ${longDate(sale.soldOn)}${sale.note ? ` (${sale.note})` : ""}`).join("\n")}\n\nSend them to the appraiser and record the answer on the loan's Conditions tab by ${longDate(answerDueOn(review.at.slice(0, 10)))}.`, event: "appraisal.review" }];
    }
    // A policy from the borrower's insurance agent's link (lib/insurance-agent.ts).
    case "agentPolicy": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const failed = failedChecks(action.checks);
      const kind = policyWord(action.policy.kind);
      return [
        { to: "team", dealId: deal.id, subject: `Insurance agent sent the ${kind} policy: ${deal.loanNumber}`, body: `${action.by} sent the ${kind} policy for ${deal.address} (${action.policy.carrier}, ends ${longDate(action.policy.expiresOn)}).${failed.length ? `\n\nIt doesn't check out yet:\n${failed.map((check) => `- ${check.text}`).join("\n")}` : " Everything they entered checks out."}\n\nOpen the file and accept it or send it back on the loan's ${SERVICED.includes(deal.status) ? "Servicing" : "Closing"} tab.`, event: "insurance.agent" },
        { to: "borrower", dealId: deal.id, subject: `Your insurance agent sent the ${kind} policy: ${deal.loanNumber}`, body: `Your insurance agent sent the ${kind} policy for ${deal.address}. We'll check it and tell you if anything needs changing.`, event: "insurance.agent" },
      ];
    }
    case "setAway": {
      // The backup hears they're covering, from the first day.
      return [{ to: "email", email: action.backup.email, subject: `You're covering for ${action.member.name}`, body: `${action.member.name} is away from ${longDate(action.from)} to ${longDate(action.until)}, and you're covering their loans. Their loans' notices come to you too, and their work shows in your queue until they're back.`, event: "team.cover" }];
    }
    case "conditionFile": {
      const deal = loan(action.dealId);
      const condition = deal?.conditions?.find((item) => item.id === action.conditionId);
      return deal && condition ? [{ to: "team", subject: `Condition sent in: ${deal.loanNumber}`, body: `${action.by} sent ${action.fileName} for "${condition.title}". Clear it or send it back on the loan's Conditions tab.`, event: "condition.submitted" }] : [];
    }
    case "returnCondition": case "clearCondition": {
      const deal = loan(action.dealId);
      const condition = deal?.conditions?.find((item) => item.id === action.conditionId);
      if (!deal || condition?.owner !== "borrower") return [];
      const body = action.t === "returnCondition" ? `What you sent for "${condition.title}" needs another look: ${action.reason.trim()} Sign in to send it again.` : `"${condition.title}" is cleared. Thank you.`;
      const subject = action.t === "returnCondition" ? `Please send it again: ${deal.loanNumber}` : `Condition cleared: ${deal.loanNumber}`;
      return [{ to: "borrower", dealId: deal.id, subject, body, event: action.t === "returnCondition" ? "condition.returned" : "condition.cleared" }, { to: "broker", dealId: deal.id, subject, body, event: action.t === "returnCondition" ? "condition.returned" : "condition.cleared" }];
    }
    case "issueTermSheet": {
      const deal = loan(action.dealId);
      const sheet = deal && latestSheet(deal);
      if (!deal || !sheet || deal.status !== "term_sheet_issued") return [];
      const offer = `${dollars(sheet.terms.noteAmount)} at ${sheet.terms.rate}%${deal.app.product === "dscr" ? "" : ` for ${sheet.terms.termMonths} months`}`;
      const body = `Version ${sheet.version} of the term sheet is ready: ${offer}. Review and accept it, or ask for changes, in the LendHous portal by ${longDate(sheet.expiresOn)}.`;
      return [{ to: "borrower", dealId: deal.id, subject: `Your term sheet is ready: ${deal.loanNumber}`, body, event: "loan.term_sheet_issued" }, { to: "broker", dealId: deal.id, subject: `Your client's term sheet is ready: ${deal.loanNumber}`, body, event: "loan.term_sheet_issued" }];
    }
    case "requestPricingException": {
      const deal = loan(action.dealId);
      const exception = deal?.pricingException;
      if (!deal || exception?.status !== "pending") return [];
      return [{ to: "team", subject: `Pricing exception to approve: ${deal.loanNumber}`, body: `${action.by} wants to price ${deal.borrowerName}'s loan at ${action.rate}% and ${action.points} points, outside the matrix: ${exception.reasons.join("; ")}. Why: ${exception.note} An owner other than ${action.by} approves it on the loan's Term sheet tab.`, event: "pricing.exception_requested" }];
    }
    case "decidePricingException": {
      const deal = loan(action.dealId);
      const exception = deal?.pricingException;
      if (!deal || !exception || exception.status === "pending") return [];
      return [{ to: "team", subject: `Pricing exception ${exception.status}: ${deal.loanNumber}`, body: `${action.by} ${exception.status} the exception ${exception.requestedBy} asked for (${exception.rate}% and ${exception.points} points)${exception.decision ? `: ${exception.decision}` : "."}`, event: "pricing.exception_decided" }];
    }
    case "requestTermSheetChanges": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "team", subject: `Changes asked for on the term sheet: ${deal.loanNumber}`, body: `${action.by} asked for changes to the term sheet, so the loan is back in underwriting: "${action.note.trim()}"`, event: "loan.term_sheet_changes" }] : [];
    }
    case "checkTermSheets":
      return after.deals.flatMap((deal): Alert[] => {
        const prior = before.deals.find((item) => item.id === deal.id);
        const sheet = latestSheet(deal); const was = prior && latestSheet(prior);
        if (!sheet || !was || sheet === was) return [];
        if (sheet.status === "expired" && was.status === "sent") {
          const body = `The term sheet for ${deal.address}, ${deal.city} expired on ${longDate(sheet.expiresOn)}. Your loan officer can send a new one.`;
          return [{ to: "borrower", dealId: deal.id, subject: `Your term sheet expired: ${deal.loanNumber}`, body, event: "loan.term_sheet_expired" }, { to: "broker", dealId: deal.id, subject: `Your client's term sheet expired: ${deal.loanNumber}`, body, event: "loan.term_sheet_expired" }, { to: "team", subject: `Term sheet expired: ${deal.loanNumber}`, body: `${deal.borrowerName} didn't accept version ${sheet.version} by ${longDate(sheet.expiresOn)}. The loan is back in underwriting for a new one.`, event: "loan.term_sheet_expired" }];
        }
        if (sheet.remindedOn && !was.remindedOn) {
          const body = `Your term sheet for ${deal.address}, ${deal.city} expires on ${longDate(sheet.expiresOn)}. Review and accept it, or ask for changes, in the LendHous portal before then.`;
          return [{ to: "borrower", dealId: deal.id, subject: `Your term sheet expires soon: ${deal.loanNumber}`, body, event: "loan.term_sheet_expiring" }, { to: "broker", dealId: deal.id, subject: `Your client's term sheet expires soon: ${deal.loanNumber}`, body, event: "loan.term_sheet_expiring" }];
        }
        return [];
      });
    case "acceptTermSheet":
      return [{ to: "team", subject: `Term sheet accepted: ${number(action.dealId)}`, body: `${action.signedName} accepted the term sheet.`, event: "loan.term_sheet_accepted" }];
    case "docStatus":
      return action.status === "rejected" ? [{ to: "borrower", dealId: action.dealId, subject: `A document needs another look: ${number(action.dealId)}`, body: "One of your documents wasn't accepted. Sign in to see which one and upload a new copy.", event: "doc.rejected" }] : [];
    case "releaseProperty": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const release = deal?.releases?.find((item) => !before.deals.find((old) => old.id === deal.id)?.releases?.some((old) => old.id === item.id));
      const property = deal?.properties?.find((item) => item.id === release?.propertyId);
      if (!deal || !release || !property) return [];
      const left = deal.properties!.filter((item) => !item.released).length;
      return [
        { to: "borrower", dealId: deal.id, subject: `Property released: ${deal.loanNumber}`, body: `We received ${dollars(release.principal + release.interest)} on ${longDate(release.on)} to release ${property.address}, ${property.city} from your loan. ${dollars(release.principal)} went to principal and ${dollars(release.interest)} to interest. ${left} propert${left === 1 ? "y stays" : "ies stay"} on the loan, and your monthly payment is now ${dollars(release.newPayment)}. We'll send the partial release of the mortgage to be recorded.`, event: "loan.property_released" },
        { to: "broker", dealId: deal.id, subject: `Property released: ${deal.loanNumber}`, body: `${property.address}, ${property.city} was released from your client's portfolio loan on ${longDate(release.on)}.`, event: "loan.property_released" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `A property was released: ${deal.loanNumber}`, body: `A property was released from ${deal.loanNumber} on ${longDate(release.on)}: ${dollars(release.principal)} paid the principal down, with ${dollars(release.interest)} of interest. Your share follows under your agreement.`, event: "loan.property_released" })),
      ];
    }
    case "transferShare": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const transfer = deal?.transfers?.find((item) => !before.deals.find((old) => old.id === deal.id)?.transfers?.some((old) => old.id === item.id));
      if (!deal || !transfer) return [];
      const name = (id: string) => (id === "gt-main" ? "LendHous" : after.partners.find((partner) => partner.id === id)?.name ?? "another partner");
      const parts = `${dollars(transfer.principal)} of principal${transfer.holdback ? `, ${dollars(transfer.holdback)} held for draws` : ""} and ${dollars(transfer.accrued)} of interest to the day`;
      return [
        { to: "partner", firmId: transfer.from, subject: `Your share of ${deal.loanNumber} moved`, body: `Your ${transfer.pct}% share of ${deal.loanNumber} moved to ${name(transfer.to)} on ${longDate(transfer.on)}. You're owed ${dollars(transfer.price)}: ${parts}. Payments from that day on go to the new holder.`, event: "investor.transfer" },
        ...(transfer.to === "gt-main" ? [] : [{ to: "partner" as const, firmId: transfer.to, subject: `You took over a share of ${deal.loanNumber}`, body: `You took over a ${transfer.pct}% share of ${deal.loanNumber} on ${longDate(transfer.on)} for ${dollars(transfer.price)} (${parts}), at ${transfer.rate.toFixed(2)}% a year to you. Payments from that day on are yours. Sign in to see the loan.`, event: "investor.transfer" }]),
        { to: "team", subject: `Share moved: ${deal.loanNumber}`, body: `${name(transfer.from)}'s ${transfer.pct}% share moved to ${name(transfer.to)} on ${longDate(transfer.on)} for ${dollars(transfer.price)}. Mark it settled on the loan's Capital Routing tab once the money has moved.`, event: "investor.transfer" },
      ];
    }
    case "drawCallSent": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const call = deal?.drawCalls?.find((item) => item.id === action.callId);
      return deal && call ? [{ to: "team", subject: `Partner's draw share sent: ${deal.loanNumber}`, body: `${after.partners.find((partner) => partner.id === call.partnerId)?.name ?? "The partner"} says it sent its ${dollars(call.amount)} share of the draw on ${longDate(action.on)}${action.reference.trim() ? ` (${action.reference.trim()})` : ""}. Mark it received on the Capital page once it arrives.`, event: "investor.draw_call_sent" }] : [];
    }
    case "sendProceeds": {
      const item = after.partners.find((partner) => partner.id === action.partnerId)?.proceeds?.find((x) => x.id === action.proceedsId);
      const payee = payeeOf(after.partners.find((partner) => partner.id === action.partnerId) ?? {});
      return item?.sent ? [{ to: "partner", firmId: action.partnerId, subject: `Your payoff money is on its way: ${item.loanNumber}`, body: `LendHous sent ${payee ? `your IRA's custodian, ${payee.custodian},` : "you"} ${dollars(item.toSend)} from the payoff of ${item.loanNumber} on ${longDate(item.sent.on)}${item.sent.reference ? ` (reference ${item.sent.reference})` : ""}.`, event: "investor.proceeds_sent" }] : [];
    }
    // Where a partner's money goes is what a thief changes: the team confirms by phone, and the partner hears of it.
    case "saveHolding": {
      const was = before.partners.find((partner) => partner.id === action.partnerId);
      const now = after.partners.find((partner) => partner.id === action.partnerId);
      if (!was || !now?.holding || !payeeChanged(was.holding, now.holding)) return [];
      const to = payeeOf(now);
      const where = to ? `to its IRA's custodian: ${to.title}` : "to the partner itself, not an IRA custodian";
      return [
        { to: "team", subject: `Where a partner's money goes changed: ${now.name}`, body: `${action.by} changed where money owed to ${now.name} goes, now ${where}. Before sending it anything, call the partner on a number you already have to confirm, and take the custodian's wire instructions from the custodian.`, event: "investor.payee_changed" },
        { to: "partner", firmId: now.id, subject: "Where your LendHous money goes was changed", body: `${action.by} changed where LendHous sends money owed to you: ${to ? `to your IRA's custodian, titled ${to.title}` : "to you, not an IRA custodian"}. If you didn't make this change, call LendHous on a number you already have.`, event: "investor.payee_changed" },
      ];
    }
    case "recordFloodMap": {
      const was = before.deals.find((item) => item.id === action.dealId);
      const deal = after.deals.find((item) => item.id === action.dealId);
      if (!was || !deal) return [];
      const flagged = (item: typeof deal) => (item.conditions ?? []).some((condition) => condition.templateId === FLOOD_CONDITION);
      const alerts: Alert[] = [];
      if (flagged(deal) && !flagged(was)) {
        const body = `FEMA's flood map puts ${deal.address}, ${deal.city} in flood zone ${action.map.zone}, a special flood hazard area. The loan needs flood insurance naming LendHous as mortgagee before it funds. Ask your insurance agent for a quote now: it can take a while, and it adds to the monthly cost.`;
        const premium = deal.app.floodAnnual !== undefined && was.app.floodAnnual === undefined;
        alerts.push({ to: "borrower", dealId: deal.id, subject: `Flood insurance needed: ${deal.loanNumber}`, body, event: "flood.required" }, { to: "broker", dealId: deal.id, subject: `Flood insurance needed for your client: ${deal.loanNumber}`, body, event: "flood.required" },
          { to: "team", subject: `Flood zone ${action.map.zone}: ${deal.loanNumber}`, body: `FEMA's map puts ${deal.borrowerName}'s property at ${deal.address}, ${deal.city} in zone ${action.map.zone}, a special flood hazard area. A flood insurance condition was added before funding${premium ? `, and the DSCR now counts ${dollars(deal.app.floodAnnual!)} a year for flood until the real quote is in` : ""}.`, event: "flood.required" });
      }
      if (!action.map.mapped && !was.floodMap) alerts.push({ to: "team", subject: `Flood zone not mapped: ${deal.loanNumber}`, body: `FEMA's flood map has no digital flood zone at ${deal.address}, ${deal.city}. That isn't the same as no risk: order a flood zone determination and record the zone on the loan's Closing tab.`, event: "flood.not_mapped" });
      return alerts;
    }
    case "recordStormCheck": {
      const today = serviceDay(after);
      const { added, passed, newlyIn } = afterCheck(before.storms ?? [], action.storms, action.at);
      const page = `See them on the Storms page: ${origin()}/admin/storms`;
      const covers = (count: number) => `${count} LendHous loan${count === 1 ? "" : "s"}`;
      const alerts: Alert[] = added.map((storm) => ({ to: "team", subject: `Storm watch: ${storm.label}'s cone covers ${covers(storm.nowIn.length)}`, body: `NHC's five-day forecast cone for ${storm.label} (advisory ${storm.advisory}) covers these funded loans:\n\n${exposureLines(after.deals, storm.nowIn, today).join("\n")}\n\nCheck that wind and flood cover is in force, and that nothing is about to be released on them. ${page}`, event: "storm.watch" }));
      for (const storm of [...new Set(newlyIn.map((item) => item.storm))]) {
        const ids = newlyIn.filter((item) => item.storm === storm).map((item) => item.dealId);
        alerts.push({ to: "team", subject: `Storm watch: ${storm.label} now covers ${covers(ids.length)} more`, body: `NHC's latest cone for ${storm.label} (advisory ${storm.advisory}) now also covers:\n\n${exposureLines(after.deals, ids, today).join("\n")}\n\n${page}`, event: "storm.watch" });
      }
      for (const storm of passed) alerts.push({ to: "team", subject: `${storm.label} has passed`, body: `${storm.label} is no longer on NHC's list of active storms. Each of the ${covers(storm.dealIds.length)} it covered is asked for photos of the property, and draws on them need an inspection from after the storm before they're approved or released. ${page}`, event: "storm.passed" });
      return alerts;
    }
    case "requestDraw": {
      const draw = after.draws.find((item) => !before.draws.some((old) => old.id === item.id));
      const way = draw?.path === "desk" ? " It's for a photo review: decide it from the borrower's photos on the Draws page." : "";
      return [{ to: "team", subject: `Draw requested: ${number(action.dealId)}`, body: `${action.by} requested a draw of $${action.lines.reduce((sum, line) => sum + line.requested, 0).toLocaleString("en-US")}.${way}`, event: "draw.requested" }];
    }
    case "sendInspector": {
      // A photo review the team sent on to an inspector: the borrower hears why, and that the fee changed.
      const draw = after.draws.find((item) => item.id === action.drawId);
      if (!draw?.escalated || before.draws.find((item) => item.id === action.drawId)?.escalated) return [];
      return [{ to: "borrower", dealId: draw.dealId, subject: `Your draw needs an inspector: ${number(draw.dealId)}`, body: `We couldn't decide your draw from the photos alone: ${draw.escalated.reason} An inspector will visit; whoever you named for the inspector will hear from them.${draw.fee ? ` The inspection fee of ${dollars(draw.fee)} comes out of the draw instead of the photo review's.` : ""}`, event: "draw.escalated" }];
    }
    case "finishPhotoRequest": {
      const request = after.photoRequests.find((item) => item.id === action.requestId);
      if (!request) return [];
      // Pressing send again with nothing new tells nobody anything, so it alerts nobody.
      const prior = before.photoRequests.find((item) => item.id === action.requestId);
      if (prior?.status === "received" && !request.photos.some((photo) => !prior.finishedAt || photo.at > prior.finishedAt)) return [];
      const told = `${action.by} sent ${request.photos.length} photo${request.photos.length === 1 ? "" : "s"} of the work.`;
      const team: Alert = { to: "team", subject: `Photos received: ${number(request.dealId)}`, body: told, event: "photos.received" };
      return request.who === "contractor" ? [team, { ...team, to: "borrower", dealId: request.dealId }] : [team];
    }
    case "rejectDraw": case "releaseDraw": {
      const draw = after.draws.find((item) => item.id === action.drawId);
      if (!draw) return [];
      // A contractor paid directly, or jointly with the borrower, hears the money went out: at the address its photo link
      // went to, or else the one its contractor's link went to.
      const property = loan(draw.dealId);
      const photoLink = after.photoRequests.find((request) => request.drawId === draw.id && request.who === "contractor" && request.email);
      const contractorLink = property?.contractorLink?.status === "open" ? property.contractorLink : undefined;
      const paidTo = action.t === "releaseDraw" && draw.payee && draw.payee !== "borrower" ? (photoLink?.email ? { email: photoLink.email, to: photoLink.to } : contractorLink ? { email: contractorLink.email, to: contractorLink.sentTo } : undefined) : undefined;
      const contractorAlert: Alert[] = paidTo && property ? [{ to: "email", email: paidTo.email, subject: `A draw was released: ${property.address}`, body: payeeEmail(draw, property, paidTo.to), event: "draw.released_to_contractor" }] : [];
      const calls = (after.deals.find((item) => item.id === draw.dealId)?.drawCalls ?? []).filter((call) => call.drawId === draw.id && !(before.deals.find((item) => item.id === draw.dealId)?.drawCalls ?? []).some((old) => old.id === call.id));
      return [
        ...contractorAlert,
        ...calls.map((call): Alert => ({ to: "partner", firmId: call.partnerId, subject: `Your share of a draw: ${number(draw.dealId)}`, body: `LendHous released a draw of ${dollars(draw.approved ?? 0)} on ${number(draw.dealId)}. Your share is ${dollars(call.amount)}, due by ${longDate(call.dueOn)}. Where to send it is on your portfolio page; confirm it by phone before you first send money.`, event: "investor.draw_call" })),{ to: "borrower", dealId: draw.dealId, subject: `Update on your draw: ${number(draw.dealId)}`, body: action.t === "releaseDraw" ? `Your draw of $${(draw.approved ?? 0).toLocaleString("en-US")} was released.${draw.fee ? ` ${dollars(toSend(draw))} is on its way to you after the ${dollars(draw.fee)} ${draw.path === "desk" ? "photo review" : "inspection"} fee.` : ""}` : `Your draw wasn't approved: ${draw.reason}`, event: `draw.${action.t === "releaseDraw" ? "released" : "rejected"}` }];
    }
    case "recordPayment": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const after = ledger(deal);
      const still = after.amountDue > 0 && after.paymentsLate ? ` Your loan is still ${dollars(after.amountDue)} past due.` : "";
      return [{ to: "borrower", dealId: deal.id, subject: `Payment received: ${deal.loanNumber}`, body: `We received your payment of ${dollars(action.amount)} on ${longDate(action.receivedOn)}. Thank you.${still}`, event: "payment.received" }];
    }
    case "reversePayment": {
      const deal = loan(action.dealId);
      const payment = deal?.payments?.find((item) => item.id === action.paymentId);
      if (!deal || !payment) return [];
      return [{ to: "borrower", dealId: deal.id, subject: `A payment was reversed: ${deal.loanNumber}`, body: `Your payment of ${dollars(payment.amount)} received ${longDate(payment.receivedOn)} was reversed: ${action.reason}. Sign in to see what's due now.`, event: "payment.reversed" }];
    }
    case "settleLoans":
      return after.deals.flatMap((deal) => {
        const prior = before.deals.find((item) => item.id === deal.id);
        return prior && prior !== deal ? servicingAlerts(prior, deal) : [];
      });
    case "requestPayoff": case "logPayoffRequest": case "submitPayoffRequest": {
      const payoff = after.payoffs.find((item) => !before.payoffs.some((old) => old.id === item.id));
      const deal = loan(action.dealId);
      if (!payoff || !deal) return [];
      const who = requesterLine(payoff);
      const check = payoff.check?.status === "pending" ? ` First: ${payoff.check.note.replace(/\.$/, "")}.` : "";
      const alerts: Alert[] = [{ to: "team", subject: `Payoff letter requested: ${deal.loanNumber}`, body: `${who} asked for a payoff letter good through ${longDate(payoff.goodThrough)}. Florida law gives us until ${longDate(dueOf(payoff))} to send it (received ${longDate(receivedOf(payoff))}).${check}`, event: "payoff.requested" }];
      // The borrower is told whenever someone else asks (Fla. Stat. 701.04(1)(a)), which also catches a request they never authorized.
      // A partner holding the loan hears it may pay off soon, and what will happen to its money (lib/capital-moves.ts).
      for (const bid of currentBids(after, deal.id)) alerts.push({ to: "partner", firmId: bid.partnerId, subject: `A loan you hold may pay off soon: ${deal.loanNumber}`, body: `A payoff letter good through ${longDate(payoff.goodThrough)} was asked for on ${deal.loanNumber}. If it pays off, your share will be handled as you chose: ${ROLLOVER[rolloverOf(after.partners.find((partner) => partner.id === bid.partnerId))].label.toLowerCase()}. Change that on your portfolio page before then.`, event: "investor.payoff_coming" });
      if (fromThirdParty(payoff)) alerts.push({ to: "borrower", dealId: deal.id, subject: `Payoff letter requested: ${deal.loanNumber}`, body: `${who} asked us for a payoff letter on your loan for ${deal.address}, ${deal.city}. If you didn't authorize this, call your LendHous servicing team right away.`, event: "payoff.third_party" });
      return alerts;
    }
    case "refusePayoff": {
      const payoff = after.payoffs.find((item) => item.id === action.payoffId);
      if (!payoff || payoff.status !== "refused") return [];
      const body = `We can't send a payoff letter for ${number(payoff.dealId)} on this request: ${action.reason.trim().replace(/\.$/, "")}. Send a new request once that's sorted out.`;
      return payoff.requester?.email ? [{ to: "email", email: payoff.requester.email, subject: `Your payoff request: ${number(payoff.dealId)}`, body, event: "payoff.refused" }] : [{ to: "borrower", dealId: payoff.dealId, subject: `Your payoff request: ${number(payoff.dealId)}`, body, event: "payoff.refused" }];
    }
    case "payoffLetterDelivered": {
      const payoff = after.payoffs.find((item) => item.id === action.payoffId);
      if (!payoff || action.result !== "failed") return [];
      return [{ to: "team", subject: `Payoff letter not delivered: ${number(payoff.dealId)}`, body: `Letter ${action.number} for ${requesterLine(payoff)} couldn't be emailed. Download it from the loan's Servicing tab and send it today another way; the 10 days still run.`, event: "payoff.undelivered" }];
    }
    case "recordScreening": {
      const deal = loan(action.dealId);
      const added = deal?.screenings?.at(-1);
      if (!deal || added?.id !== action.screening.id || added.status !== "review") return [];
      return [{ to: "team", subject: `Possible OFAC match: ${deal.loanNumber}`, body: `Screening ${deal.loanNumber} against the OFAC sanctions list found a possible match. Nothing moves on the loan until someone with authority reviews it on the Credit review tab. Don't tell the borrower.`, event: "ofac.review" }];
    }
    case "firmScreened": {
      const firm = (action.kind === "partner" ? after.partners : after.buyers).find((item) => item.id === action.firmId);
      const was = (action.kind === "partner" ? before.partners : before.buyers).find((item) => item.id === action.firmId);
      if (!firm || firm.screening?.id !== action.screening.id || action.screening.status !== "review" || was?.screening?.id === action.screening.id) return [];
      return [{ to: "team", subject: `Possible OFAC match: ${firm.name}`, body: `Screening ${firm.name}, a ${action.kind === "partner" ? "partner lender" : "loan buyer"}, against the OFAC sanctions list found a possible match. No teasers, bids, sales or money with them until someone with authority reviews it on the Partners & buyers page. Don't tell the firm.`, event: "ofac.review" }];
    }
    case "brokerScreened": {
      const broker = after.brokers.find((item) => item.id === action.brokerId);
      const was = before.brokers.find((item) => item.id === action.brokerId);
      if (!broker || action.screening.status !== "review" || was?.screening?.status === "review" || !was?.screening) return [];
      return [{ to: "team", subject: `Possible OFAC match: ${broker.name}`, body: `Screening ${broker.name}, a brokerage, against the OFAC sanctions list found a possible match. It can't send deals until someone with authority reviews it on the Brokers page. Don't tell the firm.`, event: "ofac.review" }];
    }
    case "decideFirmScreening": {
      if (action.decision !== "match") return [];
      const firm = (action.kind === "partner" ? after.partners : action.kind === "buyer" ? after.buyers : after.brokers).find((item) => item.id === action.firmId);
      return [{ to: "team", subject: `Confirmed OFAC match: ${firm?.name ?? action.firmId}`, body: `${action.by} confirmed an OFAC sanctions match on ${firm?.name ?? action.firmId}. Don't take, move or return any of its money. Call counsel now: blocked property and rejected transactions have to be reported to OFAC within 10 business days (31 CFR 501.603, 501.604).`, event: "ofac.match" }];
    }
    case "decideScreening": {
      const deal = loan(action.dealId);
      if (!deal || action.decision !== "match") return [];
      return [{ to: "team", subject: `Confirmed OFAC match: ${deal.loanNumber}`, body: `${action.by} confirmed an OFAC sanctions match on ${deal.loanNumber}. Don't move or return any money on it. Call counsel now: a blocked or rejected transaction has to be reported to OFAC within 10 business days.`, event: "ofac.match" }];
    }
    case "enterWire": {
      // Changed instructions are the classic sign of wire fraud, so the whole team hears about it.
      const deal = loan(action.dealId);
      if (!deal) return [];
      if ((deal.wires?.length ?? 0) < 2) return [{ to: "team", subject: `Wire instructions to verify: ${deal.loanNumber}`, body: `${action.by} entered wire instructions for ${deal.borrowerName}'s closing. Before anyone approves funding, call the title company at a number you found yourself and have them read the numbers back.`, event: "wire.entered" }];
      return [{ to: "team", subject: `Wire instructions changed: ${deal.loanNumber}`, body: `${action.by} entered new wire instructions for ${deal.borrowerName}'s closing. Funding approvals were cleared. Before anyone approves again, confirm the change by calling the title company at a number you found yourself, never one from an email.`, event: "wire.changed" }];
    }
    case "titleFundsReceived": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "team", subject: `Title has the funds: ${deal.loanNumber}`, body: `${action.by} confirmed ${dollars(action.amount)} reached escrow on ${longDate(action.on)} for ${deal.borrowerName}'s closing.`, event: "closing.funds_received" }] : [];
    }
    case "titleRecording": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const body = `The mortgage on ${deal.address}, ${deal.city} was recorded on ${longDate(action.on)} (${action.reference}).`;
      return [{ to: "team", subject: `Mortgage recorded: ${deal.loanNumber}`, body: `${body} Accept the recorded copy on the Documents tab.`, event: "closing.recorded" }, { to: "borrower", dealId: deal.id, subject: `Your mortgage is recorded: ${deal.loanNumber}`, body, event: "closing.recorded" }];
    }
    case "recordPayoff": {
      const deal = loan(action.dealId);
      if (!deal?.paidOff) return [];
      const { amount, owed, receivedOn, letter } = deal.paidOff;
      const over = amount - owed >= 0.01 ? ` You paid ${dollars(amount - owed)} more than the payoff; your LendHous team will refund it.` : "";
      const short = letter && letter.shortfall > 0 ? letter.shortfall : 0;
      // Paid on a letter that came up short: the mortgage still has to be released, but the rest is still owed.
      return [
        short
          ? { to: "borrower", dealId: deal.id, subject: `Payoff received: ${deal.loanNumber}`, body: `We received your payoff of ${dollars(amount)} on ${longDate(receivedOn)}, as our payoff letter stated. We'll send the satisfaction of your mortgage to be recorded. Our letter left out ${dollars(short)} that's still owed on the loan; your LendHous team will be in touch about it.`, event: "loan.paid_off" }
          : { to: "borrower", dealId: deal.id, subject: `Paid in full: ${deal.loanNumber}`, body: `We received your payoff of ${dollars(amount)} on ${longDate(receivedOn)}. Your loan is paid in full. We'll send the satisfaction of your mortgage to be recorded.${over}`, event: "loan.paid_off" },
        { to: "team", subject: `Paid off: ${deal.loanNumber}`, body: `${deal.borrowerName} paid off the loan with ${dollars(amount)} received ${longDate(receivedOn)} (${dollars(owed)} owed).${short ? ` It was paid on payoff letter ${letter!.number}, which came to ${dollars(letter!.total)}: ${dollars(short)} is still owed by the borrower and guarantors, but the mortgage has to be released anyway.` : ""} Get the satisfaction of mortgage out within ${currentPricing().lienReleaseDays} days.`, event: "loan.paid_off" },
        // The allocations are gone once it's paid off, so who held it comes from before. Partners hear what's theirs.
        ...holdersOf(before.deals.find((item) => item.id === deal.id)).filter((holder) => holder.to !== "partner").map((holder) => ({ ...holder, subject: `A loan you hold was paid off: ${deal.loanNumber}`, body: `${deal.loanNumber} was paid off on ${longDate(receivedOn)}. Your share follows under your agreement.`, event: "loan.paid_off" })),
        ...after.partners.flatMap((partner) => (partner.proceeds ?? []).filter((item) => item.dealId === deal.id && !before.partners.find((old) => old.id === partner.id)?.proceeds?.some((old) => old.id === item.id)).map((item): Alert => ({ to: "partner", firmId: partner.id, subject: `A loan you hold was paid off: ${deal.loanNumber}`, body: `${deal.loanNumber} was paid off on ${longDate(receivedOn)}. Your share is ${dollars(item.principal)} of principal and ${dollars(item.interest)} of interest after servicing. ${item.choice === "send" ? "LendHous will send it to you." : item.choice === "principal" ? `The ${dollars(item.rolled)} of principal waits for your next LendHous loan, and the ${dollars(item.toSend)} of interest will be sent to you.` : `All ${dollars(item.rolled)} waits for your next LendHous loan, so you won't wire it again.`}`, event: "investor.paid_off" }))),
      ];
    }
    case "recordLienRelease": {
      const deal = loan(action.dealId);
      if (!deal || action.step !== "recorded") return [];
      return [{ to: "borrower", dealId: deal.id, subject: `Your mortgage release is recorded: ${deal.loanNumber}`, body: `The satisfaction of the mortgage on ${deal.address}, ${deal.city} was recorded on ${longDate(action.on)} (${action.reference}).`, event: "loan.lien_released" }];
    }
    case "closeApplication": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const where = `${deal.address}, ${deal.city}`;
      const clients = (subject: string, body: string, event: string): Alert[] => [{ to: "borrower", dealId: deal.id, subject, body, event }, { to: "broker", dealId: deal.id, subject, body: body.replace("your application", "your client's application"), event }];
      // The reasons go out in the notice the attorney approves, so the email doesn't give them.
      if (action.outcome === "declined") {
        const due = deal.adverseAction ? [{ to: "team" as const, subject: `Decline notice due: ${deal.loanNumber}`, body: `${deal.borrowerName}'s application was declined. Reg B's notice is due by ${longDate(deal.adverseAction.dueOn)}${deal.adverseAction.large ? " (a business over $1 million: the reasons follow only if they ask in writing)" : ", with the specific reasons"}. Check the reasons and send it from the loan's page.`, event: "adverse_action.due" }] : [];
        return [...clients(`About your application: ${deal.loanNumber}`, `After review, LendHous can't offer a loan on your application for ${where}. A letter explaining our decision will follow.`, "loan.declined"), ...due];
      }
      const reason = (WITHDRAW_REASONS[action.reason] ?? action.reason).toLowerCase();
      if (action.byTeam) return clients(`Your application is closed: ${deal.loanNumber}`, `We've closed your application for ${where} as withdrawn (${reason}). If that's not right, contact your LendHous team.`, "loan.withdrawn");
      const subject = `Application withdrawn: ${deal.loanNumber}`;
      return [
        { to: "team", subject, body: `${deal.borrowerName} withdrew the application for ${where}: ${reason}.${action.note ? ` They said: ${action.note}` : ""}`, event: "loan.withdrawn" },
        { to: "broker", dealId: deal.id, subject, body: `${deal.borrowerName} withdrew the application for ${where}.`, event: "loan.withdrawn" },
      ];
    }
    case "reopenApplication": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "borrower", dealId: deal.id, subject: `Your application is open again: ${deal.loanNumber}`, body: `Your application for ${deal.address}, ${deal.city} is open again. Sign in to see its next step.`, event: "loan.reopened" }] : [];
    }
    case "declareDefault": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      const kind = DEFAULT_KINDS[action.kind].toLowerCase();
      const rate = defaultRateOf(deal).toFixed(2);
      return [
        { to: "borrower", dealId: deal.id, subject: `Your loan is in default: ${deal.loanNumber}`, body: `LendHous has declared your loan in default, effective ${longDate(action.effectiveOn)} (${kind}). Interest now runs at the default rate of ${rate}% from ${longDate(defaultInterestFrom(deal))}. Your LendHous servicing team will contact you; call them to talk about bringing the loan current.`, event: "loan.default" },
        { to: "team", subject: `Default declared: ${deal.loanNumber}`, body: `${deal.borrowerName}: ${action.by} declared the loan in default, effective ${longDate(action.effectiveOn)} (${kind}). Send the notice of default from the attorney's template.`, event: "loan.default" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `A loan you hold is in default: ${deal.loanNumber}`, body: `LendHous declared ${deal.loanNumber} in default, effective ${longDate(action.effectiveOn)} (${kind}).`, event: "loan.default" })),
      ];
    }
    case "cureDefault": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      return [
        { to: "borrower", dealId: deal.id, subject: `Your loan is out of default: ${deal.loanNumber}`, body: "Thank you. Your loan is current again and interest is back at the note rate.", event: "loan.default_cured" },
        { to: "team", subject: `Default cured: ${deal.loanNumber}`, body: `${deal.borrowerName}: ${action.by} lifted the default. ${action.note}`, event: "loan.default_cured" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `A loan you hold is out of default: ${deal.loanNumber}`, body: `${deal.loanNumber} is current again.`, event: "loan.default_cured" })),
      ];
    }
    case "requestExtension": {
      const deal = loan(action.dealId);
      const extension = deal?.extensions?.at(-1);
      if (!deal || !extension) return [];
      const team: Alert = { to: "team", subject: `Extension requested: ${deal.loanNumber}`, body: `${action.by} asked for ${action.months} more month${action.months === 1 ? "" : "s"} on ${deal.borrowerName}'s loan: ${action.reason}. It needs two approvers.`, event: "extension.requested" };
      return action.byTeam ? [team, { to: "borrower", dealId: deal.id, subject: `Your extension request: ${deal.loanNumber}`, body: `We've asked for a ${action.months}-month extension on your loan for you. The fee would be ${dollars(extension.fee)}. We'll tell you when it's decided.`, event: "extension.requested" }] : [team];
    }
    case "approveExtension": {
      const deal = loan(action.dealId);
      const extension = deal?.extensions?.find((item) => item.id === action.extensionId);
      // Only once both approvers have signed off.
      if (!deal || extension?.status !== "approved" || before.deals.find((item) => item.id === deal.id)?.extensions?.find((item) => item.id === action.extensionId)?.status === "approved") return [];
      return [{ to: "borrower", dealId: deal.id, subject: `Extension approved: ${deal.loanNumber}`, body: `Your ${extension.months}-month extension is approved. To finish it, sign the extension agreement and pay the ${dollars(extension.fee)} fee; your servicing team will send them. Your loan will then mature on ${longDate(maturityAfter(deal, extension))}.`, event: "extension.approved" }];
    }
    case "declineExtension": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "borrower", dealId: deal.id, subject: `About your extension request: ${deal.loanNumber}`, body: `Your extension request wasn't approved: ${action.reason}. Your loan still matures on ${longDate(maturityOf(deal))}. Call your servicing team to talk about the payoff.`, event: "extension.declined" }] : [];
    }
    case "executeExtension": {
      const deal = loan(action.dealId);
      const extension = deal?.extensions?.find((item) => item.id === action.extensionId);
      if (!deal || extension?.status !== "executed") return [];
      const maturity = longDate(maturityOf(deal));
      return [
        { to: "borrower", dealId: deal.id, subject: `Your loan is extended: ${deal.loanNumber}`, body: `Your loan now matures on ${maturity}. We received the ${dollars(extension.fee)} extension fee. Thank you.`, event: "extension.executed" },
        { to: "team", subject: `Extended: ${deal.loanNumber}`, body: `${deal.borrowerName}'s loan now matures on ${maturity}.`, event: "extension.executed" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `A loan you hold was extended: ${deal.loanNumber}`, body: `${deal.loanNumber} was extended ${extension.months} month${extension.months === 1 ? "" : "s"}; it now matures on ${maturity}.`, event: "extension.executed" })),
      ];
    }
    case "proposeModification": {
      const deal = loan(action.dealId);
      const proposed = deal?.modifications?.at(-1);
      return deal && proposed?.status === "proposed" ? [{ to: "team", dealId: deal.id, subject: `Modification to approve: ${deal.loanNumber}`, body: `${action.by} proposed changing ${deal.borrowerName}'s loan: ${action.reason.trim()} It needs two approvers; decide it on the loan's Servicing tab.`, event: "modification.proposed" }] : [];
    }
    case "signModification": {
      const deal = loan(action.dealId);
      const signed = deal?.modifications?.find((item) => item.id === action.modificationId)?.executed;
      if (!deal || !signed) return [];
      const changes = modificationWords(signed);
      return [
        { to: "borrower", dealId: deal.id, subject: `Your loan modification is in effect: ${deal.loanNumber}`, body: `The modification you signed on ${longDate(signed.on)} took effect from ${longDate(signed.effectiveOn)}: ${changes}. Your next payment is ${dollars(signed.newPayment)}${ledger(deal).nextDue ? `, due ${longDate(ledger(deal).nextDue!)}` : ""}. Thank you for working this out with us.`, event: "modification.signed" },
        { to: "broker", dealId: deal.id, subject: `Your client's loan was modified: ${deal.loanNumber}`, body: `${deal.loanNumber} was modified on ${longDate(signed.on)}.`, event: "modification.signed" },
        { to: "team", dealId: deal.id, subject: `Modified: ${deal.loanNumber}`, body: `${deal.borrowerName}'s modification was signed ${longDate(signed.on)}: ${changes}.`, event: "modification.signed" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `A loan you hold was modified: ${deal.loanNumber}`, body: `${deal.loanNumber} was modified on ${longDate(signed.on)}, from ${longDate(signed.effectiveOn)}: ${changes}. Your rate moves with the note's, and your statements follow the new terms.`, event: "modification.signed" })),
      ];
    }
    case "recordBankruptcy": {
      const deal = loan(action.dealId);
      if (!deal) return [];
      return [
        { to: "team", dealId: deal.id, subject: `Bankruptcy filed: ${deal.loanNumber}`, body: `${action.debtor.trim()} filed for chapter ${action.chapter} bankruptcy on ${longDate(action.filedOn)} (case ${action.caseNumber.trim()}, ${action.court.trim()}). The automatic stay is on: no calls asking for payment, no notices and no foreclosure steps. Late and maturity emails to the borrower are paused. Send the case to counsel and file the proof of claim by ${longDate(addDays(action.filedOn, COLLECTIONS.claimDays))}.`, event: "bankruptcy.filed" },
        ...holdersOf(deal).map((holder) => ({ ...holder, subject: `Bankruptcy on a loan you hold: ${deal.loanNumber}`, body: `The borrower on ${deal.loanNumber} filed for chapter ${action.chapter} bankruptcy on ${longDate(action.filedOn)}. Collection is paused while the case is open; LendHous is working with counsel.`, event: "bankruptcy.filed" })),
      ];
    }
    case "endBankruptcy": {
      const deal = loan(action.dealId);
      return deal ? [{ to: "team", dealId: deal.id, subject: `Bankruptcy ended: ${deal.loanNumber}`, body: `The case ended on ${longDate(action.on)} (${BANKRUPTCY_ENDS[action.how].toLowerCase()}). Collection can go ahead again; late emails to the borrower start again with the next one.`, event: "bankruptcy.ended" }] : [];
    }
    case "referForeclosure": case "foreclosureStep": case "stopForeclosure": {
      const deal = loan(action.dealId);
      if (!deal?.foreclosure) return [];
      const on = longDate(action.on);
      const what = action.t === "referForeclosure" ? `It was referred to the foreclosure attorney on ${on}.`
        : action.t === "stopForeclosure" ? (action.why === "deed_in_lieu" ? `The borrower gave LendHous a deed in lieu of foreclosure on ${on}, so the property is now bank-owned.` : `The foreclosure was dismissed on ${on}.`)
        : action.step === "judgment" ? `The court entered a final judgment of foreclosure on ${on} and set the sale for ${longDate(action.judgment!.saleOn)}.`
        : action.step === "sale_held" ? `The foreclosure sale was held on ${on}, and ${action.sale?.winner === "lendhous" ? "LendHous" : "a third party"} won it.`
        : action.step === "certificate_of_title" ? `The property is bank-owned from ${on}.` : "";
      return what ? holdersOf(deal).map((holder) => ({ ...holder, subject: `Foreclosure update: ${deal.loanNumber}`, body: `${deal.loanNumber}: ${what}`, event: "foreclosure.update" })) : [];
    }
    case "saleProceeds": case "sellReo": {
      const deal = loan(action.dealId);
      // Closing it out lets its capital go, so who held it comes from before.
      const held = before.deals.find((item) => item.id === action.dealId);
      if (!deal) return [];
      const what = action.t === "saleProceeds" ? `The clerk paid ${dollars(action.amount)} from the foreclosure sale of ${deal.loanNumber} on ${longDate(action.on)}` : `The bank-owned property from ${deal.loanNumber} sold on ${longDate(action.on)} for ${dollars(action.price)}`;
      return [
        { to: "team", dealId: deal.id, subject: `${action.t === "saleProceeds" ? "Foreclosure sale money in" : "Bank-owned property sold"}: ${deal.loanNumber}`, body: `${what}. Send each partner its share from the Capital page.`, event: "foreclosure.closed" },
        ...holdersOf(held).map((holder) => ({ ...holder, subject: `A loan you hold is closed out: ${deal.loanNumber}`, body: `${what}. Your share follows under your agreement, and your statement shows it.`, event: "foreclosure.closed" })),
      ];
    }
    case "sendMessage":
      if (action.side === "internal") return [];
      return action.side === "team"
        ? [{ to: "borrower", dealId: action.dealId, subject: `New message about ${number(action.dealId)}`, body: "You have a new message from the LendHous team. Sign in to read it.", event: "message.team" }, { to: "broker", dealId: action.dealId, subject: `New message about ${number(action.dealId)}`, body: "You have a new message from the LendHous team. Sign in to read it.", event: "message.team" }]
        : [{ to: "team", subject: `New message about ${number(action.dealId)}`, body: `${action.from} sent a message. Sign in to read it.`, event: "message.client" }];
    case "sendTeaser":
      return action.partnerIds.map((firmId) => ({ to: "partner" as const, firmId, subject: "A new deal fits your buy box", body: "LendHous sent you a new deal. Sign in to review it.", event: "teaser.sent" }));
    case "bid":
      return [{ to: "team", subject: `New bid: ${number(action.bid.dealId)}`, body: "A partner lender responded to a teaser.", event: "bid.received" }];
    case "partnerFundsSent": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const funding = deal?.partnerFunding;
      return deal && funding ? [{ to: "team", dealId: deal.id, subject: `Partner funds sent: ${deal.loanNumber}`, body: `${action.by} says the partner's share of ${dollars(funding.amount)} was wired on ${longDate(action.sentOn)} (reference ${action.reference || "not given"}). Confirm it arrived in escrow on the loan's Closing tab; the loan can't fund until it has.`, event: "partner_funds.sent" }] : [];
    }
    case "partnerFundsReceived": {
      const deal = after.deals.find((item) => item.id === action.dealId);
      const funding = deal?.partnerFunding;
      return deal && funding ? [{ to: "partner", firmId: funding.partnerId, subject: `Your funds arrived: ${deal.loanNumber}`, body: `LendHous confirmed your share of ${dollars(funding.amount)} arrived in escrow on ${longDate(action.on)}. You'll hear when the loan funds.`, event: "partner_funds.received" }] : [];
    }
    case "acceptBid": {
      const bid = after.bids.find((item) => item.id === action.bidId);
      return bid ? [{ to: "partner", firmId: bid.partnerId, subject: "Your bid was accepted", body: "LendHous accepted your bid. Sign in to see the full deal room.", event: "bid.accepted" }] : [];
    }
    case "offerLoan":
      return [{ to: "team", subject: "New offer on a loan for sale", body: `A loan buyer offered ${action.pricePct.toFixed(2)}. Sign in to review it.`, event: "offer.received" }];
    case "decideOffer": {
      const offer = after.offers.find((item) => item.id === action.offerId);
      return offer ? [{ to: "buyer", firmId: offer.buyerId, subject: action.accept ? "Your offer was accepted" : "Your offer was declined", body: action.accept ? "LendHous accepted your offer. Sign in to see the loan file and closing steps." : "LendHous declined your offer on a loan.", event: action.accept ? "offer.accepted" : "offer.declined" }] : [];
    }
    default:
      return [];
  }
}

/** Sends them. A failed alert never undoes the change it was about, and notify() keeps a copy in the app. */
export async function sendAlerts(before: Book, after: Book, action: BookAction) {
  for (const alert of alertsFor(before, after, action)) {
    try {
      const link = `\n\nSign in: ${origin()}/login`;
      if (alert.to === "team") {
        // The owners hear about everything; a loan's own officer and processor hear about theirs too.
        const dealId = alert.dealId ?? ("dealId" in action ? action.dealId : undefined);
        const deal = after.deals.find((item) => item.id === dealId);
        // Someone covering for a colleague who's away hears about that colleague's loans too (lib/replies.ts).
        await notifyTeam(alert.subject, alert.body + link, alert.event, undefined, [...teamEmails(deal), ...coverEmails(deal, after.away, serviceDay(after))], deal ? { url: `/admin/deals/${deal.id}`, loan: deal.loanNumber } : {});
        continue;
      }
      if (alert.to === "email") {
        if (alert.email) await notify(alert.email, alert.subject, alert.body, { eventCode: alert.event });
        continue;
      }
      if (alert.to === "user") {
        const account = alert.userId ? await prisma.user.findUnique({ where: { id: alert.userId }, select: { email: true, deletedAt: true } }) : null;
        if (account && !account.deletedAt) await notify(account.email, alert.subject, alert.body + link, { eventCode: alert.event, url: "/admin/borrower" });
        continue;
      }
      const deal = after.deals.find((item) => item.id === alert.dealId);
      const accounts = alert.to === "borrower"
        ? await prisma.user.findMany({ where: { id: deal?.borrowerId ?? "" }, select: { email: true } })
        : await prisma.user.findMany({ where: { OR: [{ id: (alert.to === "broker" ? deal?.brokerId : alert.firmId) ?? "" }, { organizationId: (alert.to === "broker" ? deal?.brokerId : alert.firmId) ?? "" }] }, select: { email: true } });
      // A notification on a phone opens the page it's about (lib/push.ts).
      const url = alert.to === "borrower" && deal ? `/admin/borrower/${deal.id}` : alert.to === "broker" && deal ? `/admin/broker/deals/${deal.id}` : alert.to === "partner" ? "/admin/partner/portfolio" : alert.to === "buyer" ? "/admin/buyer/portfolio" : undefined;
      // Partners and buyers see a loan by its number on their portfolio, so the number groups their notices too.
      for (const account of accounts) await notify(account.email, alert.subject, alert.body + link, { eventCode: alert.event, ...(url ? { url } : {}), ...(deal ? { loan: deal.loanNumber } : {}) });
    } catch (error) {
      console.error("[lendhous-alerts] could not send an alert:", error);
    }
  }
}
