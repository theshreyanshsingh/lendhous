import { getSettings } from "@/lib/settings";
import { socialLinksFrom, type SocialLink } from "@/lib/social-links";

/**
 * LendHous's public contact details, NMLS ID and profiles, as an owner set them in Settings. Blank ones aren't shown.
 * `text` is the number behind the Text buttons, only when one takes texts.
 */
export type SiteContact = { phone: string; text: string; email: string; address: string; nmlsId: string; license: string; social: SocialLink[] };

export const NO_CONTACT: SiteContact = { phone: "", text: "", email: "", address: "", nmlsId: "", license: "", social: [] };

/**
 * The details the public site shows in its footer and on its Contact and Disclosures pages. A page never fails for want
 * of them: if the settings can't be read, it shows the contact forms only.
 */
export async function siteContact(): Promise<SiteContact> {
  try {
    const settings = await getSettings();
    return contactFrom(settings);
  } catch {
    return NO_CONTACT;
  }
}

export function contactFrom(settings: { lenderPhone?: string | null; textPhone?: string | null; contactEmail?: string | null; lenderAddress?: string | null; nmlsId?: string | null; licenseText?: string | null; socialLinks?: unknown }): SiteContact {
  return {
    phone: (settings.lenderPhone ?? "").trim(),
    text: (settings.textPhone ?? "").trim(),
    email: (settings.contactEmail ?? "").trim(),
    address: (settings.lenderAddress ?? "").trim(),
    nmlsId: (settings.nmlsId ?? "").replace(/\D/g, ""),
    license: (settings.licenseText ?? "").trim(),
    social: socialLinksFrom(settings.socialLinks),
  };
}

// Kept apart so the site's phone menu and bar (client components) can use them without the settings read.
export { smsHref, telHref } from "@/lib/site-contact-links";

/** NMLS Consumer Access, where anyone can look a licensee up by its ID. */
export const nmlsLookup = (id: string) => `https://www.nmlsconsumeraccess.org/EntityDetails.aspx/COMPANY/${encodeURIComponent(id)}`;
