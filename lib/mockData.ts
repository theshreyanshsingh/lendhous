/**
 * SEEDED MOCK DATA — 100% FAKE. Every person, company, address and number below is invented for the demo.
 * Names are tagged "(FAKE)" / "Sample" / "Demo" on purpose so nobody mistakes them for real records.
 */
import type { Application, BuyBox, Product } from "./engine";
import type { PropertyRecords } from "./property-records";

export type LoanStatus =
  | "submitted" | "initial_review" | "underwriting" | "term_sheet_issued" | "term_sheet_accepted" | "conditions"
  | "clear_to_close" | "closing" | "funded" | "servicing_current" | "servicing_delinquent" | "matured" | "default" | "paid_off"
  // Foreclosed: the property is LendHous's (bank-owned) until it's sold (lib/collections.ts).
  | "reo"
  // An application that ended before funding: turned down by the team, or called off by the borrower.
  | "declined" | "withdrawn";
export type CapitalStatus = "not_started" | "recommended" | "teaser_out" | "bids_in" | "reserved" | "committed" | "funded";
export type DocStatus = "requested" | "uploaded" | "in_review" | "accepted" | "rejected" | "waived";

/** stage: when a document has to be in. Unset means before clear to close; "funding" before the money goes out; "post_close" after. */
export interface Doc {
  id: string; name: string; category: string; status: DocStatus; fileName?: string; note?: string; documentId?: string; stage?: "funding" | "post_close";
  /** The day it was accepted, which decides whether it can carry over to the borrower's next loan (lib/repeat-borrower.ts). */
  acceptedOn?: string;
  /** The earlier loan it was accepted on, when it carried over. */
  carriedFrom?: string;
  /** The loan whose copy the borrower chose to send for this one, for the team to review again (lib/doc-sorting.ts). */
  reusedFrom?: string;
  /** When the borrower last sent it, which starts the review clock (lib/sla.ts). */
  uploadedAt?: string;
  /** Only if it applies to this borrower: shown as such, and listed after what's needed. */
  optional?: boolean;
  /** What the team still needs, said when it sent the document back. */
  teamNote?: string;
  /** The borrower added it without being asked. */
  addedBy?: "borrower";
  /** Why it was asked for near closing, or again after the borrower sent it, as the borrower sees it (lib/late-asks.ts). */
  asked?: AskedWhy;
}
/** The reason given for an ask that came late or asks again for something already sent, and the manager who said yes. */
export interface AskedWhy { reason: string; late: boolean; again?: string; approvedBy?: string; at: string }
/** Someone who personally guarantees the loan. Everyone owning 20% or more of the borrowing entity should be one. */
export interface Guarantor { name: string; ownershipPct: number; fico: number; citizenship: "us" | "resident" | "foreign" }
/** A deal the borrower says they've done. Staff check it against its settlement statement before it counts for pricing. */
export interface TrackDeal { id: string; address: string; kind: "flip" | "rental" | "build"; completed: string; purchasePrice: number; salePrice?: number; verified?: boolean }
export interface Declarations { bankruptcy: boolean; foreclosure: boolean; delinquent: boolean; judgments: boolean; lawsuit: boolean; felony: boolean; borrowedDownPayment: boolean; explanation: string }
/** Who stands behind a loan and their history (lib/credit.ts). */
export interface Sponsor { entityState: string; guarantors: Guarantor[]; trackRecord: TrackDeal[]; declarations: Declarations }
/** A credit officer's sign-off. Pricing then uses only the experience they verified. */
export interface CreditReview { by: string; at: string; note: string; verifiedDeals: number }
export interface Allocation { sourceId: string; amount: number }
/** A partner lender's share of a loan and its money for closing (Spec P7, lib/partner-funding.ts). */
export interface PartnerFunding {
  partnerId: string; amount: number;
  /** Of that, what comes from the partner's money rolled over from loans that paid off, so it isn't wired again. */
  fromCredit?: number;
  /** The partner sends its share of the holdback draw by draw, as each is released, rather than all of it at closing. */
  drawsAsReleased?: boolean;
  sent?: { on: string; reference: string; by: string; at: string };
  received?: { on: string; by: string; at: string };
  /** Where to send it: the verified escrow wire. Only in the winning partner's own copy of the loan, never stored. */
  sendTo?: { beneficiary: string; bankName: string; routing: string; account: string; reference: string; verifiedOn: string };
}
/** Someone at LendHous on a loan, as they were when assigned: the borrower sees how to reach them. */
export interface TeamMember { id: string; name: string; email: string; phone: string; title: string }
/** The demo's own team. The demo seats sign in with these emails, so "Mine" works for them. */
export const DEMO_TEAM: TeamMember[] = [
  { id: "demo-olivia", name: "Olivia Owner (FAKE)", email: "olivia.owner@lendhous.test", phone: "(954) 555-0101", title: "Owner" },
  { id: "demo-uma", name: "Uma Underwriter (FAKE)", email: "uma.underwriter@lendhous.test", phone: "(954) 555-0102", title: "Underwriter" },
  { id: "demo-pat", name: "Pat Processor (FAKE)", email: "pat.processor@lendhous.test", phone: "(954) 555-0103", title: "Processor" },
];
/** When a loan moved into a stage. */
export interface StageEntry { status: LoanStatus; at: string }
export interface Deal {
  id: string; loanNumber: string; borrowerId: string; borrowerName: string; entityName: string;
  address: string; city: string; zip: string; app: Application; status: LoanStatus; daysInStage: number;
  capitalStatus: CapitalStatus; route?: "in_house" | "partner" | "split"; allocations: Allocation[];
  teaserSentTo: string[]; docs: Doc[]; source: string; contractorIsGtAffiliate?: boolean;
  disbursedDraws?: number; nextPaymentDue?: string; paymentsLate?: number; exitStrategy: string; closingDate: string;
  scope?: ScopeLine[]; scopeSummary?: string; brokerId?: string; brokerPoints?: number; termSheetSignedBy?: string; termSheetSignedAt?: string;
  /** Every term sheet sent, oldest first (Spec A9, B16). The borrower sees only the newest. */
  termSheets?: TermSheet[];
  /** What has to happen before the loan documents, before funding, and after closing (Spec A10, B17). */
  conditions?: LoanCondition[];
  /** Florida construction lien protections for draws (Fla. Stat. ch. 713): the contractor, the Notice of Commencement, notices to owner. */
  lienFile?: LienFile;
  /** Building permits for the budget lines that need them (lib/permits.ts), and lines the team says need none, with why. */
  permits?: Permit[];
  permitWaivers?: { scopeId: string; reason: string; by: string; at: string }[];
  /** The property's insurance on every loan, the flood zone that decides whether flood cover is needed, and renewals sent in (lib/insurance.ts). */
  insurance?: InsuranceFile;
  /** When the application became complete, which starts Reg B's 30 days (12 CFR 1002.9(a)(1)). */
  completed?: { at: string; on: string; by: string };
  /** The borrowing business's gross revenue in its last fiscal year, which decides which notice rule applies (1002.9(a)(3)). */
  revenue?: { amount: number; year: number; by: string; at: string };
  /** The notice of a decline (Reg B adverse action), its deadline, and any written request for the reasons. */
  adverseAction?: AdverseAction;
  /** Keep this loan's records past the retention period: an investigation, enforcement or lawsuit is pending (1002.12(b)(4)). */
  legalHold?: { reason: string; by: string; at: string };
  /** Photos of the property sent with the quote, the application or from the portal. The files are encrypted Documents. */
  propertyPhotos?: { id: string; name: string; at: string; by: string }[];
  /** Pricing outside the matrix asked for by an underwriter, and an owner's answer (Spec A9). */
  pricingException?: PricingException;
  /** People who approved funding this loan. It always takes two different people (Spec 6, dual control). */
  fundingApprovers?: string[];
  sponsor?: Sponsor; creditReview?: CreditReview;
  /** Money received, in the order it was recorded. A reversed payment stays listed but no longer counts. */
  payments?: LoanPayment[];
  /** Each monthly payment's amount, fixed once it falls due, so a later draw doesn't change what an earlier month owed. */
  bills?: Bill[];
  waivedFees?: FeeWaiver[];
  /** Payments due before this date were paid before payments were recorded here. */
  boardedThrough?: string;
  /** The day lateness and maturity were last checked. The nightly job moves it forward. */
  servicedThrough?: string;
  /** Which maturity notices (days before) have gone out. */
  maturityNotices?: number[];
  /** Why an application was declined or withdrawn, and the stage it was in. Cleared if it's reopened. */
  closure?: Closure;
  /** Every default declared on the loan, oldest first. The last one is open until it's cured. */
  defaults?: DefaultCase[];
  extensions?: LoanExtension[];
  /** Changes to the loan's terms in a workout: a new rate, the arrears added to principal, more months (lib/modifications.ts). */
  modifications?: LoanModification[];
  /** Collections (lib/collections.ts): each call, text, letter or visit, the promises to pay, and the notices sent and how they arrived. */
  contacts?: CollectionContact[];
  promises?: PromiseToPay[];
  notices?: CollectionNotice[];
  /** Bankruptcy filings by the borrower or a guarantor. While one is open the automatic stay pauses collection. */
  bankruptcies?: Bankruptcy[];
  /** Money paid out to protect the loan (attorney's fees, court costs, taxes, insurance, upkeep): owed back at payoff. */
  advances?: Advance[];
  /** Costs the borrower paid back outside a payoff, as when bringing the loan current. */
  advancesRepaid?: { id: string; amount: number; on: string; reference: string; by: string; at: string }[];
  /** The foreclosure case, and the property once it's LendHous's (REO). */
  foreclosure?: Foreclosure;
  reo?: Reo;
  /** The money that paid the loan off, and the release of the mortgage after it. */
  paidOff?: Payoff;
  /** Who's closing the loan: the title company or closing attorney. */
  closing?: ClosingAgent;
  titleLink?: TitleLink;
  /** The borrower's insurance agent's link (lib/insurance-agent.ts): the same shape as the title company's. */
  insuranceLink?: TitleLink;
  /** The general contractor's link for draws (lib/contractor-link.ts): lien waivers, invoices and when each draw is paid. */
  contractorLink?: TitleLink;
  /** The appraisal from order to report, and a second look at a low value (lib/appraisals.ts). */
  appraisal?: import("./appraisals").AppraisalFile;
  /** Wire instructions for funding, oldest first. Only the newest is live; a change replaces it and has to be verified again. */
  wires?: WireInstruction[];
  /** The verified wire the funding approvals were given on. A new wire clears them. */
  fundingWireId?: string;
  /** Sanctions (OFAC) screenings of the people and company on the loan, oldest first. */
  screenings?: Screening[];
  /** Each stage the loan moved into and when, oldest first. Loans started before this was kept begin partway through. */
  stages?: StageEntry[];
  /** Who works the loan (lib/loan-team.ts). */
  team?: { officer?: TeamMember; processor?: TeamMember };
  /** A partner lender's share and its money for closing. */
  partnerFunding?: PartnerFunding;
  /** The broker's fee as paid, once it is (lib/brokers.ts). Until then it's expected from the points. */
  brokerFeePaid?: { amount: number; on: string; reference: string; by: string; at: string };
  /** The broker whose referral link brought this borrower, and when (lib/brokers.ts). */
  referredBy?: { brokerId: string; on: string };
  /** Where the property is on the map, from the Census Bureau's geocoder (lib/geocode.ts), for checking photos' locations. */
  geo?: { lat: number; lng: number; at: string };
  /** The property's last recorded sale, entered by the processor, for the price-jump check (lib/risk.ts). */
  lastSale?: { price: number; on: string; by: string; at: string };
  /** The property's public records, looked up from its address when the application came in (lib/property-lookup.ts). Staff only. */
  records?: PropertyRecords;
  /** What FEMA's flood map says at the property's point (lib/flood-zones.ts). Not mapped isn't the same as no risk. */
  floodMap?: FloodMap;
  /**
   * A rental portfolio loan's properties (lib/portfolio.ts): the loan is sized on their values, rents and costs added
   * up, and the first one's address stands for the loan on lists. Releases are properties let go as the loan is paid down.
   */
  properties?: PortfolioProperty[];
  releases?: PropertyRelease[];
  /** Partners' shares moved partway through the loan, and partners' shares of draws as they're released (lib/capital-moves.ts). */
  transfers?: ShareTransfer[];
  drawCalls?: DrawCall[];
  /** A storm whose forecast cone covered the property passed then: draws need an inspection from after it (lib/storms.ts). */
  stormHold?: { stormId: string; name: string; passedAt: string };
  /** The team's updates on the loan for the partners and buyers who hold it, and a workout it declared (lib/investor-updates.ts). */
  investorUpdates?: { id: string; text: string; by: string; at: string }[];
  workout?: { since: string; note: string; by: string; at: string };
  /** The borrower's answer to "how likely are you to recommend us?", at closing and at payoff (lib/surveys.ts). */
  surveys?: { stage: "funded" | "paid_off"; score: number; comment: string; at: string; followUp?: { note: string; by: string; at: string } }[];
  /** Budget moved between lines after funding, and overruns found at inspections (lib/budget.ts). */
  changeOrders?: ChangeOrder[];
  overruns?: Overrun[];
  /** The borrower whose referral link brought this one, the bonus it earns them once it funds, and its payment (lib/referrals.ts). */
  friendReferral?: { referrerId: string; referrerName: string; on: string; bonus: number; paid?: { amount: number; on: string; reference: string; by: string; at: string } };
  /** The borrower's choice to show this loan on the website's "Recently funded" list (lib/showcase.ts). Off unless they turn it on. */
  showcase?: { on: boolean; by: string; at: string };
  /** How the borrower says the loan will end, and when they said it (lib/exit-plans.ts). */
  exitPlan?: import("./exit-plans").ExitPlan;
  /** Only in a partner's or buyer's copy of a loan it holds, worked out by the server (lib/holder-view.ts); never stored. */
  holderWatch?: import("./holder-view").HolderWatch;
  /** The days before maturity the borrower has been asked for that plan. */
  exitAsked?: number[];
  /** The LendHous loan this one refinances: it's paid off from this loan's money when this one funds. */
  refinances?: string;
  /** The borrower's title/escrow and insurance agents, as they gave them (lib/borrower-docs.ts). */
  agents?: Partial<Record<import("./borrower-docs").AgentRole, import("./borrower-docs").AgentContact>>;
  /** Who's selling the property on a purchase, for the checks against someone posing as the owner (lib/seller-checks.ts). */
  seller?: SellerFile;
  /** What each PDF sent for the loan says about the software that made and saved it (lib/pdf-signals.ts). Team only. */
  fileChecks?: FileCheck[];
  /** The property's tax parcels and each year's bill as last checked with the county (lib/property-taxes.ts). */
  taxes?: { parcels: string[]; checks: TaxCheck[]; reminded?: string[] };
  /** A condo's building: its age, inspections, reserves and the association's debts (lib/condo-check.ts). */
  condo?: CondoFile;
  /** On a rental, the processor's review of its leases and tenants (lib/occupancy.ts). */
  leaseReview?: LeaseReview;
  /** Answers for Florida's limits on buyers from countries of concern, SB 264 (lib/sb264.ts). */
  sb264?: Sb264Answers;
  /** Changes to the accepted terms sent to the borrower, oldest first (lib/term-changes.ts). */
  termChanges?: TermChange[];
  /** The draft settlement statement's lender lines, checked against the agreed terms before funding. */
  settlement?: SettlementCheck;
  /** Conditions and documents asked for late, waiting for a manager or decided (lib/late-asks.ts). Team only. */
  lateAsks?: LateAsk[];
  /** Each move of the target closing date, oldest first (lib/closing-moves.ts). */
  closingMoves?: ClosingMove[];
  /** The team marked the borrower's or broker's last message as needing no reply (lib/replies.ts). */
  replyHandled?: { at: string; by: string };
  /** Each time construction advances stopped, the notices sent, and when they started again (lib/stop-advance.ts). */
  advanceStops?: AdvanceStop[];
  /** The days the borrower was asked for an update on a stalled project (lib/project-pace.ts). */
  paceAsked?: string[];
}
/** Construction advances stopped before the work was done, and Florida's notice to the contractor and lienors (713.3471). */
export interface AdvanceStop {
  on: string; reason: import("./stop-advance").StopReason; note: string; by: string; at: string;
  notices: { key: string; name: string; sentOn: string; method: import("./stop-advance").NoticeMethod; by: string; at: string }[];
  resumed?: { on: string; note: string; by: string; at: string };
}
/** A member of the team away on these days, and who covers their loans meanwhile (lib/replies.ts). The id is the member's. */
export interface AwayNotice { id: string; name: string; email: string; from: string; until: string; backup: TeamMember; by: string; at: string }
/** Each buyer's domicile and status, where the borrowing entity is from, and the property's answers (lib/sb264.ts). */
export interface Sb264Answers {
  people: { name: string; domicile: string; status: "citizen" | "permanent_resident" | "other"; visa: "non_tourist" | "asylum" | "none" }[];
  /** Where the borrowing entity is organized or has its main place of business: "US", or a country's code. */
  entityCountry: string;
  acres?: number;
  militaryWithin5: "yes" | "no" | "unknown";
  /** Within 10 miles of a military installation or critical infrastructure facility (692.201). */
  sensitiveWithin10: "yes" | "no" | "unknown";
  agricultural: boolean;
  by: string; at: string;
}
/** What the processor finds on a condo's building, from the association's documents and the local building department. */
export interface CondoFile {
  association: string;
  /** Habitable stories, and the units in the association. */
  stories: number; units: number;
  /** The year of the building's certificate of occupancy. */
  coYear: number;
  /** The local building department wants the first milestone inspection at 25 years (near salt water, for one). */
  at25: boolean;
  /** The last milestone inspection's phase 1, and a phase 2 where phase 1 found substantial structural deterioration. */
  milestone?: { phase1On?: string; phase2On?: string; repairsDone?: boolean };
  /** The last structural integrity reserve study. */
  sirsOn?: string;
  reservesPaused: boolean;
  /** The unit's share of a special assessment still being paid. */
  assessment?: { monthly: number; endsOn?: string };
  associationLoan: boolean;
  /** Its official records are on a website, as an association of 25 or more units must post them. */
  websitePosted: boolean;
  by: string; at: string;
}
/** One parcel's tax bill for a year, as someone found it on the county tax collector's site on a day. */
export interface TaxCheck {
  id: string; parcel: string; year: number; amount?: number;
  status: "paid" | "unpaid" | "delinquent" | "certificate_sold";
  paidOn?: string; checkedOn: string; note: string; by: string; at: string;
}
/**
 * The seller on a purchase, as the processor finds it in the tax roll, the deed and the contract. Someone posing as the
 * owner of a lot that's owned free and clear by someone who lives elsewhere is the commonest seller fraud in Florida.
 */
