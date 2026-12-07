import { Logo } from "@/components/logo";
import { ContractorPortal } from "@/components/ContractorPortal";
import { CONTRACTOR_LINK_DAYS, type ContractorView } from "@/lib/contractor-link";
import { openContractorLink } from "@/lib/contractor-links";

export const metadata = { title: "Draws and lien waivers", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// A preview for the team, borrowers and the demo. It keeps everything in the browser and sends nothing.
const DEMO: ContractorView = {
  address: "456 Placeholder Ave, Fort Lauderdale", contractor: "Sample Construction (FAKE)", owner: "Sample Flips LLC (FAKE)", sentBy: "Pat Processor at LendHous",
  draws: [
    {
      id: "demo-2", askedOn: "2026-11-30T14:00:00Z", stage: "approved", status: "Approved. It's released once the lien waivers below are checked and LendHous's own checks are clear.", kind: "progress",
      waivers: [
        { key: "contractor", party: "Sample Construction (FAKE)", contractor: true, state: "needed", note: "", fileName: "" },
        { key: "nto-demo", party: "Coastal Lumber Supply (FAKE)", contractor: false, state: "returned", note: "It wasn't signed. Please send the signed copy.", fileName: "lumber-waiver.pdf" },
      ],
      affidavit: null, waiverAmount: 18_500, invoices: [{ id: "demo-inv-1", name: "Invoice 1042.pdf", at: "2026-11-30T15:00:00Z" }], takesInvoices: false,
    },
    { id: "demo-1", askedOn: "2026-10-20T16:15:00Z", stage: "released", status: "Released on October 24, 2026, $19,850.00 made out to Sample Construction (FAKE).", kind: "progress", waivers: [], affidavit: null, waiverAmount: null, invoices: [], takesInvoices: false },
  ],
};

export default async function ContractorLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (token === "demo") return <ContractorPortal token={null} initial={DEMO} expiresAt={new Date(Date.now() + CONTRACTOR_LINK_DAYS * 86_400_000).toISOString()} />;
  const link = await openContractorLink(token);
  if (!link || link.state !== "open") {
    return (
      <div className="min-h-screen">
        <header className="border-b border-rule"><div className="mx-auto max-w-xl px-4 py-5"><Logo /></div></header>
        <main className="mx-auto max-w-xl px-4 py-12" data-testid="contractor-link-closed">
          <p className="eyebrow">Draws and lien waivers</p>
          <h1 className="mt-3 text-3xl font-normal text-foreground">This link is no longer open.</h1>
          <p className="mt-3 text-sm text-muted-foreground">It may have expired, been replaced by a newer one, or the loan has been paid off. Ask LendHous or the borrower for a new link. Anything you already sent is safe.</p>
        </main>
      </div>
    );
  }
  return <ContractorPortal token={token} initial={link.view} expiresAt={link.deal.contractorLink!.expiresAt} />;
}
