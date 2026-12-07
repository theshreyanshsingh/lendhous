"use server";

import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import type { Book } from "@/lib/book";
import { firmOf, scopeBook } from "@/lib/book-access";
import { permissionCheck, readBook, runAction } from "@/lib/book-store";
import { CONTRACTOR_LINK_DAYS, contractorLinkProblem } from "@/lib/contractor-link";
import { createContractorLink, deleteContractorLink } from "@/lib/contractor-links";
import { isDemoEmail } from "@/lib/deploy";
import { sendContractorLinkMail } from "@/lib/email";
import type { Deal } from "@/lib/mockData";
import { viewFor } from "@/lib/permissions";
import { consumeRateLimit } from "@/lib/rate-limit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const longDate = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

type Reply = { book?: Book; error?: string; link?: string; delivery?: "sent" | "logged" | "failed" };

/**
 * Who may send or stop the contractor's link: the team that handles draws or the lien file, or the borrower (or their
 * broker) on their own loan. Whoever sends it, the team still checks every waiver that comes in through it.
 */
async function sender(dealId: string): Promise<{ error: string } | { viewer: Awaited<ReturnType<typeof requireUser>>; deal: Deal; staff: boolean }> {
  const viewer = await requireUser();
  if (isDemoEmail(viewer.email)) return { error: "Demo accounts keep their records in the browser. Preview the contractor's page at /contractor/demo." };
  const { book } = await readBook();
  const deal = book.deals.find((item) => item.id === dealId);
  if (!deal) return { error: "That loan no longer exists." };
  const view = viewFor(viewer.roleCodes);
  if (view === "admin") {
    const allowed = await permissionCheck(viewer);
    return allowed("approve_draw") || allowed("assign_inspection") || allowed("manage_conditions") || allowed("service_loans") ? { viewer, deal, staff: true } : { error: "Your account can't send contractor links." };
  }
  const own = (view === "borrower" && deal.borrowerId === viewer.id) || (view === "broker" && deal.brokerId === firmOf(viewer));
  return own ? { viewer, deal, staff: false } : { error: "Your account can't send contractor links." };
}

/**
 * Sends the loan's general contractor a secure page for its draws: where each stands and when it's paid, the lien waiver
 * forms filled in, and a place to send the signed waivers, the final affidavit and invoices. Emailed to them, and shown
 * here once to copy. A new link replaces the old one.
 */
export async function sendContractorLink(dealId: string, to: { name: string; email: string }): Promise<Reply> {
  const who = await sender(dealId);
  if ("error" in who) return { error: who.error };
  const { viewer, deal, staff } = who;
  if (!(await consumeRateLimit(`contractor-send:${viewer.id}`, 20, 60 * 60 * 1000))) return { error: "Too many links for now. Wait a while and try again." };
  const refused = contractorLinkProblem(deal, staff);
  if (refused) return { error: refused };
  const name = String(to?.name ?? "").trim().slice(0, 120);
  const email = String(to?.email ?? "").trim().toLowerCase().slice(0, 200);
  if (!name || !EMAIL.test(email)) return { error: "Add the contractor's contact name and email address." };
  const expiresAt = new Date(Date.now() + CONTRACTOR_LINK_DAYS * 86_400_000).toISOString();
  const sentBy = staff ? `${viewer.name} at LendHous` : `${viewer.name}, the borrower`;
  const result = await runAction(viewer, { t: "openContractorLink", dealId, sentTo: name, email, sentBy, expiresAt }, { trusted: true });
  if ("error" in result) return { error: result.error };
  const link = await createContractorLink(dealId, expiresAt);
  const delivery = await sendContractorLinkMail(email, { to: name, sentBy, contractor: deal.lienFile!.contractor!.trim(), owner: deal.entityName || deal.borrowerName, address: `${deal.address}, ${deal.city}`, link, expires: longDate(expiresAt) });
  await audit({ actorId: viewer.id, action: "contractor.link_sent", entityType: "LoanBook", entityId: dealId, after: { delivery } });
  return { book: scopeBook(result.after, viewer), link, delivery };
}

/** Stops the contractor's link at once. What the contractor already sent stays on the draws. */
export async function turnOffContractorLink(dealId: string): Promise<Reply> {
  const who = await sender(dealId);
  if ("error" in who) return { error: who.error };
  const result = await runAction(who.viewer, { t: "turnOffContractorLink", dealId }, { trusted: true });
  if ("error" in result) return { error: result.error };
  await deleteContractorLink(dealId);
  await audit({ actorId: who.viewer.id, action: "contractor.link_off", entityType: "LoanBook", entityId: dealId });
  return { book: scopeBook(result.after, who.viewer) };
}