export interface SellerFile {
  name: string;
  /** Where the tax roll sends the owner's bill. */
  mailingAddress: string;
  /** The tax roll sends the bill somewhere other than the property. */
  absentee: boolean;
  /** No mortgage on record, so no lender's payoff vouches for the owner. */
  freeAndClear: boolean;
  /** The day the seller took title, from the deed. */
  ownedSince?: string;
  /** How anyone on the deal has reached the seller. */
  contact: SellerContact;
  /** Who notarizes the seller's deed. */
  notary: SellerNotary;
  /** Whether the seller's money goes to an account in the seller's own name. */
  proceeds: "own_account" | "other_account" | "unknown";
  /** The seller is pressing for a fast close or an all-cash buyer. */
  rushed: boolean;
  /** A letter to the owner at the tax roll's address asking them to confirm the sale, and their answer. */
  rollLetter?: { sentOn: string; answer?: "confirmed" | "denied"; answeredOn?: string };
  by: string; at: string;
}
export type SellerContact = "in_person" | "video" | "phone" | "written_only" | "none";
export type SellerNotary = "title_company" | "online_notary" | "seller_chosen" | "unknown";
export type SellerIdMethod = "in_person_id" | "id_and_selfie" | "online_notary";
/** One PDF's own record of how it was made: the software, its dates and how often it was saved again. */
export interface FileCheck {
  documentId: string; fileName: string;
  /** What it was sent as: the document, condition or policy. */
  label: string;
  at: string;
  software: string[];
  created?: string; modified?: string;
  /** Times it was saved again after it was first made. */
  saves: number;
  encrypted?: boolean; signed?: boolean;
  flags: { level: "warn" | "note"; text: string }[];
}
/** A title company's search of the records since the mortgage was recorded, for one draw (lib/title-updates.ts). */
export interface TitleUpdate {
  id: string;
  /** Nothing new recorded against the property. */
  clean: boolean;
  /** The last day of the records searched. */
  through: string;
  /** What was found, when something was. */
  found: string;
  fileName?: string; documentId?: string;
  by: string; at: string;
  via: "title" | "team";
}
export interface ClosingAgent {
  company: string; contact: string; phone: string; email: string; fileNumber: string;
  /** The title company's word that the loan money reached its escrow account (Spec T3). */
  fundsReceived?: { amount: number; on: string; by: string; at: string };
  /** The seller's identity, checked by the title company without relying on contact details the seller gave (lib/seller-checks.ts). */
  sellerVerified?: { method: SellerIdMethod; note: string; by: string; at: string };
  /** Where the mortgage was recorded, once it was. */
  recording?: { on: string; reference: string; by: string; at: string };
}
/** The title company's secure link (Spec T1–T3): who it went to and until when. The token itself is never kept. */
export interface TitleLink { sentTo: string; email: string; sentBy: string; sentAt: string; expiresAt: string; status: "open" | "off" }
export interface WireInstruction {
  id: string; bankName: string; routing: string; account: string; beneficiary: string; reference: string;
  /** How the instructions arrived. Never by email. */
  source: string;
  enteredBy: string; enteredAt: string;
  /** The call-back: a number found independently, not one printed on the instructions. */
  verification?: { by: string; at: string; phone: string; phoneSource: string; spokeWith: string };
  replaced?: { by: string; at: string };
}
export type ScreeningRole = "entity" | "borrower" | "guarantor" | "principal";
export interface ScreeningHit { uid: number; name: string; type: string; program: string; score: number }
export interface Screening {
  id: string; at: string; by: string;
  /** When the same result was last confirmed, by a later check that found nothing new. */
  checkedAt: string;
  /** The sanctions list it was checked against: when it was downloaded, and how many names it had. */
  list: { fetchedAt: string; names: number };
  subjects: { name: string; role: ScreeningRole; hits: ScreeningHit[] }[];
  status: "clear" | "review" | "cleared" | "match";
  decided?: { by: string; at: string; reason: string };
}
/** A sent notice or statement: when, how, to whom, and how sending went. */
export interface NoticeSent { sentOn: string; sentAt: string; by: string; method: "email" | "mail"; to: string[]; result?: "sent" | "logged" | "failed" }
export interface AdverseAction {
  decidedAt: string; decidedOn: string;
  /** The principal reasons, specific (1002.9(b)(2)), at most four. */
  reasons: string[];
  /** Over $1 million in revenue: notice in a reasonable time, and the reasons only on a written request (1002.9(a)(3)(ii)). */
  large: boolean;
  dueOn: string;
  notice?: NoticeSent;
  /** The applicant's written request for the reasons, and when the statement is due. */
  request?: { receivedOn: string; by: string; at: string; dueOn: string };
  statement?: NoticeSent;
}
export interface Closure { outcome: "declined" | "withdrawn"; reason: string; note: string; by: string; at: string; from: LoanStatus }
export type DefaultKind = "monetary" | "maturity" | "covenant" | "insurance_lapse" | "tax_delinquency";
export interface DefaultCase { kind: DefaultKind; effectiveOn: string; note: string; by: string; at: string; cured?: { by: string; at: string; note: string } }
/** More time on a loan (Spec 8.4): asked for, approved by two people, then signed and paid for before the maturity moves. */
export interface LoanExtension {
  id: string; months: number; reason: string; requestedBy: string; requestedAt: string; fee: number;
  /** The maturity it extends from, fixed when it's asked for. */
  fromMaturity: string;
  status: "requested" | "approved" | "declined" | "executed"; approvers: string[];
  declined?: { by: string; at: string; reason: string };
  executed?: { by: string; at: string; on: string; method: PaymentMethod; reference: string };
}
/**
 * A change to a funded loan's terms in a workout (lib/modifications.ts): a new rate, the payments and fees behind added to
 * principal or the fees waived, more months. Two people approve it, then it's signed and takes effect from the 1st of
 * that month. What it changed is fixed when it's signed.
 */
