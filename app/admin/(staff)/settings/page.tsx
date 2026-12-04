import { saveSettings } from "@/actions/settings";
import { EmbedSnippet } from "@/components/EmbedSnippet";
import { Notice } from "@/components/notice";
import { PageIntro } from "@/components/page-intro";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { q } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { SLA_KEYS, targetsFrom } from "@/lib/sla";
import { SOCIAL_NETWORKS, socialLinksFrom } from "@/lib/social-links";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

// Only settings that actually change something belong here.
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("manage_roles");
  const params = await searchParams;
  const settings = await getSettings();
  const targets = targetsFrom(settings.slaTargets as never);
  const profiles = new Map(socialLinksFrom(settings.socialLinks).map((link) => [link.key, link.url]));
  return (
    <div className="max-w-2xl space-y-4">
      <PageIntro eyebrow="Account" title="Settings" lede="How LendHous behaves for everyone on this account. Changes are recorded in the audit log." />
      <Notice notice={q(params, "notice")} error={q(params, "error")} />
      <form action={saveSettings} className="glass min-w-0 space-y-5 p-5" data-testid="settings-form">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="offerSampleData" data-testid="setting-sample" className="mt-1" defaultChecked={settings.offerSampleData !== false} />
          <span><b className="font-medium">Offer sample data</b><small className="block text-xs text-muted-foreground">Accounts with no loans see a button to load fake data in their browser. Turn this off before real clients sign in.</small></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="allowSignup" data-testid="setting-signup" className="mt-1" defaultChecked={settings.allowSignup !== false} />
          <span><b className="font-medium">Let borrowers create their own accounts</b><small className="block text-xs text-muted-foreground">Anyone, a contractor or investor, can sign up at /login/signup, confirm their email, then apply and send property photos. Turn it off to take borrowers by invitation only.</small></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="allowCallBooking" data-testid="setting-calls" className="mt-1" defaultChecked={settings.allowCallBooking !== false} />
          <span><b className="font-medium">Let visitors book a call</b><small className="block text-xs text-muted-foreground">Half-hour calls on /book, 10 to 4 Eastern on business days. Each booking emails the team and the visitor, and shows on the leads page.</small></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="lateFeesToInvestors" data-testid="setting-late-fees" className="mt-1" defaultChecked={settings.lateFeesToInvestors === true} />
          <span><b className="font-medium">Pass late fees to partners and buyers</b><small className="block text-xs text-muted-foreground">Off: LendHous keeps late fees as servicer. On: each investor gets their share, in their statements from the next one. Follow what the participation and sale agreements say.</small></span>
        </label>
        <label className="block"><span className="label">Sign staff out after this many idle minutes</span><input name="staffIdleMinutes" data-testid="setting-idle" type="number" min={5} max={480} className="desk-input w-32!" defaultValue={settings.staffIdleMinutes} required /></label>
        <label className="block"><span className="label">Delete read notifications after this many years</span><input name="retentionYears" data-testid="setting-retention" type="number" min={1} max={30} className="desk-input w-32!" defaultValue={settings.retentionYears} required /><span className="mt-1 block text-[11px] text-faint">Loan files and the audit log are never deleted by this.</span></label>
        <label className="block"><span className="label">LendHous&apos;s mailing address</span><input name="lenderAddress" data-testid="setting-address" className="desk-input" maxLength={300} defaultValue={settings.lenderAddress} placeholder="Street, city, state ZIP" /><span className="mt-1 block text-[11px] text-faint">Shown on the website&apos;s footer and Contact page, and printed on decline notices, which Reg B requires to carry the lender&apos;s address. They can&apos;t be sent without it.</span></label>
        <label className="block"><span className="label">LendHous&apos;s phone</span><input name="lenderPhone" data-testid="setting-phone" className="desk-input w-56!" maxLength={40} defaultValue={settings.lenderPhone} /><span className="mt-1 block text-[11px] text-faint">Shown on the website and printed on letters.</span></label>
        <label className="block"><span className="label">Number that takes texts (optional)</span><input name="textPhone" data-testid="setting-text-phone" className="desk-input w-56!" maxLength={40} defaultValue={settings.textPhone ?? ""} /><span className="mt-1 block text-[11px] text-faint">Often the same as the phone above, if it can take texts. On a phone, the website shows a Text button beside Call. Blank shows Call only.</span></label>
        <label className="block"><span className="label">Email for the website&apos;s Contact page</span><input name="contactEmail" data-testid="setting-contact-email" type="email" className="desk-input" maxLength={200} defaultValue={settings.contactEmail} placeholder="hello@…" /><span className="mt-1 block text-[11px] text-faint">Shown to anyone on the website, with the address and phone. Blank shows the address and phone only.</span></label>
        <label className="block"><span className="label">LendHous&apos;s NMLS ID (if it has one)</span><input name="nmlsId" data-testid="setting-nmls" inputMode="numeric" className="desk-input w-40!" maxLength={12} defaultValue={settings.nmlsId} /><span className="mt-1 block text-[11px] text-faint">Shown in the website&apos;s footer and on its Disclosures page. Ask the attorney which licenses to list there.</span></label>
        <label className="block"><span className="label">Licensing statement for the Disclosures page</span><textarea name="licenseText" data-testid="setting-license-text" className="desk-input min-h-20" maxLength={600} defaultValue={settings.licenseText} placeholder="In the attorney&apos;s words: the licenses LendHous holds, or why it needs none for business-purpose loans" /><span className="mt-1 block text-[11px] text-faint">Shown under Licensing on the website&apos;s Disclosures page, with the NMLS ID if there is one. Blank says only that LendHous makes business-purpose loans across Florida.</span></label>
        <fieldset className="space-y-2" data-testid="setting-social">
          <legend className="label">LendHous&apos;s profiles (optional)</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {SOCIAL_NETWORKS.map((network) => <label key={network.key} className="block"><span className="label">{network.key === "google" ? "Google Business Profile" : network.label}</span><input name={`social-${network.key}`} data-testid={`setting-social-${network.key}`} className="desk-input" maxLength={300} defaultValue={profiles.get(network.key) ?? ""} placeholder={network.key === "google" ? "https://g.page/…" : network.handle ? "@lendhous or the full address" : "https://www.linkedin.com/company/…"} /></label>)}
          </div>
          <small className="block text-xs text-muted-foreground">Linked in the website&apos;s footer, and named to Google as the same business, which helps the Business Profile and search results tie together. Only an address on that network&apos;s own site is kept; anything else is left blank.</small>
        </fieldset>
        <label className="block"><span className="label">How borrowers and partners pay LendHous (shown on funded loans, statements and partners&apos; draw shares)</span><textarea name="paymentInstructions" data-testid="setting-pay" className="desk-input min-h-24" maxLength={1500} defaultValue={settings.paymentInstructions} placeholder={"Wire to: LendHous Servicing LLC\nBank: …\nRouting: …  Account: …\nReference: your loan number"} /><small className="block text-xs text-muted-foreground">LendHous&apos;s own receiving account. Borrowers are told to confirm it by phone before they first send money. Blank tells them to call.</small></label>
        <label className="block"><span className="label">Referral bonus per funded loan, in dollars</span><input name="referralBonus" data-testid="setting-referral" type="number" min={0} max={5000} step={50} inputMode="numeric" className="desk-input w-32!" defaultValue={settings.referralBonusCents / 100 || ""} placeholder="Off" /><small className="block text-xs text-muted-foreground">What a borrower earns when a friend they referred has their first LendHous loan fund. Borrowers with a funded loan get a link to share, and the Rewards page names the amount. Blank or 0 turns the program off. Ask the CPA about a 1099-MISC for anyone paid $600 or more in a year.</small></label>
        <label className="block"><span className="label">Where borrowers leave a review (optional)</span><input name="reviewUrl" data-testid="setting-review" type="url" className="desk-input" maxLength={500} defaultValue={settings.reviewUrl} placeholder="https://g.page/r/…/review" /><small className="block text-xs text-muted-foreground">After closing and after payoff, borrowers are asked how likely they are to recommend LendHous. Anyone who answers 9 or 10 is asked to leave a review here. Blank asks nothing.</small></label>
        <label className="block"><span className="label">The NFIP is authorized through</span><input name="nfipAuthorizedThrough" data-testid="setting-nfip" type="date" className="desk-input w-48!" defaultValue={settings.nfipAuthorizedThrough} /><small className="block text-xs text-muted-foreground">The federal flood program can&apos;t sell or renew policies after this day until Congress extends it (see FEMA&apos;s reauthorization page). From 30 days before, the team is warned; after it, a closing that relies on a new NFIP policy is held until a private flood policy is in place. Update it each time Congress acts.</small></label>
        <fieldset className="space-y-2" data-testid="setting-draw-fees">
          <legend className="label">What checking a draw costs the borrower, in dollars (kept from the money released)</legend>
          <div className="flex flex-wrap gap-3">
            <label className="block"><span className="label">An inspector&apos;s visit</span><input name="drawFeeInspection" data-testid="setting-fee-inspection" type="number" min={0} max={2000} step={5} inputMode="numeric" className="desk-input w-32!" defaultValue={settings.drawFeeInspectionCents / 100 || ""} placeholder="None" /></label>
            <label className="block"><span className="label">A photo review</span><input name="drawFeeDesk" data-testid="setting-fee-desk" type="number" min={0} max={2000} step={5} inputMode="numeric" className="desk-input w-32!" defaultValue={settings.drawFeeDeskCents / 100 || ""} placeholder="None" /></label>
          </div>
          <small className="block text-xs text-muted-foreground">A borrower whose draw qualifies can choose the team&apos;s review of their phone photos instead of a visit: it&apos;s faster, and it can cost less. The fee is fixed when the draw is asked for.</small>
        </fieldset>
        <fieldset className="space-y-2" data-testid="setting-title-check">
          <legend className="label">A title search before draws go out</legend>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="titleCheckDraws" data-testid="setting-title-check-on" className="mt-1" defaultChecked={settings.titleCheckDraws !== false} />
            <span><b className="font-medium">Hold each draw until the title company has searched the records since the mortgage was recorded</b><small className="block text-xs text-muted-foreground">It catches a lien or judgment recorded after closing before more money goes out. The team asks on the draw, and the title company answers through its secure link. An owner can still release a draw past it, with a reason.</small></span>
          </label>
          <label className="block"><span className="label">Only for draws of this many dollars or more (blank for every draw)</span><input name="titleCheckMinDraw" data-testid="setting-title-check-min" type="number" min={0} max={1000000} step={1000} inputMode="numeric" className="desk-input w-40!" defaultValue={settings.titleCheckMinDrawCents / 100 || ""} placeholder="Every draw" /><small className="block text-xs text-muted-foreground">Title companies usually charge for each search, so a threshold saves the fee on small draws.</small></label>
        </fieldset>
        <fieldset className="space-y-2" data-testid="setting-permit-holds">
          <legend className="label">Building permits before draws</legend>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="permitHoldDraws" data-testid="setting-permit-holds-on" className="mt-1" defaultChecked={settings.permitHoldDraws !== false} />
            <span><b className="font-medium">Hold a budget line&apos;s draw until its building permit is issued, and the last draw until every permit is finaled</b><small className="block text-xs text-muted-foreground">Roof, electrical, plumbing, HVAC, structural, window and door, and demolition lines are flagged. The team records each permit on the loan&apos;s Closing tab, or marks a line as needing none with why. An owner can still release a draw past the hold with a reason.</small></span>
          </label>
        </fieldset>
        <fieldset className="space-y-2" data-testid="setting-targets">
          <legend className="label">How long things may wait (PLACEHOLDER targets until you set them)</legend>
          <p className="text-xs text-muted-foreground">Business hours count 9 to 5 Eastern on weekdays, less Florida&apos;s state holidays; 8 of them is one business day. Items turn amber at three quarters of the way and red once past, and red ones go in the morning email.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {SLA_KEYS.map((key) => <label key={key} className="block"><span className="label">{targets[key].label} ({targets[key].business ? "business hours" : "hours"})</span><input name={`sla-${key}`} data-testid={`setting-sla-${key}`} type="number" min={1} max={240} className="desk-input w-32!" defaultValue={targets[key].hours} /></label>)}
          </div>
        </fieldset>
        <SubmitButton className="h-11 text-[13px] font-medium" pendingLabel="Saving…">Save settings</SubmitButton>
      </form>
      {/* GT's own sites: each gets its own name in the reports' quote funnel. */}
      <EmbedSnippet site="wholesale" title="The quote on the wholesale site">Paste this on each property GT&apos;s wholesale company lists, so buyers see LendHous&apos;s financing on the deal. Quotes from it show in the reports as the widget on wholesale.</EmbedSnippet>
      <EmbedSnippet site="realty" title="The quote on the realty site">The same for the realty company&apos;s listings and agent pages. Quotes from it show as the widget on realty.</EmbedSnippet>
    </div>
  );
}
