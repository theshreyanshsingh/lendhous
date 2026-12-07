// Every LendHous email in the brand's look (the board's colors and typefaces, as on the site): the wordmark, a white card
// with the subject as its heading, the text in Verdana, and a dark button for the link that matters. Built from the same
// plain text that goes out alongside it, so the words never differ between the two. Mail apps get tables and inline
// styles only, since many strip everything else, and Georgia and Verdana are on nearly every computer and phone. Pure.

/** The brand board's colors, as the site uses them (app/globals.css). */
const C = { ink: "#202b28", text: "#34403c", sage: "#677d67", page: "#fafbf8", card: "#ffffff", rule: "#e1e3dd", muted: "#eff1ec", faint: "#686f69", link: "#2b5d6a", onInk: "#fafbf8" };
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "Verdana, Geneva, 'DejaVu Sans', sans-serif";

/** The button a link gets, by the page it opens. A link not listed stays a plain link in the text. */
const BUTTONS: [RegExp, string][] = [
  [/\/login\/set-password/, "Choose your password"],
  [/\/photos\//, "Open the photo guide"],
  [/\/apply\//, "Open your application"],
  [/\/closing\//, "Open the closing file"],
  [/\/insurance\//, "Open the insurance page"],
  [/\/contractor\//, "Open the draw page"],
  [/\/payoff-letter\//, "View the payoff letter"],
  [/\/admin(\/|$|\?|#)/, "Open in LendHous"],
];

export type EmailAction = { label: string; url: string };
export type EmailFooter = { address?: string; nmlsId?: string; phone?: string; email?: string };

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const URL_ONLY = /^https?:\/\/\S+$/;
const URL_IN_TEXT = /https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g;

/** The button for a link on a line of its own: the one given for it, else by its page, else none. */
export function buttonFor(url: string, action?: EmailAction): string | null {
  if (action && action.url === url) return action.label;
  if (/\/unsubscribe/.test(url)) return null;
  let path: string;
  try { path = new URL(url).pathname; } catch { return null; }
  return BUTTONS.find(([pattern]) => pattern.test(path))?.[1] ?? null;
}

/** A line of text with its web addresses linked. Escaped first, so nothing in a name or a note can become markup. */
const linked = (line: string) => escapeHtml(line).replace(URL_IN_TEXT, (url) => `<a href="${url}" style="color:${C.link};text-decoration:underline;word-break:break-all;">${url}</a>`);

const paragraph = (html: string, style = "") => `<p style="margin:0 0 16px;font-family:${SANS};font-size:14px;line-height:1.7;color:${C.text};${style}">${html}</p>`;

/** A dark button, as a table so Outlook draws it too, with the address under it for mail apps that block buttons. */
function button(label: string, url: string) {
  const href = escapeHtml(url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 12px;"><tr><td bgcolor="${C.ink}" align="center" style="background:${C.ink};border-radius:2px;text-align:center;">`
    + `<a href="${href}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:14px;font-weight:bold;line-height:1.2;color:${C.onInk};text-decoration:none;text-align:center;border-radius:2px;">${escapeHtml(label)}</a>`
    + `</td></tr></table>`
    + `<p style="margin:0 0 20px;font-family:${SANS};font-size:11px;line-height:1.6;color:${C.faint};">Or copy this address into your browser:<br><a href="${href}" style="color:${C.link};word-break:break-all;">${href}</a></p>`;
}

/** One block of the plain text (the lines between blank lines) as HTML. */
function block(text: string, action?: EmailAction): string {
  const lines = text.split("\n").map((line) => line.trimEnd());
  // A signature-style break ("—") starts the small print, like a campaign's address and unsubscribe line.
  if (lines[0].trim() === "—") return `<div style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${C.rule};font-family:${SANS};font-size:11px;line-height:1.6;color:${C.faint};">${lines.slice(1).map(linked).join("<br>")}</div>`;
  const last = lines[lines.length - 1].trim();
  const label = URL_ONLY.test(last) ? buttonFor(last, action) : null;
  if (label) {
    const before = lines.slice(0, -1).filter((line) => line.trim());
    return `${before.length ? paragraph(before.map(linked).join("<br>"), "margin-bottom:12px;") : ""}${button(label, last)}`;
  }
  if (lines.every((line) => /^\s*[-•]\s+/.test(line))) {
    return `<ul style="margin:0 0 16px;padding-left:20px;font-family:${SANS};font-size:14px;line-height:1.7;color:${C.text};">${lines.map((line) => `<li style="margin:0 0 4px;">${linked(line.replace(/^\s*[-•]\s+/, ""))}</li>`).join("")}</ul>`;
  }
  return paragraph(lines.map(linked).join("<br>"));
}

/** The first words of the email, for the line inbox lists show under the subject. */
export function preheader(body: string) {
  const text = body.split(/\n{2,}/).map((part) => part.replace(/\s+/g, " ").trim()).find((part) => part && !URL_ONLY.test(part) && !/^(hi|hello|dear)\b[^.]*,$/i.test(part)) ?? "";
  return text.length > 120 ? `${text.slice(0, 117).trimEnd()}…` : text;
}

/**
 * The email as HTML: the wordmark, the subject as the heading, the body's blocks, a button for the action when the body
 * doesn't already carry a link, and LendHous's details at the foot. The body is the plain text sent alongside.
 */
export function emailHtml({ subject, body, action, footer = {} }: { subject: string; body: string; action?: EmailAction; footer?: EmailFooter }) {
  const blocks = body.replace(/\r\n/g, "\n").trim().split(/\n{2,}/).filter((part) => part.trim());
  const hasLink = /https?:\/\/\S/.test(body);
  const content = blocks.map((part) => block(part, action)).join("") + (action && !hasLink ? button(action.label, action.url) : "");
  const details = [footer.address?.replace(/\s*\n\s*/g, ", "), footer.nmlsId ? `NMLS\u00a0#${footer.nmlsId}` : "", footer.phone, footer.email].filter(Boolean).map((part) => escapeHtml(part!));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;color:${C.page};font-size:1px;line-height:1px;">${escapeHtml(preheader(body))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">
<tr><td align="center" style="padding:36px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 18px;font-family:${SERIF};font-size:26px;line-height:1;letter-spacing:-0.8px;color:${C.ink};">LendHous<span style="color:${C.sage};">.</span></td></tr>
<tr><td bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.rule};border-top:3px solid ${C.sage};border-radius:2px;padding:30px 26px 18px;">
<h1 style="margin:0 0 20px;font-family:${SERIF};font-size:23px;font-weight:normal;line-height:1.3;letter-spacing:-0.3px;color:${C.ink};">${escapeHtml(subject)}</h1>
${content}
</td></tr>
<tr><td style="padding:20px 4px 0;font-family:${SANS};font-size:11px;line-height:1.7;color:${C.faint};">
<span style="font-family:${SERIF};font-size:13px;color:${C.ink};">LendHous<span style="color:${C.sage};">.</span></span> Real estate investment lending. Business-purpose loans only.${details.length ? `<br>${details.join(" · ")}` : ""}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