export interface LoanModification {
  id: string;
  /** The new note rate, or none to keep the rate. */
  rate?: number;
  /** Add the payments behind (and the late fees, unless they're waived) to principal. */
  capitalize: boolean;
  waiveFees: boolean;
  /** Months added to the maturity (short-term loans). */
  months?: number;
  /** proposedOn is the servicing day it was proposed, which the signing can't be before. */
  reason: string; proposedBy: string; proposedAt: string; proposedOn: string;
  status: "proposed" | "approved" | "declined" | "executed"; approvers: string[];
  declined?: { by: string; at: string; reason: string };
  executed?: {
    on: string; effectiveOn: string; reference: string; by: string; at: string;
    fromRate: number; toRate: number; fromMaturity: string; toMaturity: string; fromPayment: number; newPayment: number;
    /** The payments added to principal, by due date, and the late fees added or waived, by the payment they were on. */
    capitalizedDues: string[]; capitalizedPayments: number;
    fees: { due: string; amount: number }[]; capitalizedFees: number; waivedFees: number;
    /** Where the payments stood once it was signed: the rows through effectiveOn count as made. */
    afterPayments: number;
  };
}
export type ContactChannel = "call" | "text" | "email" | "letter" | "visit";
export type ContactOutcome = "reached" | "left_message" | "no_answer" | "wrong_number" | "refused";
/** One try at reaching the borrower about a late loan, and how it went. */
export interface CollectionContact { id: string; on: string; channel: ContactChannel; with: string; outcome: ContactOutcome; note: string; by: string; at: string }
/** The borrower's word that a payment is coming: kept once that much has arrived by the day, broken if not. */
export interface PromiseToPay { id: string; amount: number; madeOn: string; dueBy: string; note: string; by: string; at: string; cancelled?: { by: string; at: string; reason: string } }
export type NoticeKind = "late" | "default" | "acceleration" | "maturity_demand";
export type DeliveryMethod = "certified_mail" | "first_class" | "overnight" | "hand" | "email";
/** A collection notice and the proof it arrived: the return receipt or tracking, or why it came back. */
export interface CollectionNotice {
  id: string; kind: NoticeKind; sentOn: string; method: DeliveryMethod; to: string; tracking: string;
  /** What the notice said was owed, and for a notice of default the day the borrower has until to cure it. */
  amount: number; cureBy?: string;
  by: string; at: string;
  delivered?: { on: string; proof: string; by: string; at: string };
  returned?: { on: string; reason: string; by: string; at: string };
}
/** A bankruptcy case. The automatic stay (11 U.S.C. 362) stops collection from the day it's filed until it ends. */
export interface Bankruptcy {
  id: string; debtor: string; chapter: 7 | 11 | 13; caseNumber: string; court: string; filedOn: string; by: string; at: string;
  /** The day LendHous's proof of claim was filed with the court. */
  claimFiledOn?: string;
  ended?: { on: string; how: "dismissed" | "discharged" | "relief_from_stay" | "closed"; by: string; at: string };
}
export type AdvanceKind = "attorney" | "court" | "title" | "service" | "taxes" | "insurance" | "hoa" | "utilities" | "repairs" | "preservation" | "commission" | "other";
/** Money paid out on a loan or its property. Before LendHous owns it, it's owed back at payoff; after, it's a carrying cost. */
export interface Advance { id: string; on: string; kind: AdvanceKind; amount: number; note: string; by: string; at: string }
/** The steps of a Florida foreclosure, which is in court (Fla. Stat. ch. 702 and 45.031). */
export type ForeclosureStep = "complaint_filed" | "served" | "default_entered" | "judgment" | "sale_held" | "certificate_of_title";
export interface Foreclosure {
  attorney: string; referredOn: string; by: string; at: string;
  caseNumber?: string; county?: string;
  steps: { step: ForeclosureStep; on: string; note: string; by: string; at: string }[];
  /** The final judgment's amount and the sale date the court set. */
  judgment?: { amount: number; saleOn: string };
  /** Who won at the sale and for how much. LendHous bids its judgment; a third party's bid pays the loan. */
  sale?: { on: string; winner: "lendhous" | "third_party"; amount: number };
  /** The case stopped without a sale: paid off, brought current, modified, dismissed, or the deed taken instead. */
  stopped?: { on: string; why: "reinstated" | "paid_off" | "modified" | "dismissed" | "deed_in_lieu"; note: string; by: string; at: string };
}
/** A property LendHous owns after a foreclosure or a deed in lieu, until it's sold, and what the loan came to then. */
export interface Reo {
  since: string; how: "certificate_of_title" | "deed_in_lieu"; by: string; at: string;
  owed: { principal: number; interest: number; fees: number; advances: number };
  value?: number;
  listed?: { on: string; price: number; by: string };
  sold?: { on: string; price: number; closingCosts: number; reference: string; by: string; at: string };
  /** Who's living there, and the sheriff's removal of anyone there unlawfully (lib/occupancy.ts). */
  occupancy?: ReoOccupancy;
}
export interface ReoOccupancy {
  checkedOn: string; state: "unknown" | "vacant" | "former_owner" | "tenant" | "squatter"; note: string;
  /** The conditions of Fla. Stat. 82.036(2) the team has confirmed, by key. */
  confirmed?: import("./occupancy").SheriffCondition[];
  sheriff?: { filedOn: string; county: string; outcome?: "removed" | "refused"; outcomeOn?: string };
  by: string; at: string;
}
/** The processor's review of a rental's leases and tenants: red flags found, and two parts of the lease file. */
export interface LeaseReview { flags: import("./occupancy").TenantFlag[]; emailAddendum: "yes" | "no" | "na"; floodDisclosure: "yes" | "no" | "na"; note: string; by: string; at: string }
export interface Payoff {
  amount: number; receivedOn: string; method: PaymentMethod; reference: string; by: string; at: string;
  /** A third party's winning bid at the foreclosure sale: it ends the loan even when it's short of what was owed. */
  foreclosureSale?: { saleOn: string; shortfall: number };
  /** What the payoff came to on the day it arrived. Anything over it is owed back to the borrower. */
  owed: number;
  /** Paid on a payoff letter that came to less than the payoff: the mortgage is released, and the rest is still owed. */
  letter?: { payoffId: string; number: number; total: number; shortfall: number };
  release?: { sentOn?: string; recordedOn?: string; reference: string; by: string };
}
/** "reserve": interest paid from the loan's own interest reserve (lib/budget.ts), not money the borrower sent. */
export type PaymentMethod = "wire" | "ach" | "check" | "other" | "reserve";
export interface LoanPayment { id: string; amount: number; receivedOn: string; method: PaymentMethod; reference: string; by: string; at: string; reversed?: { by: string; at: string; reason: string } }
export interface Bill { due: string; amount: number }
export interface FeeWaiver { due: string; by: string; at: string; reason: string }
/** One division of a project's rehab or construction budget. Draws are requested against these. */
/** A line of the rehab budget. The one with id "contingency" is set aside for surprises and only spent by moving it (lib/budget.ts). */
export interface ScopeLine { id: string; division: string; budget: number; released: number }
/** A building permit, from the city's or county's permit search: the lines it covers and where it stands. */
export interface Permit {
  id: string; number: string; jurisdiction: string; scopeIds: string[]; status: "applied" | "issued" | "finaled" | "expired";
  issuedOn?: string; expiresOn?: string; finaledOn?: string; by: string; at: string;
}
/** Budget moved between lines of a funded loan's scope (lib/budget.ts): asked for by the borrower or the team, decided by the team. */
export interface ChangeOrder {
  id: string; from: string; to: string | "new"; newDivision?: string; amount: number; reason: string;
  /** The borrower's new estimate of the after-repair value, if the change moves it. */
  arv?: number;
  by: string; byTeam: boolean; at: string; status: "requested" | "approved" | "declined"; decided?: { by: string; at: string; note: string };
}
/** Work costing more than its line's budget, found at an inspection. Until it's covered the loan is out of balance. */
export interface Overrun { id: string; amount: number; scopeId?: string; note: string; by: string; at: string; covered?: { by: string; at: string; how: string } }
/** observedPct is the inspection's; claimedPct is how far along the borrower says the line is when they ask (0 to 1). */
export interface DrawRequestLine { scopeId: string; requested: number; observedPct?: number; claimedPct?: number }
/** A photo the borrower took for one budget line from their phone, with where and when (lib/photo-checks.ts). */
export interface DrawPhoto { id: string; scopeId: string; name: string; at: string; takenAt?: string; lat?: number; lng?: number; documentId?: string; sha256?: string; dhash?: string }
export type DrawPayee = "borrower" | "contractor" | "joint";
/** A receipt or a short video the borrower sent with a draw, or an invoice from the contractor's link (lib/draw-attachments.ts). */
export interface DrawAttachment { id: string; kind: "receipt" | "video" | "invoice"; name: string; documentId?: string; scopeId?: string; at: string; by?: string }
export interface DrawRequest {
  id: string; dealId: string; requestedAt: string; by: string; note: string; contact: string; photos: string[]; lines: DrawRequestLine[];
  status: "submitted" | "inspecting" | "inspected" | "approved" | "funded" | "rejected"; approved?: number; approvers: string[]; reason?: string; fundedAt?: string; photoIds?: string[];
  /** The borrower's photos by budget line, from the line-by-line request on their phone. */
  linePhotos?: DrawPhoto[];
  /** Receipts and short videos sent with the request. */
  attachments?: DrawAttachment[];
  /** Who the released money was paid to (lib/draw-payee.ts). Unset is the borrower, as before. */
  payee?: DrawPayee;
  /** Lien waivers sent for this draw (Fla. Stat. 713.20), and for the last draw the contractor's final payment affidavit (713.06(3)(d)). */
  waivers?: LienWaiver[]; affidavit?: FinalAffidavit;
  /** Marked as the last draw, which takes final waivers and the affidavit. A draw that uses up the holdback is the last anyway. */
  final?: boolean;
  /** An owner's release past the lien-law holds listed, with why. */
  override?: { by: string; at: string; reason: string; holds: string[] };
  /** When it was approved or turned down, which stops its clock (lib/sla.ts). */
  decidedAt?: string;
  /** Who recorded the inspection, and how: the team, or a third-party inspector through their link (lib/photo-checks.ts). */
  inspection?: { by: string; at: string; requestId?: string; notes: string; method?: "desk" | "site" };
  /**
   * How the work is checked (lib/draw-review.ts): the team reviewing the borrower's photos at a desk, or an inspector's
   * visit, and the fee for it, kept from the money released. A desk review the team sends on to an inspector says why.
   */
  path?: "desk" | "inspector"; fee?: number;
  escalated?: { by: string; at: string; reason: string };
  /** The contractor's sign-off through their photo link that the work on these lines is done as the photos show. */
  contractorSigned?: { name: string; at: string; requestId: string };
  /** The title company's search since recording, asked for before this draw goes out (lib/title-updates.ts). */
  titleCheck?: { asked?: { by: string; at: string; to: string }; updates: TitleUpdate[] };
}
export interface LienFile {
  contractor?: string;
  noc?: { recordedOn: string; reference: string; expiresOn: string; commencedOn?: string; lenderNamed: boolean; mortgageFirst?: boolean; by: string; at: string };
  /** When the mortgage was recorded, if the title company's link didn't record it. */
  mortgageRecordedOn?: string;
  notices: NoticeToOwner[];
  /** Where the one policy lived before every loan had its own insurance file. Read by policiesOf, moved out on the next save or nightly check. */
  insurance?: { kind: "builders_risk" | "hazard"; carrier: string; policy: string; expiresOn: string; by: string; at: string; remindedOn?: string; lapseNoticeOn?: string };
}
/** One property on a rental portfolio loan. */
export interface PortfolioProperty {
  id: string; address: string; city: string; zip: string; county: string; propertyType: "sfr" | "2_4" | "condo" | "townhome";
  value: number; monthlyRent: number; taxesAnnual: number; insuranceAnnual: number; hoaMonthly?: number;
  geo?: { lat: number; lng: number; at: string }; floodMap?: FloodMap;
  released?: { on: string; releaseId: string };
}
/** A property let go from a portfolio loan: the release price paid to principal, interest on it to the day, and the new payment. */
export interface PropertyRelease { id: string; propertyId: string; on: string; principal: number; interest: number; afterPayments: number; newPayment: number; reference: string; by: string; at: string }
export interface FloodMap { mapped: boolean; zone: string; sfha: boolean; subtype?: string; at: string }
export type PolicyKind = "hazard" | "windstorm" | "flood" | "builders_risk";
/** One policy on the property, the newest of its kind. */
export interface InsurancePolicy {
  kind: PolicyKind; carrier: string; policy: string; expiresOn: string;
  /** Dwelling (or building) coverage in dollars, if it was entered. */
  coverage?: number;
  /** A hazard or builder's risk policy that covers windstorm too, so no separate wind policy is needed. */
  windIncluded?: boolean;
  /** LendHous is named as mortgagee and loss payee (ISAOA/ATIMA). Undefined on policies saved before this was asked. */
  mortgagee?: boolean;
  /** Written by Citizens Property Insurance (lib/florida-insurance.ts). Unset reads the carrier's name. */
  citizens?: boolean;
  /** A flood policy from the federal program (NFIP) or a private insurer (Fla. Stat. 627.715). */
  program?: "nfip" | "private";
  fileName?: string; documentId?: string;
  by: string; at: string;
  /** When the borrower and the team were told it ends soon, and that it lapsed. */
  remindedOn?: string; lapseNoticeOn?: string;
}
/** A renewed or replacement policy the borrower sent in, for the team to check before it counts. */
export interface InsuranceRenewal {
  id: string; kind: PolicyKind; carrier: string; policy: string; expiresOn: string;
  fileName: string; documentId?: string; by: string; at: string;
  status: "submitted" | "accepted" | "returned";
  /** Sent by the borrower's insurance agent through their link (lib/insurance-agent.ts), with what the policy says and how it checked. */
  via?: "agent";
  effectiveOn?: string; coverage?: number; windIncluded?: boolean; program?: "nfip" | "private";
  checks?: import("./insurance-agent").PolicyCheck[];
  decided?: { by: string; at: string; note: string };
}
export interface InsuranceFile {
  policies: InsurancePolicy[];
  /** Whether the property is in a special flood hazard area (FEMA zones A and V), which makes flood insurance required. */
  flood?: { sfha: boolean; zone: string; by: string; at: string; source?: "fema" };
  renewals?: InsuranceRenewal[];
  /** A condo's association and who insures its building (lib/florida-insurance.ts). */
  association?: { carrier: string; citizens: boolean; by: string; at: string };
  /** The uniform mitigation verification form's answers (lib/wind-mitigation.ts). */
  mitigation?: MitigationForm;
  /** On a purchase, the seller's flood disclosure (Fla. Stat. 689.302). */
  sellerFlood?: FloodDisclosure;
}
/** The uniform mitigation verification inspection form (OIR-B1-1802), as signed by a licensed inspector (Fla. Stat. 627.711). */
export interface MitigationForm {
  inspectedOn: string; inspector: string;
  /** Built under the 2001 Florida Building Code or later. */
  builtToCode: boolean;
  /** Every roof covering meets the Florida Building Code. */
  roofCovering: boolean;
  roofDeck: "A" | "B" | "C" | "D" | "other";
  roofToWall: "toe_nails" | "clips" | "single_wraps" | "double_wraps" | "structural" | "unknown";
  roofShape: "hip" | "flat" | "other";
  /** Secondary water resistance under the roof covering. */
  swr: boolean;
  openings: "all" | "some" | "none";
  by: string; at: string;
}
/** A flood disclosure as the seller gave it: whether it was given, and its three answers. */
export interface FloodDisclosure { given: boolean; flooding?: boolean; claim?: boolean; assistance?: boolean; by: string; at: string }
/** A notice to owner from a lienor not hired by the borrower directly (713.06(2)). Each one needs a waiver for every draw after it. */
export interface NoticeToOwner { id: string; lienor: string; role: "subcontractor" | "supplier" | "sub_subcontractor" | "other"; servedOn: string; by: string; at: string }
export interface LienWaiver {
  id: string; partyKey: string; party: string; kind: "progress" | "final"; fileName: string; documentId?: string; sentBy: string; sentAt: string;
  /** Sent through the contractor's link (lib/contractor-link.ts) rather than by the borrower or the team. */
  via?: "contractor";
  /** Checked against the statutory form: through what date and for how much, and whether it's conditional on the check clearing (713.20(7)). */
  checked?: { by: string; at: string; throughOn?: string; amount: number; conditional: boolean };
  rejected?: { by: string; at: string; reason: string };
}
export interface FinalAffidavit { fileName: string; documentId?: string; sentBy: string; sentAt: string; via?: "contractor"; checked?: { by: string; at: string; unpaidLienors: boolean } }
/** sha256 and dhash: the photo's fingerprints, worked out by the browser that sent it, to find it again (lib/photo-checks.ts). */
export interface RequestPhoto { id: string; scopeId: string; shot: string; name: string; at: string; takenAt?: string; lat?: number; lng?: number; sha256?: string; dhash?: string }
/** stormId: the property's condition after a storm passed (lib/storms.ts), not finished work. */
export interface PhotoRequest { id: string; dealId: string; drawId?: string; stormId?: string; to: string; email?: string; who: "contractor" | "borrower" | "inspector"; scopeIds: string[]; sentBy: string; byTeam?: boolean; sentAt: string; expiresAt: string; status: "open" | "received" | "off"; finishedAt?: string; finishedBy?: string; note?: string; photos: RequestPhoto[] }
export type ConditionCategory = "prior_to_docs" | "prior_to_funding" | "post_closing";
export type ConditionOwner = "borrower" | "processor" | "underwriter" | "title";
/** A standard condition in the library (Spec A23). Loans get the ones for their product when they start clearing conditions. */
export interface ConditionTemplate {
  id: string; title: string; detail: string; category: ConditionCategory; owner: ConditionOwner; needsUpload: boolean;
  /** The products it applies to; empty means all. */
  products: Product[];
  /** Only for a rental let this way: on a lease, or by the night (Airbnb, VRBO). Unset applies to both. */
  rental?: "long_term" | "short_term";
  /** Days from being added to when it's due. */
  dueDays: number; active: boolean; version: number; updatedBy: string; updatedAt: string;
}
export interface LoanCondition {
  id: string; templateId?: string; title: string; detail: string; category: ConditionCategory; owner: ConditionOwner; needsUpload: boolean;
  dueOn?: string; status: "open" | "submitted" | "cleared" | "waived"; addedBy: string; addedAt: string;
  files: { documentId?: string; fileName: string; at: string; by: string }[];
  /** Sent back to open, with what was wrong. */
  returned?: { by: string; at: string; reason: string };
  cleared?: { by: string; at: string; note: string };
  waived?: { by: string; at: string; reason: string };
  /** Why it was asked for near closing, or again (lib/late-asks.ts). */
  asked?: AskedWhy;
}
/** A condition or document asked for late by someone who needs a manager's yes, waiting for it (lib/late-asks.ts). */
export interface LateAsk {
  id: string; kind: "condition" | "doc";
  condition?: import("./conditions").ConditionInput;
  doc?: { name: string; category: string };
  reason: string; by: string; at: string;
  status: "pending" | "approved" | "declined";
  decided?: { by: string; at: string; note: string };
}
/** A change to the loan's numbers after the borrower accepted the term sheet, sent to them to agree to (lib/term-changes.ts). */
export interface TermChange {
  id: string; changes: Partial<Application>;
  /** What it moves, as it was sent. */
  lines: { key: string; label: string; before: number; after: number }[];
  reason: string; by: string; at: string;
  status: "proposed" | "agreed" | "declined" | "withdrawn";
  answer?: { by: string; at: string; signedName?: string; note?: string };
}
/** The draft settlement statement's lender lines, as the title company or the team typed them in (lib/term-changes.ts). */
export interface SettlementCheck {
  figures: Partial<Record<"loanAmount" | "points" | "lenderFees" | "brokerFee" | "interestReserve" | "docStamps" | "intangibleTax", number>>;
  by: string; at: string; via: "title" | "team";
  /** Someone who approves funding saying why a difference is right, for these figures. */
  explained?: { reason: string; by: string; at: string };
}
/** The closing date moving, why, and who or what it waits on (lib/closing-moves.ts). */
export interface ClosingMove { id: string; from: string; to: string; party: import("./closing-moves").DelayParty; reason: string; by: string; at: string }
/** What a term sheet offers, fixed when it's sent. */
export interface TermSheetTerms {
  noteAmount: number; initialAdvance: number; holdback: number; financedReserve: number;
  rate: number; pointsPct: number; points: number; lenderFees: number; termMonths: number; monthlyPayment: number; cashToClose: number;
  interestReserve: "none" | "financed"; accrual: "full_boat" | "dutch"; prepay: string;
  /** A broker's fee, which the borrower pays at closing: on the term sheet so every borrower-paid fee is disclosed. */
  brokerPoints?: number; brokerFee?: number;
}
/** An exception to the pricing matrix: the rate and points asked for, why they're outside it, and who approved them. */
export interface PricingException {
  rate: number; points: number; termMonths: number; reasons: string[]; note: string; requestedBy: string; requestedAt: string;
  status: "pending" | "approved" | "declined"; decidedBy?: string; decidedAt?: string; decision?: string;
}
/** One rate-and-points choice on a term sheet, with what it does to the loan. */
export interface BuyDownChoice { points: number; rate: number; noteAmount: number; monthlyPayment: number; pointsDollars: number; cashToClose: number }
export interface TermSheet {
  version: number; issuedAt: string; issuedOn: string; issuedBy: string;
  /** The last day it can be accepted. */
  expiresOn: string;
  status: "sent" | "accepted" | "changes_requested" | "declined" | "expired" | "superseded";
  pricingVersion: string; terms: TermSheetTerms;
  /** The matrix's room for this loan when it was sent, and the approved exception if it went outside it. */
  matrix: { rate: [number, number]; points: [number, number] };
  exception?: PricingException;
  /** What was still needed from the borrower when it was sent. */
  conditions: string[];
  /**
   * The rate-and-points choices the borrower can accept instead (lib/buy-down.ts), each priced when it was sent: more points
   * for a lower rate, or fewer for a higher one. Only when the terms are inside the matrix.
   */
  buyDowns?: BuyDownChoice[];
  /** The rate and points it was sent with, when the borrower accepted one of the other choices. */
  boughtDown?: { rate: number; pointsPct: number };
  /** The day the borrower was reminded it's about to expire. */
  remindedOn?: string;
  response?: { at: string; by: string; signedName?: string; note?: string };
}
/** How a payoff request arrived, which decides the day it counts as received (Fla. Stat. 701.04(1)(f)). */
export type PayoffChannel = "portal" | "web_form" | "email" | "fax" | "mail" | "courier";
/** One payoff letter (an estoppel letter in the statute's words): the figures as of the day it was issued, good through a date. */
export interface PayoffLetter {
  number: number; issuedAt: string; issuedOn: string; issuedBy: string; goodThrough: string;
  principal: number; accrued: number; defaultAccrued: number; fees: number; credit: number; perDiem: number; total: number;
  /** Costs advanced to protect the loan and not yet repaid. Letters from before these were kept have none. */
  advances?: number;
  rate: number; interestFrom: string; interestDays: number; defaultRate?: number; defaultFrom?: string; defaultDays?: number;
  /** The letter this one corrects or brings forward, and why. */
  replaces?: number; reason?: string;
  delivery?: { to: string[]; result: "sent" | "logged" | "failed"; at: string };
}
export interface PayoffRequest {
  id: string; dealId: string; goodThrough: string;
  /** The estimate when it was asked for. The letters hold the figures that count. */
  principal: number; accrued: number; defaultAccrued?: number; fees?: number; advances?: number; credit?: number; perDiem: number; total: number;
  requestedAt: string; by: string; status: "requested" | "sent" | "paid" | "refused";
  /** The day it counts as received, which starts the 10 days. Requests from before this was kept use requestedAt. */
  receivedOn?: string; channel?: PayoffChannel;
  /** Who asked and where the letter goes. A request from the borrower's portal has no email: it goes to their sign-in. */
  requester?: { kind: "borrower" | "title" | "other"; name: string; company?: string; email?: string; phone?: string; fileNumber?: string };
  /** What has to be checked before a letter goes out: someone else's written authority, or that it's really the borrower. */
  check?: { status: "pending" | "accepted"; note: string; documentId?: string; fileName?: string; by?: string; at?: string };
  loggedBy?: string; note?: string;
  letters?: PayoffLetter[];
  refused?: { by: string; at: string; reason: string };
}
export interface LoanMessage {
  id: string; dealId: string; from: string; side: "team" | "borrower" | "broker" | "internal"; text: string; at: string;
  /** A file sent with it. A demo browser keeps the name only; on a real account it's an encrypted Document. */
  files?: { name: string; documentId?: string }[];
}
export interface Broker {
  id: string; name: string;
  /** Where the firm stands (lib/brokers.ts). Only an approved one can send deals; one on file from before the program has none. */
  status?: "applied" | "approved" | "suspended";
  /** The broker agreement as signed, with what the firm told LendHous about itself. */
  application?: { legalName: string; entityState: string; principals: string[]; nmls: string; license: string; agreementVersion: string; signedName: string; signedAt: string; ip: string };
  /** OFAC screening of the firm and its principals when it applied. */
  screening?: Screening;
  approved?: { by: string; at: string; reason?: string };
  suspended?: { by: string; at: string; reason: string };
  /** The code in the broker's referral link (/start?ref=…). */
  referralCode?: string;
  /** The firm's formation documents and certificate of good standing, sent with its application. The files are encrypted Documents. */
  docs?: { kind: "articles" | "good_standing"; documentId: string; fileName: string; at: string }[];
  /** How the brokerage shows on the quotes and term sheets it hands clients; LendHous is still named as the lender (lib/broker-program.ts). */
  brand?: { name: string; phone: string; email: string; website: string };
  /** The largest loan its own pre-qualification letters may name, set by an owner. Unset: it issues none. */
  letterLimit?: number;
  /** The lessons of LendHous's broker course it has passed, and when it finished (lib/broker-kit.ts). */
  training?: { done: string[]; finishedAt?: string };
}
export interface CapitalSource { id: string; name: string; type: "gt_balance_sheet" | "gt_credit_line" | "partner_lender"; commitment: number; baseDeployed: number; baseUnfunded: number; lineUndrawn?: number; orgId?: string }
/** A firm whose money LendHous takes: its owners and officers as the team entered them, and its sanctions screening (lib/ofac.ts). */
export interface InvestorChecks {
  principals?: string[];
  screening?: Screening;
  /** What kind of investor the firm is, which decides whether selling it a loan or a share is licensed activity (lib/investor-status.ts). */
  investorStatus?: InvestorStatus;
}
/** The kinds of investor Florida's definition of an institutional investor names (Fla. Stat. 494.001), or none of them. */
export type InvestorBasis = "accredited_investor" | "licensed_lender" | "depository_institution" | "reit" | "insurance_company" | "real_estate_company" | "none";
export type InvestorEntity = "individual" | "llc" | "corporation" | "partnership" | "trust" | "fund" | "other";
export interface InvestorStatus {
  entity: InvestorEntity;
  basis: InvestorBasis;
  /** For an accredited investor, which test it meets (SEC Rule 501(a)). */
  how?: string;
  /** The firm's own word, or checked: a CPA's, attorney's, broker-dealer's or adviser's letter, or a verification service. */
  evidence: "self_certified" | "verified";
  verifiedBy?: string;
  /** The day it was certified or verified, and the day it runs out. */
  on: string; expiresOn: string;
  /** The name typed by the person certifying for the firm. */
  signedName?: string;
  /** Organized in, run from or owned by someone domiciled in a country of concern (SB 264, lib/sb264.ts). */
  foreignPrincipal?: boolean;
  by: string; at: string;
}
/** What a partner wants done with its money when a loan it holds pays off (lib/capital-moves.ts). */
export type RolloverChoice = "send" | "principal" | "all";
/** A partner's money from a loan that paid off: what's rolled into its next loan, and what LendHous sends it. */
export interface PayoffProceeds { id: string; dealId: string; loanNumber: string; on: string; principal: number; interest: number; choice: RolloverChoice; rolled: number; toSend: number; sent?: { on: string; reference: string; by: string; at: string } }
export interface Partner extends InvestorChecks {
  id: string; name: string; ndaSigned: boolean; buyBox: BuyBox;
  rollover?: { choice: RolloverChoice; by: string; at: string };
  proceeds?: PayoffProceeds[];
  /** Sends its share of each draw as it's released (set by the team, per its participation agreement). */
  fundsDraws?: boolean;
  /** How it holds its shares, and who gets them if a person holding in their own name dies (lib/partner-holding.ts). */
  holding?: PartnerHolding;
}
/** Someone named to receive a partner's shares: a person, or a trust by its name, date and trustee. pct is of the group. */
export interface Beneficiary { id: string; kind: "person" | "trust"; name: string; relationship?: string; trustee?: string; trustDate?: string; pct: number }
export type IraType = "traditional" | "roth" | "sep" | "simple";
/**
 * In the partner's own name, or by a self-directed IRA: then each share is titled to the custodian for the IRA owner, and
 * money from it goes to the custodian. Beneficiaries are for a person holding in their own name; an IRA's are named with
 * its custodian.
 */
