// The general contractor's link (docs/feature-ideas-2026-11-22.md, rank 10). The contractor's photo link closes once a
// draw is decided, but the lien waivers that hold its release (lib/lien-law.ts) are due after that, and today they go
// contractor → borrower → LendHous. So, like the insurance agent's link, the contractor opens one page for the loan: each
// draw and where it stands, the statutory waiver forms filled in for it (lib/waiver-forms.ts) for them and for anyone who
// served a notice to owner, a place to send the signed ones and the final payment affidavit, and their invoices for a draw
// still being reviewed. They see when each draw is paid and to whom. The team still checks every waiver. Pure: the
// contractor's page, its upload route and the reducer all ask the same questions.
import { ATTACHMENT_RULES } from "./draw-attachments";
import { isFinalDraw, partiesFor } from "./lien-law";
import type { Deal, DrawRequest, LienWaiver } from "./mockData";
import { SERVICED } from "./servicing";
import { waiverFields } from "./waiver-forms";

/** How long a link works. Construction runs for months, so longer than the insurance agent's; sending a new one renews it. */
export const CONTRACTOR_LINK_DAYS = 60;
/** From an accepted term sheet until the loan is paid off: the same span the lien file is kept for. */
export const CONTRACTOR_STATUSES: string[] = ["term_sheet_accepted", "conditions", "clear_to_close", "closing", ...SERVICED];
/** Draws still being reviewed, which an invoice can still inform. */
const REVIEWING: DrawRequest["status"][] = ["submitted", "inspecting", "inspected"];

export type ContractorUpload = { what: "waiver"; drawId: string; party: string } | { what: "affidavit"; drawId: string } | { what: "invoice"; drawId: string };

export type WaiverState = "needed" | "sent" | "checked" | "returned";
export type ContractorWaiver = { key: string; party: string; contractor: boolean; state: WaiverState; note: string; fileName: string };
export type ContractorDraw = {
  id: string; askedOn: string; stage: "reviewing" | "approved" | "released" | "not_approved"; status: string;
  /** Open draws only: the waivers this draw needs, and on the last one the affidavit. */
  kind: "progress" | "final"; waivers: ContractorWaiver[]; affidavit: "needed" | "sent" | "checked" | "unpaid" | null;
  /** The amount on the contractor's own waiver form: the approved amount, or until then what was asked for. */
  waiverAmount: number | null;
  invoices: { id: string; name: string; at: string }[]; takesInvoices: boolean;
};

/** What the contractor sees: the project and its draws. No loan number, no borrower's personal details, no other amounts. */
export interface ContractorView { address: string; contractor: string; owner: string; sentBy: string; draws: ContractorDraw[] }

