"use client";
import { useState } from "react";
import { sendContractorLink, turnOffContractorLink } from "@/actions/contractor-links";
import { Reveal } from "@/components/motion";
import { Badge, Section, shortDate } from "@/components/ui";
import { CONTRACTOR_STATUSES, contractorLinkProblem, contractorLinkState } from "@/lib/contractor-link";
import type { Deal } from "@/lib/mockData";
import { useStore } from "@/lib/store";

const STATE = { open: ["Open", "green"], expired: ["Expired", "amber"], off: ["Turned off", "slate"], closed: ["Closed", "slate"] } as const;
const small = "h-9! px-3! text-xs!";

/** Sending the link, where it stands, and turning it off: the same for the team and the borrower. */
function LinkControls({ deal, staff }: { deal: Deal; staff: boolean }) {
  const { s, applyReply, local } = useStore();
  const sent = deal.contractorLink;
  // Whoever it went to last, or else whoever the contractor's photo link went to.
  const known = sent ? { name: sent.sentTo, email: sent.email } : (() => { const asked = (s.photoRequests ?? []).filter((item) => item.dealId === deal.id && item.who === "contractor" && item.email).at(-1); return { name: asked?.to ?? "", email: asked?.email ?? "" }; })();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(known);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const state = contractorLinkState(deal);
  const blocked = contractorLinkProblem(deal, staff);
  const send = async () => {
    setBusy(true); setError("");
    const reply = await sendContractorLink(deal.id, to).catch(() => ({ error: "That didn't go through. Try again." }));
    setBusy(false);
    if ("link" in reply && reply.link) { applyReply(reply); setLink(reply.link); setOpen(false); if (reply.delivery === "failed") setError("The link was made, but the email didn't go. Copy it below and send it yourself."); } else setError(reply.error ?? "That didn't go through.");
  };
  const off = async () => { const reply = await turnOffContractorLink(deal.id); applyReply(reply); setLink(""); };
  const copy = async () => { await navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  if (local) return <p className="text-xs text-muted-foreground">Demo loans can&apos;t send real links. <a href="/contractor/demo" target="_blank" rel="noreferrer" className="text-link underline" data-testid="contractor-link-preview">Preview what {staff ? "the contractor" : "your contractor"} sees</a>.</p>;
  if (blocked && !sent) return <p className="text-xs text-muted-foreground" data-testid="contractor-link-blocked">{blocked}</p>;
  return (
    <div className="space-y-2" data-testid="contractor-link">
      {sent && <p className="text-xs text-muted-foreground" data-testid="contractor-link-sent">Sent to {sent.sentTo} ({sent.email}) by {sent.sentBy} on {shortDate(sent.sentAt)}. {state === "open" ? `Works until ${shortDate(sent.expiresAt)}.` : `${STATE[state][0]}.`}</p>}
      {link && (
        <div className="space-y-1">
          <p className="text-xs text-good">Emailed to {sent?.email}. Copy it now if you want to send it another way: it isn&apos;t shown again.</p>
          <div className="flex min-w-0 items-center gap-2"><input readOnly className="desk-input min-w-0 flex-1 font-mono text-xs" data-testid="contractor-link-url" value={link} onFocus={(event) => event.target.select()} /><button type="button" className="btn-ghost h-10! shrink-0 px-3! text-xs!" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div>
        </div>
      )}
      {!open && !blocked && <div className="flex flex-wrap gap-2"><button type="button" className={`btn-ghost ${small}`} data-testid="open-contractor-link" onClick={() => { setTo(known); setOpen(true); }}>{sent ? "Send a new link" : staff ? "Send the contractor a link" : "Send your contractor a secure link"}</button>{state === "open" && <button type="button" className={`btn-ghost ${small}`} data-testid="contractor-link-off" onClick={() => void off()}>Turn it off</button>}</div>}
      {!open && blocked && state === "open" && <button type="button" className={`btn-ghost ${small}`} data-testid="contractor-link-off" onClick={() => void off()}>Turn it off</button>}
      <Reveal open={open}>
        <div className="space-y-2 rounded-[2px] border border-border p-3">
          <p className="text-xs text-muted-foreground">It goes to the person at {deal.lienFile?.contractor ?? "the contractor"} who handles paperwork.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block min-w-0"><span className="label">Their name</span><input className="desk-input" data-testid="contractor-link-name" maxLength={120} value={to.name} onChange={(event) => setTo({ ...to, name: event.target.value })} /></label>
            <label className="block min-w-0"><span className="label">Their email</span><input className="desk-input" type="email" data-testid="contractor-link-email" maxLength={200} value={to.email} onChange={(event) => setTo({ ...to, email: event.target.value })} /></label>
          </div>
          {sent && <p className="text-xs text-muted-foreground">The new link replaces the one sent before, which stops working.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className={`btn-primary ${small}`} data-testid="send-contractor-link" disabled={busy || !to.name.trim() || !to.email.trim()} onClick={() => void send()}>{busy ? "Sending…" : "Send it"}</button><button type="button" className={`btn-ghost ${small}`} onClick={() => setOpen(false)}>Cancel</button></div>
        </div>
      </Reveal>
      {error && <p className="text-xs text-bad" role="alert">{error}</p>}
    </div>
  );
}

/**
 * The general contractor's secure link (lib/contractor-link.ts), beside the team's lien file: the contractor sees each
 * draw and when it's paid, downloads the statutory waiver forms filled in, and sends the signed waivers, the final
 * affidavit and invoices. They land on the draw for the team to check.
 */
export function ContractorLinkPanel({ deal }: { deal: Deal }) {
  if (!CONTRACTOR_STATUSES.includes(deal.status)) return null;
  const state = contractorLinkState(deal);
  return (
    <Section title="Contractor's secure link" right={deal.contractorLink ? <Badge tone={STATE[state][1]}>{STATE[state][0]}</Badge> : undefined}>
      <div className="space-y-3 text-sm" data-testid="contractor-link-panel">
        <p className="text-muted-foreground">The contractor sees each draw and when it&apos;s paid, downloads the statutory lien waiver forms filled in for itself and anyone who served a notice to owner, and sends the signed waivers, the final affidavit and invoices. They land on the draw; you still check each waiver on the Draws page.</p>
        <LinkControls deal={deal} staff />
      </div>
    </Section>
  );
}

/** The borrower's side, on their Draws: send their contractor the link themselves. */
export function ContractorLinkCard({ deal }: { deal: Deal }) {
  if (!CONTRACTOR_STATUSES.includes(deal.status) || !deal.lienFile?.contractor) return null;
  return (
    <div className="mt-4 space-y-1 border-t border-border pt-3" data-testid="contractor-link-card">
      <p className="text-sm font-medium">Your contractor&apos;s paperwork</p>
      <p className="text-xs text-muted-foreground">A secure page lets {deal.lienFile.contractor} send its lien waivers and invoices straight to LendHous, with the forms filled in, and see when each draw is paid.</p>
      <LinkControls deal={deal} staff={false} />
    </div>
  );
}