export interface PartnerHolding {
  kind: "own" | "ira";
  ira?: { custodian: string; owner: string; type: IraType; account: string };
  primary: Beneficiary[];
  contingent: Beneficiary[];
  by: string; at: string;
}
/** since and until: the days a partner took over a share from another, or handed its own on (lib/capital-moves.ts). */
export interface Bid { id: string; dealId: string; partnerId: string; pct: number; lenderRate: number; lenderPoints: number; conditions: string; status: "submitted" | "accepted" | "declined" | "withdrawn"; type: "bid" | "accept_as_offered" | "transfer"; at: string; since?: string; until?: string }
/** A partner's share moved to another partner, or back to LendHous, partway through a loan, at par plus interest to the day. */
export interface ShareTransfer { id: string; from: string; to: string; pct: number; on: string; principal: number; holdback: number; accrued: number; perDiem: number; price: number; rate: number; by: string; at: string; settled?: { on: string; reference: string; by: string; at: string } }
/** A partner's share of a released draw, which LendHous paid out and the partner sends in. */
export interface DrawCall { id: string; drawId: string; partnerId: string; amount: number; calledOn: string; dueOn: string; sent?: { on: string; reference: string; by: string; at: string }; received?: { on: string; by: string; at: string } }
/** A firm that buys funded loans from LendHous. Partner lenders fund deals before closing; these buy them after. */
export interface LoanBuyer extends InvestorChecks { id: string; name: string; ndaSigned: boolean; buyBox: BuyBox }
/** A funded loan LendHous has put up for sale. Prices are a percent of the unpaid balance (100 = par). */
export interface LoanSale {
  id: string; dealId: string; askPct: number; listedAt: string; status: "listed" | "sold" | "withdrawn"; soldTo?: string; soldPct?: number; soldAt?: string;
  /** The loan's tape row, worked out by the server from the whole loan for a buyer who sees only part of it (lib/loan-tape.ts). */
  tape?: Record<string, string | number>;
}
export interface LoanOffer { id: string; saleId: string; buyerId: string; pricePct: number; note: string; atAsk: boolean; status: "submitted" | "accepted" | "declined"; at: string }