const longStamp = (stamp: string) => new Date(stamp).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
const money = (amount: number) => `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isOpen = (draw: Pick<DrawRequest, "status">) => draw.status !== "funded" && draw.status !== "rejected";

/** Whether the link can be used today. It ends with the loan, and needs a contractor on the lien file to sign for. */
export function contractorLinkState(deal: Pick<Deal, "contractorLink" | "status" | "lienFile"> | undefined, now = new Date()): "open" | "expired" | "off" | "closed" {
  if (!deal?.contractorLink) return "off";
  if (!CONTRACTOR_STATUSES.includes(deal.status) || !deal.lienFile?.contractor?.trim()) return "closed";
  if (deal.contractorLink.status === "off") return "off";
  return Date.parse(deal.contractorLink.expiresAt) < now.getTime() ? "expired" : "open";
}

/** Why the link can't be sent for this loan now, or null. */
export function contractorLinkProblem(deal: Pick<Deal, "status" | "lienFile">, staff: boolean) {
  if (!CONTRACTOR_STATUSES.includes(deal.status)) return "The contractor's link opens once the term sheet is accepted, while the loan is open.";
  if (!deal.lienFile?.contractor?.trim()) return staff ? "Add the contractor in the loan's lien file (Closing tab) first." : "LendHous adds your contractor to the loan first. Ask your loan officer.";
  return null;
}

/** The latest waiver from a party of this kind, as the draw's lien checklist reads it. */
const latestWaiver = (draw: DrawRequest, key: string, kind: LienWaiver["kind"]) => (draw.waivers ?? []).filter((item) => item.partyKey === key && item.kind === kind).at(-1);

function stageOf(draw: DrawRequest, contractor: string): Pick<ContractorDraw, "stage" | "status"> {
  switch (draw.status) {
    case "funded": {
      const sent = Math.max(0, (draw.approved ?? 0) - (draw.fee ?? 0));
      const to = draw.payee === "contractor" ? `${money(sent)} made out to ${contractor}` : draw.payee === "joint" ? `${money(sent)} made out to ${contractor} and the borrower jointly` : "paid to the borrower";
      return { stage: "released", status: `Released on ${longStamp(draw.fundedAt ?? draw.requestedAt)}, ${to}.` };
    }
    case "approved": return { stage: "approved", status: "Approved. It's released once the lien waivers below are checked and LendHous's own checks are clear." };
    case "rejected": return { stage: "not_approved", status: "Not approved. The borrower has the reason." };
    default: return { stage: "reviewing", status: "Being reviewed. Sending your invoice and lien waiver now keeps it from waiting on them later." };
  }
}

/** The contractor's copy of the loan's draws, newest first. */
export function contractorView(deal: Deal, draws: DrawRequest[], today: string): ContractorView {
  const contractor = deal.lienFile?.contractor?.trim() || "The contractor";
  const parties = partiesFor(deal.lienFile, today);
  return {
    address: `${deal.address}, ${deal.city}`, contractor, owner: deal.entityName || deal.borrowerName, sentBy: deal.contractorLink?.sentBy ?? "LendHous",
    draws: draws.filter((draw) => draw.dealId === deal.id).sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt)).map((draw): ContractorDraw => {
      const open = isOpen(draw);
      const kind = isFinalDraw(deal, draw) ? "final" : "progress";
      const contractorParty = parties.find((party) => party.key === "contractor");
      return {
        id: draw.id, askedOn: draw.requestedAt, ...stageOf(draw, contractor), kind,
        waivers: open ? parties.map((party): ContractorWaiver => {
          const latest = latestWaiver(draw, party.key, kind);
          const state: WaiverState = latest?.checked ? "checked" : latest?.rejected ? "returned" : latest ? "sent" : "needed";
          return { key: party.key, party: party.name, contractor: party.key === "contractor", state, note: latest?.rejected?.reason ?? "", fileName: latest?.fileName ?? "" };
        }) : [],
        affidavit: open && kind === "final" && parties.length ? (draw.affidavit?.checked ? (draw.affidavit.checked.unpaidLienors ? "unpaid" : "checked") : draw.affidavit ? "sent" : "needed") : null,
        waiverAmount: open && contractorParty ? waiverFields(deal, draw, contractorParty, kind, draw.requestedAt.slice(0, 10)).amount ?? null : null,
        invoices: (draw.attachments ?? []).filter((item) => item.kind === "invoice").map(({ id, name, at }) => ({ id, name, at })),
        takesInvoices: REVIEWING.includes(draw.status),
      };
    }),
  };
}

/** Why the contractor can't send this file for this draw, or null. The same rules the page offers its buttons by. */
export function contractorUploadProblem(deal: Deal, draw: DrawRequest | undefined, upload: ContractorUpload, today: string) {
  if (!draw || draw.dealId !== deal.id) return "That draw isn't on this loan.";
  if (upload.what === "invoice") {
    if (!REVIEWING.includes(draw.status)) return "Invoices go with a draw that's still being reviewed.";
    if ((draw.attachments ?? []).filter((item) => item.kind === "invoice").length >= ATTACHMENT_RULES.maxInvoices) return `That draw already has ${ATTACHMENT_RULES.maxInvoices} invoices.`;
    return null;
  }
  if (!isOpen(draw)) return "That draw is finished, so it takes no more paperwork.";
  const kind = isFinalDraw(deal, draw) ? "final" : "progress";
  if (upload.what === "affidavit") {
    if (kind !== "final") return "The final payment affidavit goes with the last draw.";
    if (!deal.lienFile?.contractor?.trim()) return "LendHous hasn't set up who signs for this project yet.";
    return draw.affidavit ? "LendHous already has the affidavit for this draw." : null;
  }
  const party = partiesFor(deal.lienFile, today).find((item) => item.key === upload.party);
  if (!party) return "Choose whose waiver it is.";
  const latest = latestWaiver(draw, party.key, kind);
  if (latest?.checked) return `${party.name}'s waiver for this draw is already checked.`;
  if (latest && !latest.rejected) return `LendHous is already checking ${party.name}'s waiver for this draw.`;
  return null;
}

/** Photos or PDFs only: the link is open to anyone holding it. */
export const CONTRACTOR_FILE_TYPES = new Set(["pdf", "jpg", "jpeg", "png", "webp", "heic", "heif"]);
