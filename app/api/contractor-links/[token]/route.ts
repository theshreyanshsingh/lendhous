import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import type { BookAction } from "@/lib/book";
import { sendAlerts } from "@/lib/book-alerts";
import { runAction } from "@/lib/book-store";
import { CONTRACTOR_FILE_TYPES, contractorUploadProblem, contractorView, type ContractorUpload } from "@/lib/contractor-link";
import { contractorActor, openContractorLink } from "@/lib/contractor-links";
import { encryptField } from "@/lib/crypto";
import { isFinalDraw } from "@/lib/lien-law";
import { checkPdf } from "@/lib/pdf-signals";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { extensionOf, mimeFor, putBytes, safeBasename } from "@/lib/storage";
import { attachmentName, documentNameContext, uploadProblem } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const field = (form: FormData, name: string, max = 100) => String(form.get(name) ?? "").trim().slice(0, max);

const DOCUMENT_TYPE = { waiver: "lien_waiver", affidavit: "final_affidavit", invoice: "draw_invoice" } as const;
const LABEL = { waiver: "Lien waiver from the contractor's link", affidavit: "Contractor's final payment affidavit", invoice: "Contractor's invoice" } as const;

/**
 * The general contractor sends one file for one draw through its link (lib/contractor-link.ts): a signed lien waiver for
 * itself or a lienor who served a notice to owner, the final payment affidavit, or an invoice. It's checked against the
 * draw as it is now, stored encrypted like every loan file, and lands on the draw for the team to check.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (Number(request.headers.get("content-length") ?? 0) > 16 * 1024 * 1024) return refuse("That file is too large. The limit is 15 MB.", 413);
  const link = await openContractorLink((await params).token);
  if (!link) return refuse("This link has expired or isn't valid. Ask LendHous or the borrower for a new one.", 404);
  if (link.state !== "open") return refuse("This link has been turned off. Ask LendHous or the borrower for a new one.", 410);
  if (!(await consumeRateLimit(`contractor-link:${link.deal.id}`, 60, 60 * 60 * 1000))) return refuse("Too many uploads at once. Wait a minute and try again.", 429);
  const form = await request.formData().catch(() => null);
  if (!form) return refuse("Choose a file.", 400);
  const what = field(form, "what", 20);
  const drawId = field(form, "drawId");
  const upload: ContractorUpload | null = what === "waiver" ? { what, drawId, party: field(form, "party") } : what === "affidavit" || what === "invoice" ? { what, drawId } : null;
  if (!upload) return refuse("Say what the file is.", 400);
  const draw = link.draws.find((item) => item.id === drawId);
  const problem = contractorUploadProblem(link.deal, draw, upload, link.today);
  if (problem || !draw) return refuse(problem ?? "That draw isn't on this loan.", 409);
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return refuse("Choose the file to send.", 400);
  if (!CONTRACTOR_FILE_TYPES.has(extensionOf(file.name) ?? "")) return refuse("Send a PDF or a photo.", 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  const refused = uploadProblem(file.name, file.size, bytes);
  if (refused) return refuse(refused, 400);

  const id = randomUUID();
  const ext = extensionOf(file.name)!;
  const key = `loans/${safeBasename(link.deal.id)}/${id}.${ext}`;
  const name = attachmentName(file.name);
  const fileKeyId = await putBytes(key, bytes);
  await prisma.document.create({ data: { id, ownerType: "LOAN", ownerId: link.deal.id, documentType: DOCUMENT_TYPE[upload.what], originalName: encryptField(name, documentNameContext(id)), storageKey: key, fileKeyId, mime: mimeFor(ext, file.type), size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") } });
  const actor = contractorActor(link.deal);
  const action: BookAction = upload.what === "waiver"
    ? { t: "lienWaiverReceived", drawId, partyKey: upload.party, kind: isFinalDraw(link.deal, draw) ? "final" : "progress", fileName: name, documentId: id, by: actor.name, via: "contractor" }
    : upload.what === "affidavit" ? { t: "affidavitReceived", drawId, fileName: name, documentId: id, by: actor.name, via: "contractor" }
    : { t: "contractorInvoice", drawId, fileName: name, documentId: id, by: actor.name };
  const saved = await runAction(actor, action, { trusted: true });
  if ("error" in saved) {
    await prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
    return refuse(saved.error, 409);
  }
  if (ext === "pdf") await runAction(actor, { t: "recordFileCheck", dealId: link.deal.id, check: checkPdf(bytes, { documentId: id, fileName: name, label: LABEL[upload.what], at: new Date().toISOString() }) }, { trusted: true }).catch(() => null);
  await sendAlerts(saved.before, saved.after, saved.action).catch(() => {});
  await audit({ actorId: null, action: "document.uploaded", entityType: "Document", entityId: id, after: { dealId: link.deal.id, drawId, by: "contractor-link", documentType: DOCUMENT_TYPE[upload.what], size: bytes.length } });
  const deal = saved.after.deals.find((item) => item.id === link.deal.id)!;
  return NextResponse.json({ view: contractorView(deal, saved.after.draws, link.today) }, { headers: { "Cache-Control": "no-store" } });
}
