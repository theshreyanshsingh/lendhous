import { CopyCheck } from "@/components/CopyCheck";
import { PageIntro } from "@/components/page-intro";
import { requirePermission } from "@/lib/auth";
import { DISCLAIMER } from "@/lib/copy-check";

export const metadata = { title: "Copy check" };

/**
 * The plain-language check every post, caption, ad and video script gets before it goes out, with no rate or price
 * promises (the marketing plan, December 2026). The same people who send email campaigns use it.
 */
export default async function CopyCheckPage() {
  await requirePermission("send_campaigns");
  return (
    <div className="max-w-3xl space-y-4">
      <PageIntro eyebrow="Marketing" title="Copy check" lede="Paste a post before it goes out. It flags anything that reads as a promise about rates, prices, approval or timing, and anything harder to read than it needs to be." />
      <section className="glass min-w-0 p-4 sm:p-5"><CopyCheck /></section>
      <section className="glass min-w-0 space-y-2 p-4 text-sm sm:p-5">
        <h2 className="eyebrow">The rules</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>No rates, rate ranges or payments. Rates depend on the deal and the borrower, so they belong in the quote.</li>
          <li>No promises of approval, pricing or timing. &ldquo;Can close quickly&rdquo;, not &ldquo;closes in 7 days&rdquo;.</li>
          <li>Program limits say &ldquo;up to&rdquo;: up to 90% of the purchase, not 90%.</li>
          <li>A post that names a number or a limit carries the line: &ldquo;{DISCLAIMER}&rdquo;</li>
          <li>Short sentences and everyday words. Spell out ARV, LTV and DSCR the first time.</li>
          <li>One call to action, at the end.</li>
        </ul>
      </section>
    </div>
  );
}
