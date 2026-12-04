/**
 * LendHous's public profiles, as an owner sets them in Settings: linked in the site's footer and named to search engines
 * as the same business (the home page's structured data). Each is kept only as an https address on its network's own
 * site, so the footer can never link anywhere else.
 */
export const SOCIAL_NETWORKS = [
  { key: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com"], handle: (name: string) => `https://www.facebook.com/${name}` },
  { key: "instagram", label: "Instagram", hosts: ["instagram.com"], handle: (name: string) => `https://www.instagram.com/${name}/` },
  { key: "tiktok", label: "TikTok", hosts: ["tiktok.com"], handle: (name: string) => `https://www.tiktok.com/@${name}` },
  { key: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"], handle: (name: string) => `https://www.youtube.com/@${name}` },
  { key: "linkedin", label: "LinkedIn", hosts: ["linkedin.com"], handle: null },
  // The Google Business Profile: its share link (g.page, share.google, maps.app.goo.gl) or its Maps page.
  { key: "google", label: "Google", hosts: ["g.page", "share.google", "maps.app.goo.gl", "google.com"], handle: null },
] as const;

export type SocialKey = (typeof SOCIAL_NETWORKS)[number]["key"];
export type SocialLink = { key: SocialKey; label: string; url: string };

/**
 * A profile's address as it's kept, or "" if it isn't one: https, on the network's own site or a subdomain of it, and
 * not just the network's home page. "@name" works for the networks with handles (Instagram, TikTok, YouTube, Facebook).
 */
export function cleanProfileUrl(key: SocialKey, value: unknown): string {
  const network = SOCIAL_NETWORKS.find((entry) => entry.key === key);
  const raw = String(value ?? "").trim();
  if (!network || !raw || raw.length > 300) return "";
  const handle = /^@([A-Za-z0-9._-]{1,60})$/.exec(raw);
  if (handle) return network.handle ? network.handle(handle[1]) : "";
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password || url.port) return "";
  const host = url.hostname.toLowerCase();
  if (!network.hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) return "";
  if (url.pathname.replace(/\/+$/, "") === "" && !url.search) return "";
  // On google.com itself, only a Maps page is a business profile (not a search).
  if (key === "google" && (host === "google.com" || host === "www.google.com") && !url.pathname.startsWith("/maps")) return "";
  url.protocol = "https:";
  url.hash = "";
  return url.toString();
}

/** The profiles saved in Settings, in the order above, leaving out blanks and anything that isn't a profile. */
export function socialLinksFrom(saved: unknown): SocialLink[] {
  const record = saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  return SOCIAL_NETWORKS.flatMap((network) => {
    const url = cleanProfileUrl(network.key, record[network.key]);
    return url ? [{ key: network.key, label: network.label, url }] : [];
  });
}

/**
 * What the Settings form sent, as it's saved: each network's cleaned address, "" for a blank or anything else. A network
 * the form didn't send keeps what was saved before.
 */
export function socialLinksFromForm(formData: FormData, before: unknown = null): Record<SocialKey, string> {
  const was = new Map(socialLinksFrom(before).map((link) => [link.key, link.url]));
  return Object.fromEntries(SOCIAL_NETWORKS.map((network) => {
    const sent = formData.get(`social-${network.key}`);
    return [network.key, sent === null ? (was.get(network.key) ?? "") : cleanProfileUrl(network.key, sent)];
  })) as Record<SocialKey, string>;
}
