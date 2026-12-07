"use client";
import { FileText, Lock, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Logo } from "@/components/logo";
import type { ContractorDraw, ContractorUpload, ContractorView, WaiverState } from "@/lib/contractor-link";

const money = (amount: number) => `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longStamp = (stamp: string) => new Date(stamp).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
const STAGE: Record<ContractorDraw["stage"], [string, string]> = { reviewing: ["Being reviewed", "bg-link/10 text-link"], approved: ["Approved", "bg-good/10 text-good"], released: ["Paid", "bg-good/10 text-good"], not_approved: ["Not approved", "bg-muted text-muted-foreground"] };
const WAIVER: Record<WaiverState, [string, string]> = { needed: ["Needed", "bg-warn/12 text-warn"], sent: ["Being checked", "bg-link/10 text-link"], checked: ["Checked", "bg-good/10 text-good"], returned: ["Sent back", "bg-bad/10 text-bad"] };
const AFFIDAVIT: Record<NonNullable<ContractorDraw["affidavit"]>, [string, string]> = { needed: ["Needed", "bg-warn/12 text-warn"], sent: ["Being checked", "bg-link/10 text-link"], checked: ["Checked", "bg-good/10 text-good"], unpaid: ["Lists unpaid lienors", "bg-bad/10 text-bad"] };
const tag = ([text, tone]: [string, string]) => <span className={`shrink-0 rounded-[2px] px-2 py-0.5 text-xs font-medium ${tone}`}>{text}</span>;
const keyOf = (upload: ContractorUpload) => `${upload.what}:${upload.drawId}:${upload.what === "waiver" ? upload.party : ""}`;

/** A button that picks a photo or PDF and sends it at once. */
function SendFile({ label, busy, onFile, testid }: { label: string; busy: boolean; onFile: (file: File) => void; testid: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif" data-testid={`${testid}-file`} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onFile(file); }} />
      <button type="button" className="btn-primary h-11! px-4! text-sm!" data-testid={testid} disabled={busy} onClick={() => input.current?.click()}><Upload size={14} aria-hidden="true" /> {busy ? "Sending…" : label}</button>
    </>
  );
}

/** In the preview, what sending would change, so the page can be tried without a loan. */
function previewSend(view: ContractorView, upload: ContractorUpload, file: File): ContractorView {
  return { ...view, draws: view.draws.map((draw) => {
    if (draw.id !== upload.drawId) return draw;
    if (upload.what === "invoice") return { ...draw, invoices: [...draw.invoices, { id: `demo-${Date.now()}`, name: file.name, at: new Date().toISOString() }] };
    if (upload.what === "affidavit") return { ...draw, affidavit: "sent" };
    return { ...draw, waivers: draw.waivers.map((item) => (item.key === upload.party ? { ...item, state: "sent" as const, fileName: file.name, note: "" } : item)) };
  }) };
}

/**
 * The general contractor's page for one loan's draws (lib/contractor-link.ts): where each draw stands and when it's paid,
 * the lien waivers it needs with the statutory form filled in, the final affidavit, and invoices. With no token it's a
 * preview that sends nothing.
 */
export function ContractorPortal({ token, initial, expiresAt }: { token: string | null; initial: ContractorView; expiresAt: string }) {
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState<{ key: string; text: string; ok: boolean } | null>(null);

  const send = async (upload: ContractorUpload, file: File, done: string) => {
    const key = keyOf(upload);
    setBusy(key); setSaid(null);
    if (!token) {
      setView(previewSend(view, upload, file));
      setBusy(""); setSaid({ key, text: `${done.replace(/\.$/, "")} (preview only: nothing went to LendHous).`, ok: true });
      return;
    }
    const form = new FormData();
    form.set("what", upload.what);
    form.set("drawId", upload.drawId);
    if (upload.what === "waiver") form.set("party", upload.party);
    form.set("file", file);
    const response = await fetch(`/api/contractor-links/${token}`, { method: "POST", body: form }).catch(() => null);
    const body = response ? ((await response.json().catch(() => ({}))) as { view?: ContractorView; error?: string }) : { error: "That didn't upload. Check your connection and try again." };
    setBusy("");
    if (body.view) { setView(body.view); setSaid({ key, text: `${done} LendHous will check it and tell you if anything needs changing.`, ok: true }); }
    else setSaid({ key, text: body.error ?? "That didn't go through.", ok: false });
  };
  const message = (key: string) => (said?.key === key ? <p className={`text-xs ${said.ok ? "text-good" : "text-bad"}`} role={said.ok ? "status" : "alert"} data-testid="contractor-said">{said.text}</p> : null);

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground"><div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3"><span className="[&_*]:text-primary-foreground!"><Logo /></span><span className="flex items-center gap-1.5 text-xs opacity-80"><Lock size={12} aria-hidden="true" /> Secure draw page</span></div></header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6" data-testid="contractor-portal">
        <section className="glass p-5">
          <p className="eyebrow">Draws for a LendHous loan</p>
          <h1 className="mt-2 text-2xl font-normal tracking-tight">{view.address}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{view.sentBy} opened this page for {view.contractor} on {view.owner}&apos;s project. See where each draw stands and when it&apos;s paid, and send your lien waivers and invoices here. It works until {longStamp(expiresAt)}.</p>
          {!token && <p className="mt-2 text-xs text-warn" data-testid="contractor-preview">This is a preview. Nothing you send here goes anywhere.</p>}
        </section>

        <section className="glass space-y-1 p-5 text-sm" data-testid="contractor-how">
          <h2 className="eyebrow">Before each draw is paid</h2>
          <p className="text-muted-foreground">Florida law needs a lien waiver on the statutory form (Fla. Stat. 713.20) from you, and from each subcontractor or supplier who served a notice to owner, before LendHous releases a draw. The last draw needs final waivers and your final payment affidavit (713.06(3)(d)). Download each form filled in for the draw, have it signed, and send a scan or a clear photo.</p>
        </section>

        {view.draws.length === 0 && <section className="glass p-5 text-sm text-muted-foreground" data-testid="contractor-no-draws">No draws yet. When the borrower asks for one, it shows here.</section>}

        {view.draws.map((draw) => (
          <section key={draw.id} className="glass space-y-3 p-5" data-testid="contractor-draw">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="min-w-0 text-lg font-normal">Draw asked for on {longStamp(draw.askedOn)}</h2>
              {tag(STAGE[draw.stage])}
            </div>
            <p className="text-sm" data-testid="contractor-draw-status">{draw.status}</p>

            {draw.waivers.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3" data-testid="contractor-waivers">
                <h3 className="text-sm font-medium">{draw.kind === "final" ? "Final lien waivers" : "Lien waivers"}</h3>
                {draw.waiverAmount !== null && <p className="text-xs text-muted-foreground">Your form is filled in for {money(draw.waiverAmount)}{draw.stage === "reviewing" ? ", the amount asked for. If LendHous approves a different amount, download it again" : ", the amount approved"}.</p>}
                <ul className="divide-y divide-border">
                  {draw.waivers.map((item) => {
                    const upload: ContractorUpload = { what: "waiver", drawId: draw.id, party: item.key };
                    const open = item.state === "needed" || item.state === "returned";
                    return (
                      <li key={item.key} className="space-y-2 py-2" data-testid="contractor-waiver">
                        <div className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0 text-sm">{item.party}<span className="text-xs text-muted-foreground"> · {item.contractor ? "your waiver" : "served a notice to owner"}</span></span>{tag(WAIVER[item.state])}</div>
                        {item.fileName && item.state !== "needed" && <p className="text-xs text-muted-foreground">Sent: {item.fileName}</p>}
                        {item.state === "returned" && <p className="text-xs text-bad">Sent back: {item.note}</p>}
                        {open && (
                          <div className="flex flex-wrap items-center gap-3">
                            {token ? <a className="flex min-h-11 items-center gap-1.5 text-sm text-link underline" data-testid="contractor-waiver-form" href={`/api/contractor-links/${token}/waiver?draw=${encodeURIComponent(draw.id)}&party=${encodeURIComponent(item.key)}`}><FileText size={14} aria-hidden="true" /> The {draw.kind} waiver form, filled in (PDF)</a> : <span className="text-xs text-muted-foreground">The filled-in form downloads here.</span>}
                            <SendFile label="Send the signed waiver" busy={busy === keyOf(upload)} testid="contractor-send-waiver" onFile={(file) => void send(upload, file, `${item.party}'s waiver was sent.`)} />
                          </div>
                        )}
                        {message(keyOf(upload))}
                      </li>
                    );
                  })}
                  {draw.affidavit && (
                    <li className="space-y-2 py-2" data-testid="contractor-affidavit">
                      <div className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0 text-sm">Your final payment affidavit<span className="text-xs text-muted-foreground"> · 713.06(3)(d)</span></span>{tag(AFFIDAVIT[draw.affidavit])}</div>
                      {draw.affidavit === "needed" && <><p className="text-xs text-muted-foreground">It lists everyone who worked on or supplied the job and says whether each has been paid in full.</p><SendFile label="Send the affidavit" busy={busy === keyOf({ what: "affidavit", drawId: draw.id })} testid="contractor-send-affidavit" onFile={(file) => void send({ what: "affidavit", drawId: draw.id }, file, "The affidavit was sent.")} /></>}
                      {message(keyOf({ what: "affidavit", drawId: draw.id }))}
                    </li>
                  )}
                </ul>
              </div>
            )}

            {(draw.takesInvoices || draw.invoices.length > 0) && (
              <div className="space-y-2 border-t border-border pt-3" data-testid="contractor-invoices">
                <h3 className="text-sm font-medium">Invoices</h3>
                {draw.invoices.length > 0 ? <ul className="space-y-0.5 text-xs text-muted-foreground">{draw.invoices.map((item) => <li key={item.id} data-testid="contractor-invoice">{item.name} · sent {longStamp(item.at)}</li>)}</ul> : <p className="text-xs text-muted-foreground">Your invoice for this work helps LendHous review the draw.</p>}
                {draw.takesInvoices && <SendFile label="Send an invoice" busy={busy === keyOf({ what: "invoice", drawId: draw.id })} testid="contractor-send-invoice" onFile={(file) => void send({ what: "invoice", drawId: draw.id }, file, "The invoice was sent.")} />}
                {message(keyOf({ what: "invoice", drawId: draw.id }))}
              </div>
            )}
          </section>
        ))}
      </main>
    </div>
  );
}