export const BORROWER_ID = "b-alex";
/** The partner organization the demo partner seat (pia.partner@lendhous.test) acts for. */
export const DEMO_PARTNER_ID = "p-a";
/** The firm the demo buyer seat (bella.buyer@lendhous.test) acts for. */
export const DEMO_BUYER_ID = "buy-a";
/** The brokerage the demo broker seat (bea.broker@lendhous.test) acts for. */
export const DEMO_BROKER_ID = "brk-a";

/** The demo's sample file names for documents that are in, so a borrower's own documents page has something to show. */
const DEMO_FILES: Record<string, string> = { id: "Drivers license.pdf", entity: "Operating agreement.pdf", ein: "EIN letter CP-575.pdf", contract: "Purchase contract.pdf", sow: "Scope of work.xlsx", bank: "Bank statements.pdf", insurance: "Insurance binder.pdf", track: "Settlement statements.pdf" };
const withDemoFile = (doc: Doc): Doc => (doc.status === "requested" || doc.status === "waived" ? doc : { ...doc, fileName: DEMO_FILES[doc.id] });
const stdDocs = (overrides: Partial<Record<string, DocStatus>> = {}): Doc[] => [
  { id: "id", name: "Government ID (each guarantor)", category: "Identity", status: overrides.id ?? "accepted" },
  { id: "entity", name: "LLC Articles + Operating Agreement", category: "Entity", status: overrides.entity ?? "accepted" },
  { id: "ein", name: "EIN letter (IRS CP-575)", category: "Entity", status: overrides.ein ?? "uploaded" },
  { id: "contract", name: "Purchase contract (fully executed)", category: "Property", status: overrides.contract ?? "accepted" },
  { id: "sow", name: "Scope of work / rehab budget", category: "Property", status: overrides.sow ?? "in_review" },
  { id: "bank", name: "Bank statements (2 most recent months)", category: "Liquidity", status: overrides.bank ?? "requested" },
  { id: "insurance", name: "Insurance binder (lender as mortgagee)", category: "Closing", status: overrides.insurance ?? "requested" },
  { id: "track", name: "Track record proof (HUD / closing statements)", category: "Experience", status: overrides.track ?? "requested" },
].map(withDemoFile);

