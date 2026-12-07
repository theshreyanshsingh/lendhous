// The general contractor's link (lib/contractor-link.ts). A random secret shown once; only its hash is kept, one per loan.
// What it may do is checked against the loan as it is now, because a loan can pay off, a draw be decided or a link be
// turned off while the contractor has the page open.
import { createHash, randomBytes } from "node:crypto";
import type { Viewer } from "./book-access";
import { readBook } from "./book-store";
import { contractorLinkState, contractorView } from "./contractor-link";
import type { Deal } from "./mockData";
import { prisma } from "./prisma";
import { servicingDate } from "./servicing";

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const origin = () => (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

/** Makes the loan's link, replacing any earlier one. The address comes back once and is never stored. */
export async function createContractorLink(dealId: string, expiresAt: string) {
  const token = randomBytes(32).toString("base64url");
  const data = { tokenHash: hashOf(token), expiresAt: new Date(expiresAt) };
  await prisma.contractorLink.upsert({ where: { dealId }, create: { dealId, ...data }, update: data });
  return `${origin()}/contractor/${token}`;
}

export const deleteContractorLink = (dealId: string) => prisma.contractorLink.deleteMany({ where: { dealId } });

/** What a link opens, or null if it's unknown or past its date. The caller still checks the state before acting. */
export async function openContractorLink(token: string) {
  if (!token || token.length > 100) return null;
  const row = await prisma.contractorLink.findUnique({ where: { tokenHash: hashOf(token) } });
  if (!row || row.expiresAt.getTime() < Date.now()) return null;
  const { book } = await readBook();
  const deal = book.deals.find((item) => item.id === row.dealId);
  if (!deal) return null;
  const draws = book.draws.filter((item) => item.dealId === deal.id);
  const today = servicingDate(new Date());
  return { deal, draws, today, state: contractorLinkState(deal), view: contractorView(deal, draws, today) };
}

/** Who the server acts as for the contractor. No roles, so it can do only what a trusted step does for it. */
export const contractorActor = (deal: Deal): Viewer => ({ id: `contractor-link:${deal.id}`, name: `${deal.contractorLink?.sentTo || deal.lienFile?.contractor || "Contractor"} (contractor)`, roleCodes: [] });
