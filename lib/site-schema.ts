import type { SiteContact } from "@/lib/site-contact";

/**
 * The home page's structured data: who LendHous is, for search engines. `sameAs` names its profiles from Settings, which
 * is how Google ties the site, the Business Profile and the social accounts together as one business. Details left
 * blank in Settings are left out. Returned as the text of a <script type="application/ld+json">, with "<" escaped so
 * nothing typed in Settings can end the script early.
 */
export function businessSchema(contact: SiteContact, origin: string): string {
  const site = origin.replace(/\/+$/, "");
  const data = {
    "@context": "https://schema.org",
    "@type": "FinancialService",
    name: "LendHous",
    legalName: "LendHous LLC",
    url: `${site}/`,
    logo: `${site}/icon.png`,
    image: `${site}/images/florida-home.png`,
    description: "Business-purpose loans for real estate investors in Florida: fix and flip, DSCR rental, bridge, construction and portfolio financing.",
    areaServed: { "@type": "State", name: "Florida" },
    ...(contact.phone ? { telephone: contact.phone } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.address ? { address: contact.address } : {}),
    ...(contact.social.length ? { sameAs: contact.social.map((link) => link.url) } : {}),
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