const fundedDocs = stdDocs({ ein: "accepted", sow: "accepted", bank: "accepted", insurance: "accepted", track: "accepted" });

const flip = (o: Partial<Application>): Application => ({
  product: "fix_flip", purpose: "purchase", county: "Broward", state: "FL", propertyType: "sfr", occupancy: "vacant",
  purchasePrice: 300_000, rehab: 100_000, arv: 550_000, interestReserve: "none", accrual: "full_boat",
  fico: 720, verifiedDeals: 3, liquidity: 150_000, valuationSource: "borrower_estimate", ...o,
});

export const seedDeals: Deal[] = [
  { id: "d1", loanNumber: "LH-DEMO-1001", borrowerId: BORROWER_ID, borrowerName: "Alex Sample (FAKE)", entityName: "Sample Flips LLC (FAKE)", address: "123 Example St", city: "Hollywood", zip: "33020", source: "wholesale",
    app: flip({ valuationSource: "bpo" }), status: "underwriting", daysInStage: 2, capitalStatus: "recommended", allocations: [], teaserSentTo: [], docs: stdDocs(), exitStrategy: "Sell", closingDate: "2026-11-13" },
  { id: "d2", loanNumber: "LH-DEMO-1002", borrowerId: BORROWER_ID, borrowerName: "Alex Sample (FAKE)", entityName: "Sample Flips LLC (FAKE)", address: "456 Placeholder Ave", city: "Fort Lauderdale", zip: "33311", source: "web_quote",
    app: flip({ purchasePrice: 410_000, rehab: 140_000, arv: 760_000, fico: 745, verifiedDeals: 6, valuationSource: "appraisal", accrual: "dutch", liquidity: 210_000 }), status: "servicing_current", daysInStage: 41, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: stdDocs({ ein: "accepted", sow: "accepted", bank: "accepted", insurance: "accepted", track: "accepted" }), disbursedDraws: 70_000, nextPaymentDue: "2026-11-01", exitStrategy: "Sell", closingDate: "2026-09-04" },
  { id: "d3", loanNumber: "LH-DEMO-1003", borrowerId: "b-jordan", borrowerName: "Jordan Demo (FAKE)", entityName: "Demo Holdings LLC (FAKE)", address: "789 Mockingbird Ln", city: "Miami", zip: "33147", source: "broker",
    app: flip({ county: "Miami-Dade", purchasePrice: 1_150_000, rehab: 450_000, arv: 2_300_000, fico: 770, verifiedDeals: 14, liquidity: 600_000, valuationSource: "appraisal" }), status: "conditions", daysInStage: 5, capitalStatus: "teaser_out", allocations: [], teaserSentTo: ["p-a", "p-b"], docs: stdDocs({ bank: "accepted" }), exitStrategy: "Sell", closingDate: "2026-11-06", brokerId: DEMO_BROKER_ID, brokerPoints: 1 },
  { id: "d4", loanNumber: "LH-DEMO-1004", borrowerId: "b-casey", borrowerName: "Casey Testcase (FAKE)", entityName: "Testcase Rentals LLC (FAKE)", address: "22 Sample Ct", city: "Pembroke Pines", zip: "33024", source: "realty",
    app: { ...flip({}), product: "dscr", purchasePrice: 350_000, rehab: 0, arv: 350_000, monthlyRent: 3_200, taxesAnnual: 6_000, insuranceAnnual: 4_800, fico: 735, verifiedDeals: 4, liquidity: 120_000, occupancy: "tenant", valuationSource: "appraisal" }, status: "term_sheet_issued", daysInStage: 3, capitalStatus: "teaser_out", allocations: [], teaserSentTo: ["p-c"], docs: stdDocs({ sow: "waived" }), exitStrategy: "Hold", closingDate: "2026-11-20" },
  { id: "d5", loanNumber: "LH-DEMO-1005", borrowerId: "b-riley", borrowerName: "Riley Placeholder (FAKE)", entityName: "Placeholder Builders LLC (FAKE)", address: "5 Fictional Way", city: "Boca Raton", zip: "33432", source: "referral",
    app: { ...flip({}), product: "ground_up", county: "Palm Beach", purchasePrice: 260_000, landValue: 260_000, hardCosts: 520_000, softCosts: 60_000, rehab: 580_000, arv: 1_250_000, groundUpBuilds: 2, verifiedDeals: 8, fico: 705, liquidity: 260_000, valuationSource: "appraisal" }, status: "underwriting", daysInStage: 9, capitalStatus: "teaser_out", allocations: [], teaserSentTo: ["p-a"], docs: stdDocs({ sow: "rejected" }), exitStrategy: "Sell", closingDate: "2026-12-01", contractorIsGtAffiliate: true },
  { id: "d6", loanNumber: "LH-DEMO-1006", borrowerId: "b-morgan", borrowerName: "Morgan Mockup (FAKE)", entityName: "Mockup Ventures LLC (FAKE)", address: "901 Notreal Blvd", city: "Cape Coral", zip: "33904", source: "ad",
    app: flip({ county: "Lee", purchasePrice: 210_000, rehab: 90_000, arv: 360_000, fico: 668, verifiedDeals: 1, liquidity: 45_000 }), status: "initial_review", daysInStage: 1, capitalStatus: "not_started", allocations: [], teaserSentTo: [], docs: stdDocs({ entity: "uploaded", contract: "uploaded" }), exitStrategy: "Sell", closingDate: "2026-11-25" },
  { id: "d7", loanNumber: "LH-DEMO-1007", borrowerId: "b-taylor", borrowerName: "Taylor Fakename (FAKE)", entityName: "Fakename Capital LLC (FAKE)", address: "64 Imaginary Rd", city: "Pompano Beach", zip: "33060", source: "wholesale",
    app: { ...flip({}), product: "bridge", purchasePrice: 480_000, rehab: 0, arv: 480_000, fico: 752, verifiedDeals: 7, liquidity: 220_000, valuationSource: "appraisal" }, status: "clear_to_close", daysInStage: 2, capitalStatus: "committed", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: stdDocs({ ein: "accepted", sow: "waived", bank: "accepted", insurance: "accepted", track: "accepted" }), exitStrategy: "Refi", closingDate: "2026-10-23" },
  { id: "d8", loanNumber: "LH-DEMO-1008", borrowerId: "b-sam", borrowerName: "Sam Example (FAKE)", entityName: "Example Homes LLC (FAKE)", address: "3 Dummy Dr", city: "West Palm Beach", zip: "33407", source: "web_quote",
    app: flip({ county: "Palm Beach", purchasePrice: 255_000, rehab: 75_000, arv: 430_000, fico: 698, verifiedDeals: 2, liquidity: 95_000 }), status: "term_sheet_accepted", daysInStage: 4, capitalStatus: "reserved", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: stdDocs(), exitStrategy: "Sell", closingDate: "2026-11-10" },
  { id: "d9", loanNumber: "LH-DEMO-1009", borrowerId: "b-quinn", borrowerName: "Quinn Sample (FAKE)", entityName: "Quinn Flips LLC (FAKE)", address: "410 Test Harbor Way", city: "Hollywood", zip: "33019", source: "web_quote",
    app: flip({ purchasePrice: 340_000, rehab: 110_000, arv: 640_000, fico: 742, verifiedDeals: 9, liquidity: 190_000, valuationSource: "appraisal", accrual: "dutch" }), status: "servicing_current", permits: [{ id: "pmt-d9", number: "BLD-26-0412 (FAKE)", jurisdiction: "City of Hollywood", scopeIds: ["plumbing", "electrical", "hvac", "structural"], status: "issued", issuedOn: "2026-07-20", expiresOn: "2027-01-16", by: "Demo processor", at: "2026-07-21T15:00:00Z" }], daysInStage: 150, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, disbursedDraws: 65_000, nextPaymentDue: "2026-11-01", exitStrategy: "Sell", closingDate: "2026-05-12" },
  { id: "d10", loanNumber: "LH-DEMO-1010", borrowerId: "b-drew", borrowerName: "Drew Example (FAKE)", entityName: "Example Rentals LLC (FAKE)", address: "77 Sample Palm Ct", city: "Coral Springs", zip: "33065", source: "broker",
    app: { ...flip({}), product: "dscr", purchasePrice: 420_000, rehab: 0, arv: 420_000, monthlyRent: 3_900, taxesAnnual: 7_200, insuranceAnnual: 5_400, fico: 758, verifiedDeals: 6, liquidity: 180_000, occupancy: "tenant", valuationSource: "appraisal" }, status: "servicing_current", daysInStage: 240, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, nextPaymentDue: "2026-11-01", exitStrategy: "Hold", closingDate: "2026-02-20", brokerId: DEMO_BROKER_ID, brokerPoints: 1 },
  { id: "d11", loanNumber: "LH-DEMO-1011", borrowerId: "b-avery", borrowerName: "Avery Mock (FAKE)", entityName: "Mock Bridge Partners LLC (FAKE)", address: "1200 Pretend Ave", city: "Miami", zip: "33130", source: "referral",
    app: { ...flip({}), product: "bridge", county: "Miami-Dade", purchasePrice: 620_000, rehab: 0, arv: 620_000, fico: 731, verifiedDeals: 5, liquidity: 260_000, valuationSource: "appraisal" }, status: "servicing_current", daysInStage: 120, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, nextPaymentDue: "2026-11-01", exitStrategy: "Refi", closingDate: "2026-06-30" },
  { id: "d12", loanNumber: "LH-DEMO-1012", borrowerId: "b-blake", borrowerName: "Blake Notreal (FAKE)", entityName: "Notreal Builders LLC (FAKE)", address: "8 Fiction Pt", city: "Delray Beach", zip: "33444", source: "referral",
    app: { ...flip({}), product: "ground_up", county: "Palm Beach", purchasePrice: 300_000, landValue: 300_000, hardCosts: 640_000, softCosts: 70_000, rehab: 710_000, arv: 1_450_000, groundUpBuilds: 3, verifiedDeals: 10, fico: 724, liquidity: 320_000, valuationSource: "appraisal" }, status: "servicing_current", permits: [{ id: "pmt-d12", number: "PB-26-11873 (FAKE)", jurisdiction: "Palm Beach County", scopeIds: ["site", "framing", "mechanical", "exterior"], status: "issued", issuedOn: "2026-05-02", expiresOn: "2027-05-02", by: "Demo processor", at: "2026-05-03T15:00:00Z" }], daysInStage: 200, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, disbursedDraws: 290_000, nextPaymentDue: "2026-11-01", exitStrategy: "Sell", closingDate: "2026-04-08" },
  { id: "d13", loanNumber: "LH-DEMO-1013", borrowerId: "b-kai", borrowerName: "Kai Placeholder (FAKE)", entityName: "Placeholder Homes LLC (FAKE)", address: "39 Invented Ter", city: "Lauderhill", zip: "33313", source: "web_quote",
    app: flip({ purchasePrice: 230_000, rehab: 70_000, arv: 400_000, fico: 684, verifiedDeals: 2, liquidity: 70_000, valuationSource: "appraisal" }), status: "servicing_delinquent", daysInStage: 33, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, disbursedDraws: 55_000, nextPaymentDue: "2026-10-01", paymentsLate: 2, exitStrategy: "Sell", closingDate: "2026-03-17" },
  { id: "d14", loanNumber: "LH-DEMO-1014", borrowerId: "b-rowan", borrowerName: "Rowan Demo (FAKE)", entityName: "Rowan Renovations LLC (FAKE)", address: "250 Sample Shore Dr", city: "Deerfield Beach", zip: "33441", source: "wholesale",
    app: flip({ purchasePrice: 290_000, rehab: 85_000, arv: 520_000, fico: 736, verifiedDeals: 5, liquidity: 130_000, valuationSource: "appraisal" }), status: "servicing_current", daysInStage: 280, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: `buyer:${DEMO_BUYER_ID}`, amount: 0 }], teaserSentTo: [], docs: fundedDocs, disbursedDraws: 85_000, nextPaymentDue: "2026-11-01", exitStrategy: "Sell", closingDate: "2026-01-15" },
  { id: "d15", loanNumber: "LH-DEMO-1015", borrowerId: "b-emery", borrowerName: "Emery Testcase (FAKE)", entityName: "Testcase Holdings LLC (FAKE)", address: "16 Mock Canal Rd", city: "Fort Lauderdale", zip: "33301", source: "broker",
    app: { ...flip({}), product: "bridge", purchasePrice: 395_000, rehab: 0, arv: 395_000, fico: 718, verifiedDeals: 4, liquidity: 140_000, valuationSource: "appraisal" }, status: "closing", daysInStage: 1, capitalStatus: "committed", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: stdDocs({ ein: "accepted", sow: "waived", bank: "accepted", insurance: "accepted", track: "accepted" }), exitStrategy: "Refi", closingDate: "2026-11-03", brokerId: DEMO_BROKER_ID, brokerPoints: 0.75 },
  { id: "d16", loanNumber: "LH-DEMO-1016", borrowerId: "b-harper", borrowerName: "Harper Mockup (FAKE)", entityName: "Mockup Homes LLC (FAKE)", address: "904 Nowhere Pl", city: "Sunrise", zip: "33322", source: "web_quote",
    app: flip({ purchasePrice: 275_000, rehab: 60_000, arv: 470_000, fico: 712, verifiedDeals: 3, liquidity: 90_000 }), status: "submitted", daysInStage: 0, capitalStatus: "not_started", allocations: [], teaserSentTo: [], docs: stdDocs({ id: "requested", entity: "requested", contract: "uploaded", sow: "requested" }), exitStrategy: "Sell", closingDate: "2026-12-05" },
  { id: "d17", loanNumber: "LH-DEMO-1017", borrowerId: "b-logan", borrowerName: "Logan Fakename (FAKE)", entityName: "Fakename Flips LLC (FAKE)", address: "51 Sample Bay Dr", city: "Margate", zip: "33063", source: "wholesale",
    app: flip({ purchasePrice: 245_000, rehab: 65_000, arv: 440_000, fico: 727, verifiedDeals: 4, liquidity: 110_000, valuationSource: "appraisal" }), status: "funded", daysInStage: 8, capitalStatus: "funded", route: "in_house", allocations: [{ sourceId: "gt-main", amount: 0 }], teaserSentTo: [], docs: fundedDocs, nextPaymentDue: "2026-11-01", exitStrategy: "Sell", closingDate: "2026-10-20" },
  { id: "d18", loanNumber: "LH-DEMO-1018", borrowerId: BORROWER_ID, borrowerName: "Alex Sample (FAKE)", entityName: "Sample Flips LLC (FAKE)", address: "18 Sample Loop", city: "Davie", zip: "33314", source: "web_quote",
    app: { ...flip({}), product: "bridge", purchasePrice: 350_000, rehab: 0, arv: 350_000, fico: 735, verifiedDeals: 4, liquidity: 120_000, valuationSource: "appraisal" }, status: "term_sheet_issued", daysInStage: 1, capitalStatus: "not_started", allocations: [], teaserSentTo: [], docs: stdDocs({ sow: "waived" }), exitStrategy: "Refi", closingDate: "2026-11-21" },
];

