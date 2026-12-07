import { contractorUploadProblem } from "@/lib/contractor-link";
import { openContractorLink } from "@/lib/contractor-links";
import { isFinalDraw, partiesFor } from "@/lib/lien-law";
import { waiverFields } from "@/lib/waiver-forms";
import { waiverPdf } from "@/lib/waiver-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (text: string, status: number) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Florida's statutory lien waiver (lib/waiver-forms.ts) filled in for one lienor on one draw, for the contractor holding
 * the loan's link: `?draw=` and `?party=` (the contractor, or a notice to owner's id). Offered only while the draw is
 * waiting for that waiver, the same as the page's upload button.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const link = await openContractorLink((await params).token);
  if (!link || link.state !== "open") return refuse("This link is no longer open. Ask LendHous or the borrower for a new one.", 404);
  const query = new URL(request.url).searchParams;
  const draw = link.draws.find((item) => item.id === query.get("draw"));
  const partyKey = query.get("party") ?? "";
  const problem = contractorUploadProblem(link.deal, draw, { what: "waiver", drawId: draw?.id ?? "", party: partyKey }, link.today);
  const party = partiesFor(link.deal.lienFile, link.today).find((item) => item.key === partyKey);
  if (problem || !draw || !party) return refuse(problem ?? "That lienor isn't on this draw.", 404);
  const kind = isFinalDraw(link.deal, draw) ? "final" : "progress";
  const pdf = await waiverPdf(waiverFields(link.deal, draw, party, kind, draw.requestedAt.slice(0, 10)), link.deal.loanNumber);
  const name = `${kind}-lien-waiver-${party.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "lienor"}.pdf`;
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });
}