// Borrower profiles for two of the demo loans waiting on credit review: what a full application leaves behind.
const demoTrack = (count: number, builds: number, verified: number) => Array.from({ length: count }, (_, index) => ({ id: `t${index + 1}`, address: `${100 + index * 7} Demo Track Rd (FAKE)`, kind: (index < builds ? "build" : "flip") as "build" | "flip", completed: `202${5 + Math.floor(index / 6)}-${String((index % 6) * 2 + 1).padStart(2, "0")}`, purchasePrice: 220_000 + index * 15_000, salePrice: 330_000 + index * 20_000, verified: index < verified }));
export const DEMO_SPONSORS: Record<string, Sponsor> = {
  d5: { entityState: "FL", guarantors: [{ name: "Riley Placeholder (FAKE)", ownershipPct: 60, fico: 705, citizenship: "us" }, { name: "Sky Sample (FAKE)", ownershipPct: 40, fico: 742, citizenship: "us" }], trackRecord: demoTrack(8, 2, 5), declarations: { bankruptcy: false, foreclosure: false, delinquent: false, judgments: false, lawsuit: false, felony: false, borrowedDownPayment: false, explanation: "" } },
  d6: { entityState: "FL", guarantors: [{ name: "Morgan Mockup (FAKE)", ownershipPct: 100, fico: 668, citizenship: "us" }], trackRecord: demoTrack(1, 0, 0), declarations: { bankruptcy: false, foreclosure: false, delinquent: false, judgments: false, lawsuit: true, felony: false, borrowedDownPayment: false, explanation: "A dispute with a former contractor over a 2025 job. Settled in August; the agreement is uploaded. (FAKE)" } },
};

export const capitalSources: CapitalSource[] = [
  { id: "gt-main", name: "LendHous Balance Sheet: Fund A (FAKE)", type: "gt_balance_sheet", commitment: 7_500_000, baseDeployed: 900_000, baseUnfunded: 120_000 },
  { id: "gt-line", name: "LendHous Credit Line (FAKE)", type: "gt_credit_line", commitment: 1_500_000, baseDeployed: 600_000, baseUnfunded: 0, lineUndrawn: 900_000 },
];

export const loanBuyers: LoanBuyer[] = [
  { id: DEMO_BUYER_ID, name: "Harbor Note Fund (FAKE)", ndaSigned: true, investorStatus: { entity: "fund", basis: "accredited_investor", how: "all_owners", evidence: "verified", verifiedBy: "Sample Verify Co. (FAKE), letter of April 2, 2026", on: "2026-04-02", expiresOn: "2027-04-02", by: "Cam Capital (FAKE)", at: "2026-04-03T14:00:00Z" }, buyBox: { products: ["fix_flip", "bridge", "dscr", "ground_up"], states: ["FL", "GA"], minLoan: 150_000, maxLoan: 1_500_000, maxLTARV: 0.72, minFico: 680, minTier: 1, targetYield: 9 } },
  { id: "buy-b", name: "Sample Whole Loan Capital (FAKE)", ndaSigned: true, investorStatus: { entity: "corporation", basis: "insurance_company", evidence: "self_certified", on: "2026-02-01", expiresOn: "2027-02-01", signedName: "Sample Treasurer (FAKE)", by: "Sample Treasurer (FAKE)", at: "2026-02-01T15:00:00Z" }, buyBox: { products: ["bridge", "dscr"], states: ["FL"], minLoan: 200_000, maxLoan: 2_000_000, maxLTV: 0.75, minFico: 700, minTier: 1, targetYield: 8 } },
];

export const seedLoanSales: LoanSale[] = [
  { id: "s-d9", dealId: "d9", askPct: 99.5, status: "listed", listedAt: "2026-10-12" },
  { id: "s-d10", dealId: "d10", askPct: 101, status: "listed", listedAt: "2026-10-05" },
  { id: "s-d11", dealId: "d11", askPct: 99, status: "listed", listedAt: "2026-10-14" },
  { id: "s-d12", dealId: "d12", askPct: 98.5, status: "listed", listedAt: "2026-10-09" },
  { id: "s-d13", dealId: "d13", askPct: 93, status: "listed", listedAt: "2026-10-16" },
  { id: "s-d14", dealId: "d14", askPct: 99.5, status: "sold", soldTo: DEMO_BUYER_ID, soldPct: 99.25, soldAt: "2026-08-18", listedAt: "2026-08-03" },
];

export const brokers: Broker[] = [{
  id: DEMO_BROKER_ID, name: "Demo Brokerage (FAKE)", status: "approved", referralCode: "demobrkr", letterLimit: 500_000,
  application: { legalName: "Demo Brokerage (FAKE)", entityState: "FL", principals: ["Bea Broker (FAKE)"], nmls: "", license: "", agreementVersion: "PLACEHOLDER-2026-11-04", signedName: "Bea Broker (FAKE)", signedAt: "2026-09-02T14:00:00Z", ip: "203.0.113.10" },
  screening: { id: "ofac-demo-broker", at: "2026-09-02T14:00:05Z", by: "Broker application", checkedAt: "2026-09-02T14:00:05Z", list: { fetchedAt: "2026-09-02T06:00:00Z", names: 18_000 }, subjects: [{ name: "Demo Brokerage (FAKE)", role: "entity", hits: [] }, { name: "Bea Broker (FAKE)", role: "principal", hits: [] }], status: "clear" },
  approved: { by: "Olivia Owner (FAKE)", at: "2026-09-03T13:30:00Z" },
}];

// What a finished photo link looks like. The demo keeps no files, so these show as placeholders.
export const seedPhotoRequests: PhotoRequest[] = [
  { id: "photos-1", dealId: "d2", drawId: "draw-1", to: "Mo Mock Builders (FAKE)", who: "contractor", scopeIds: ["kitchen", "flooring"], sentBy: "Olivia Owner at LendHous", byTeam: true, sentAt: "2026-10-20T10:00:00-07:00", expiresAt: "2030-01-01T10:00:00-07:00", status: "received", finishedAt: "2026-10-20T15:40:00-07:00", finishedBy: "Mo Mock (FAKE)", note: "Appliances arrive next week.", photos: [
    { id: "demo-front", scopeId: "property", shot: "front", name: "front.jpg", at: "2026-10-20T15:31:00-07:00", lat: 26.12251, lng: -80.13742 },
    { id: "demo-kitchen", scopeId: "kitchen", shot: "room", name: "kitchen.jpg", at: "2026-10-20T15:34:00-07:00", lat: 26.12244, lng: -80.13735 },
    // Sent from the contractor's shop across town, and taken days before.
    { id: "demo-cabinets", scopeId: "kitchen", shot: "cabinets", name: "cabinets.jpg", at: "2026-10-20T15:35:00-07:00", takenAt: "2026-10-16T09:00:00-07:00", lat: 26.14102, lng: -80.15311 },
    { id: "demo-floors", scopeId: "flooring", shot: "rooms", name: "floors.jpg", at: "2026-10-20T15:38:00-07:00" },
  ] },
];

export const seedDraws: DrawRequest[] = [
  { id: "draw-1", dealId: "d2", requestedAt: "2026-10-20T09:15:00-07:00", by: "Alex Sample (FAKE)", note: "Cabinets are in and the flooring is down.", contact: "Alex Sample, (555) 010-0100", photos: ["kitchen-cabinets.jpg", "new-flooring.jpg"], lines: [{ scopeId: "kitchen", requested: 12_000, claimedPct: 0.8 }, { scopeId: "flooring", requested: 8_000, claimedPct: 1 }], status: "submitted", approvers: [],
    linePhotos: [{ id: "dp-1", scopeId: "kitchen", name: "kitchen-cabinets.jpg", at: "2026-10-20T16:15:00Z", takenAt: "2026-10-20T15:58:00Z", lat: 26.12236, lng: -80.13748 }, { id: "dp-2", scopeId: "flooring", name: "new-flooring.jpg", at: "2026-10-20T16:15:00Z", takenAt: "2026-10-20T16:02:00Z", lat: 26.12241, lng: -80.13735 }] },
  { id: "draw-2", dealId: "d9", requestedAt: "2026-10-18T11:30:00-07:00", by: "Quinn Sample (FAKE)", note: "Rough plumbing and electrical passed city inspection.", contact: "Quinn Sample, (555) 010-0109", photos: ["rough-plumbing.jpg", "panel.jpg"], lines: [{ scopeId: "plumbing", requested: 5_000 }, { scopeId: "electrical", requested: 5_000 }], status: "inspecting", approvers: [] },
  { id: "draw-3", dealId: "d12", requestedAt: "2026-10-15T08:45:00-07:00", by: "Blake Notreal (FAKE)", note: "Framing is finished and mechanicals are mostly roughed in.", contact: "Blake Notreal, (555) 010-0112", photos: ["framing-north.jpg", "framing-south.jpg", "ductwork.jpg"], lines: [{ scopeId: "framing", requested: 80_000, observedPct: 0.9 }, { scopeId: "mechanical", requested: 40_000, observedPct: 0.7 }], status: "inspected", approvers: ["Cam Capital (FAKE)"], titleCheck: { asked: { by: "Pat Processor (FAKE)", at: "2026-10-30T14:00:00Z", to: "closer@sample-title.test" }, updates: [] } },
  { id: "draw-4", dealId: "d13", requestedAt: "2026-10-21T14:10:00-07:00", by: "Kai Placeholder (FAKE)", note: "Bathrooms are done.", contact: "Kai Placeholder, (555) 010-0113", photos: ["bathroom.jpg"], lines: [{ scopeId: "bathrooms", requested: 2_500 }], status: "submitted", approvers: [] },
];

export const seedMessages: LoanMessage[] = [
  { id: "msg-1", dealId: "d1", from: "Pat Processor (FAKE)", side: "team", text: "Thanks for the purchase contract. We still need your two most recent bank statements.", at: "2026-10-16T10:02:00-07:00" },
  { id: "msg-2", dealId: "d1", from: "Alex Sample (FAKE)", side: "borrower", text: "I'll upload them today.", at: "2026-10-16T10:40:00-07:00" },
  { id: "msg-3", dealId: "d3", from: "Bea Broker (FAKE)", side: "broker", text: "My client can close as early as November 6 if the appraisal review comes back clean.", at: "2026-10-15T16:20:00-07:00" },
  { id: "msg-4", dealId: "d3", from: "Uma Underwriter (FAKE)", side: "team", text: "Understood. The review is with the desk now.", at: "2026-10-16T09:05:00-07:00" },
  { id: "msg-5", dealId: "d18", from: "Uma Underwriter (FAKE)", side: "team", text: "Your term sheet is ready. Please review it and accept it here.", at: "2026-10-17T13:30:00-07:00" },
];

export const seedLoanOffers: LoanOffer[] = [
  { id: "offer-1", saleId: "s-d10", buyerId: DEMO_BUYER_ID, pricePct: 100.25, note: "Subject to pay history and title review", atAsk: false, status: "submitted", at: "2026-10-17T10:20:00-07:00" },
  { id: "offer-2", saleId: "s-d11", buyerId: "buy-b", pricePct: 98.75, note: "", atAsk: false, status: "submitted", at: "2026-10-16T15:40:00-07:00" },
  { id: "offer-3", saleId: "s-d14", buyerId: DEMO_BUYER_ID, pricePct: 99.25, note: "", atAsk: false, status: "accepted", at: "2026-08-11T09:05:00-07:00" },
];

export const partners: Partner[] = [
  { id: "p-a", name: "Demo Partner Capital A (FAKE)", ndaSigned: true, investorStatus: { entity: "llc", basis: "accredited_investor", how: "entity_assets", evidence: "self_certified", on: "2026-06-01", expiresOn: "2027-06-01", signedName: "Pia Partner (FAKE)", by: "Pia Partner (FAKE)", at: "2026-06-01T15:00:00Z" }, buyBox: { products: ["fix_flip", "bridge", "ground_up"], states: ["FL", "GA"], minLoan: 250_000, maxLoan: 3_000_000, maxLTARV: 0.72, minFico: 680, minTier: 2, targetYield: 9.5 } },
  { id: "p-b", name: "Sample Bridge Fund B (FAKE)", ndaSigned: true, investorStatus: { entity: "fund", basis: "licensed_lender", evidence: "verified", verifiedBy: "Sample CPA LLP (FAKE), letter of May 10, 2026", on: "2026-05-10", expiresOn: "2027-05-10", by: "Cam Capital (FAKE)", at: "2026-05-11T14:00:00Z" }, buyBox: { products: ["fix_flip", "bridge"], states: ["FL"], minLoan: 100_000, maxLoan: 2_000_000, maxLTARV: 0.7, minFico: 660, minTier: 1, targetYield: 10 } },
  { id: "p-c", name: "Placeholder DSCR Lender C (FAKE)", ndaSigned: true, investorStatus: { entity: "corporation", basis: "reit", evidence: "self_certified", on: "2025-11-20", expiresOn: "2026-11-20", signedName: "Sample Officer (FAKE)", by: "Sample Officer (FAKE)", at: "2025-11-20T15:00:00Z" }, buyBox: { products: ["dscr"], states: ["FL", "TX", "NC"], minLoan: 100_000, maxLoan: 1_500_000, maxLTV: 0.8, minFico: 680, minTier: 1, targetYield: 6.5 } },
  { id: "p-d", name: "Unsigned Prospect D (FAKE)", ndaSigned: false, buyBox: { products: ["fix_flip"], states: ["FL"], minLoan: 75_000, maxLoan: 1_000_000, maxLTARV: 0.7, minFico: 660, minTier: 1, targetYield: 10 } },
];

export const seedBids: Bid[] = [
  { id: "bid1", dealId: "d3", partnerId: "p-a", pct: 100, lenderRate: 9.75, lenderPoints: 0.5, conditions: "Appraisal review by our desk", status: "submitted", type: "bid", at: "2026-10-16T14:05:00-07:00" },
  { id: "bid2", dealId: "d3", partnerId: "p-b", pct: 50, lenderRate: 10, lenderPoints: 0.75, conditions: "", status: "submitted", type: "bid", at: "2026-10-17T08:30:00-07:00" },
];

export const pipelineStages: { code: LoanStatus; label: string }[] = [
  { code: "submitted", label: "Submitted" }, { code: "initial_review", label: "Initial review" }, { code: "underwriting", label: "Underwriting" },
  { code: "term_sheet_issued", label: "Term sheet issued" }, { code: "term_sheet_accepted", label: "Term sheet accepted" }, { code: "conditions", label: "Conditions" },
  { code: "clear_to_close", label: "Clear to close" }, { code: "closing", label: "Closing" }, { code: "funded", label: "Funded" },
  { code: "servicing_current", label: "Servicing: current" }, { code: "servicing_delinquent", label: "Servicing: delinquent" }, { code: "matured", label: "Matured" }, { code: "default", label: "Default" }, { code: "paid_off", label: "Paid off" }, { code: "reo", label: "Bank-owned (REO)" },
  { code: "declined", label: "Declined" }, { code: "withdrawn", label: "Withdrawn" },
];
export const borrowerTimeline = ["Submitted", "Underwriting", "Term sheet", "Conditions", "Clear to close", "Funded"];
export function timelineIndex(s: LoanStatus) {
  const m: Record<string, number> = { submitted: 0, initial_review: 1, underwriting: 1, term_sheet_issued: 2, term_sheet_accepted: 3, conditions: 3, clear_to_close: 4, closing: 4 };
  return m[s] ?? 5;
}
