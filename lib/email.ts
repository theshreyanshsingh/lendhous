// Mail, ported from UPB Capital's lib/email.ts: Resend, then SMTP, then the server log, and always an in-app notice.
// Lendhous adds legal notices (Spec v3 12.1 "(L)"), which go out whatever the user's preferences say.
import { randomUUID } from "node:crypto";
import { encryptField } from "@/lib/crypto";
import { emailHtml, type EmailAction } from "@/lib/email-layout";
import { notDeleted, prisma } from "@/lib/prisma";
import { deliverable, deskRecipients, resolveMailTransport, type MailTransport } from "@/lib/mail-config";
import { noticeContext } from "@/lib/notifications";
import { routeNotice, safeLink } from "@/lib/notice-topics";
import { siteContact } from "@/lib/site-contact";
import { pushMessage, pushReady, pushTo } from "./push";

type Attachment = { filename: string; content: Buffer };

/** The site's address for a path in the app, for a button in an email; none without NEXT_PUBLIC_APP_URL. */
const appLink = (path?: string) => { const origin = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, ""); return origin && path ? `${origin}${path}` : undefined; };

/** The branded HTML that goes out with the plain text (lib/email-layout.ts), with LendHous's details from Settings at the foot. */
async function htmlFor(subject: string, body: string, action?: EmailAction) {
  const contact = await siteContact().catch(() => null);
  return emailHtml({ subject, body, action, footer: contact ? { address: contact.address, nmlsId: contact.nmlsId, phone: contact.phone, email: contact.email } : {} });
}

async function deliver(transport: MailTransport, toEmail: string, subject: string, body: string, replyTo?: string, attachments: Attachment[] = [], headers: Record<string, string> = {}, action?: EmailAction) {
  const from = process.env.EMAIL_FROM || "Lendhous <team@localhost>";
  const html = await htmlFor(subject, body, action);
  if (transport === "resend") {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [toEmail], subject, text: body, html, ...(Object.keys(headers).length ? { headers } : {}), ...(replyTo ? { reply_to: replyTo } : {}), ...(attachments.length ? { attachments: attachments.map((file) => ({ filename: file.filename, content: file.content.toString("base64") })) } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Resend ${response.status}: ${detail.slice(0, 300)}`);
    }
    return;
  }
  if (transport === "smtp") {
    const nodemailer = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" } : undefined,
    });
    await transporter.sendMail({ from, to: toEmail, subject, text: body, html, replyTo, attachments, headers });
  }
}

export async function notify(toEmail: string, subject: string, body: string, options: { eventCode?: string; legal?: boolean; replyTo?: string; url?: string; loan?: string } = {}) {
  const user = await prisma.user.findUnique({ where: { email: toEmail }, select: { id: true, notifyEmail: true, notifyInApp: true, noticeTopics: true } });
  const eventCode = options.eventCode ?? "";
  // Email now, in tomorrow's summary, or only here, by the person's choice for this kind of update (lib/notice-topics.ts).
  const route = routeNotice({ eventCode, legal: Boolean(options.legal), email: user?.notifyEmail ?? true, inApp: user?.notifyInApp ?? true, choices: user?.noticeTopics, hasAccount: Boolean(user) });
  const link = safeLink(options.url);
  // To their phone or computer, where they turned notifications on there (lib/push.ts). A failure never stops the rest.
  if (user && route.push && pushReady()) await pushTo(user.id, pushMessage(subject, body, link ?? "/admin/account/notifications", eventCode)).catch(() => 0);
  if (!route.email && !route.keep) return;
  const transport = deliverable(toEmail) ? resolveMailTransport() : "log";
  let delivery: string = route.email ? transport : route.summary ? "daily" : "skipped";
  if (route.email && transport === "log") {
    console.info(`[lendhous-mail] to=${toEmail} subject=${subject}\n${body}`);
  } else if (route.email) {
    try {
      // The page the notice is about gets a button, unless the text already links somewhere.
      const page = appLink(link);
      await deliver(transport, toEmail, subject, body, options.replyTo, [], {}, page ? { label: "Open in LendHous", url: page } : undefined);
    } catch (error) {
      delivery = "failed";
      console.error(`[lendhous-mail] ${transport} failed for ${toEmail}:`, error);
      console.info(`[lendhous-mail] to=${toEmail} subject=${subject}\n${body}`);
    }
  }
  if (!route.keep) return;
  // Alerts can quote a client's details, so the saved copy is encrypted like the record it came from.
  const id = randomUUID();
  await prisma.notification.create({ data: { id, toEmail, userId: user?.id, subject: encryptField(subject, noticeContext("subject", id)), body: encryptField(body, noticeContext("body", id)), delivery, legal: Boolean(options.legal), eventCode, ...(options.loan ? { loan: options.loan } : {}), ...(link ? { link } : {}), ...(route.readNow ? { readAt: new Date() } : {}) } });
}

/** The once-a-day email of held notices. Sent bare, like a password link, so the summary isn't saved as one more notice. */
/** A campaign email (lib/campaigns.ts): not kept as a notice, with a one-click unsubscribe for mail apps (RFC 8058). */
export async function sendCampaignEmail(toEmail: string, subject: string, body: string, unsubscribeUrl: string) {
  const transport = deliverable(toEmail) ? resolveMailTransport() : "log";
  if (transport === "log") console.info(`[lendhous-mail] campaign to=${toEmail} subject=${subject}`);
  else await deliver(transport, toEmail, subject, body, undefined, [], { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  return transport;
}

export async function sendSummary(toEmail: string, subject: string, body: string) {
  const transport = deliverable(toEmail) ? resolveMailTransport() : "log";
  if (transport === "log") console.info(`[lendhous-mail] to=${toEmail} subject=${subject}\n${body}`);
  else await deliver(transport, toEmail, subject, body);
  return transport;
}

/**
 * For mail that carries something live, a password link. It skips notify(), so the secret never sits
 * in the notifications table or, when delivery fails, in the log. Returns how it went so the screen can say so.
 */
async function sendSecret(toEmail: string, subject: string, body: string, attachments: Attachment[] = [], action?: EmailAction): Promise<"sent" | "logged" | "failed"> {
  const transport = deliverable(toEmail) ? resolveMailTransport() : "log";
  if (transport === "log") {
    console.info(`[lendhous-mail] to=${toEmail} subject=${subject}${attachments.length ? ` attachments=${attachments.map((file) => file.filename).join(",")}` : ""}\n${body}`);
    return "logged";
  }
  try {
    await deliver(transport, toEmail, subject, body, undefined, attachments, {}, action);
    return "sent";
  } catch (error) {
    console.error(`[lendhous-mail] ${transport} failed for ${toEmail}:`, error);
    return "failed";
  }
}

export function sendPasswordLink(toEmail: string, link: string, reason: { invitedBy: string; roles: string } | "admin" | "self" | "signup") {
  const invited = typeof reason === "object";
  if (reason === "signup") return sendSecret(toEmail, "Confirm your email to finish your LendHous account", `Thanks for signing up with LendHous.\n\nConfirm this is your email and choose a password here:\n${link}\n\nThe link works once and expires in seven days. Until you use it, the account can't sign in. If you didn't sign up, ignore this email and nothing happens.`, [], { label: "Confirm and set password", url: link });
  const opening = invited ? `${reason.invitedBy} added you to LendHous as ${reason.roles}.` : reason === "admin" ? "Your LendHous administrator sent you a new password link." : "Someone asked to reset the password on your LendHous account.";
  return sendSecret(toEmail, invited ? "You're invited to LendHous" : "Set a new LendHous password", `${opening}\n\nSet your password here:\n${link}\n\nThe link works once and expires in seven days. If you weren't expecting this, ignore it and nothing changes.`, [], { label: invited ? "Accept the invitation" : "Set a new password", url: link });
}

/** A photo link is a live key to one upload page, so like a password link it stays out of the notifications table. */
export function sendPhotoLinkMail(toEmail: string, details: { to: string; sentBy: string; address: string; link: string; expires: string; storm?: string }) {
  if (details.storm) return sendSecret(toEmail, `Photos after ${details.storm}: ${details.address}`, `Hi ${details.to},\n\n${details.storm} has passed. We hope you and everyone at ${details.address} are safe. When it's safe to go, please send LendHous photos of the property: each side, the roof, and any damage. If there's damage, also call your insurance company.\n\nOpen this link on your phone and it will walk you through it. You don't need an account:\n${details.link}\n\nThe link works until ${details.expires}. Please don't forward it.`);
  return sendSecret(toEmail, `Photos needed: ${details.address}`, `Hi ${details.to},\n\n${details.sentBy} asked for photos of the finished work at ${details.address}. They go to LendHous.\n\nOpen this link on your phone and it will walk you through what to photograph. You don't need an account:\n${details.link}\n\nThe link works until ${details.expires}. Please don't forward it. If you weren't expecting this, ignore it.`);
}

/**
 * The general contractor's link to a loan's draws (lib/contractor-link.ts). It's a live key to upload lien waivers, so
 * like a photo link it stays out of the notifications table; the loan records who it went to.
 */
export function sendContractorLinkMail(toEmail: string, details: { to: string; sentBy: string; contractor: string; owner: string; address: string; link: string; expires: string }) {
  const first = details.to.split(" ")[0] || details.to;
  return sendSecret(toEmail, `Draws and lien waivers: ${details.address}`, `Hi ${first},\n\n${details.sentBy} opened a secure page for ${details.contractor} on ${details.owner}'s project at ${details.address}, which LendHous is financing.\n\nFor each draw it shows where it stands and when it's paid, and it has Florida's lien waiver form filled in for you and for anyone who served a notice to owner. Send the signed waivers, your final payment affidavit on the last draw, and your invoices there. You don't need an account:\n${details.link}\n\nThe link works until ${details.expires}. Please don't forward it. If you weren't expecting this, ignore it.`, [], { label: "Open the draw page", url: details.link });
}

/**
 * A payoff letter, with its PDF, to whoever asked for it. It carries a link to the letter, so like a photo link it stays
 * out of the notifications table; the loan records who it went to and how sending went.
 */
export function sendPayoffLetterMail(toEmail: string, subject: string, body: string, pdf: Attachment) {
  return sendSecret(toEmail, subject, body, [pdf]);
}

/** A letter with its PDF attached, like a decline notice. Kept out of the notifications table: the loan records who it went to. */
export function sendLetterMail(toEmail: string, subject: string, body: string, pdf: Attachment) {
  return sendSecret(toEmail, subject, body, [pdf]);
}

/** Team alerts go to every approved owner-admin, to TEAM_EMAIL when it is set, and to anyone else named (a loan's team). */
export async function notifyTeam(subject: string, body: string, eventCode = "", replyTo?: string, also: string[] = [], about: { url?: string; loan?: string } = {}) {
  const owners = await prisma.user.findMany({
    where: { accountStatus: "APPROVED", ...notDeleted, roles: { some: { role: "ADMIN_OWNER" } } },
    select: { email: true },
  });
  const recipients = deskRecipients([...owners.map((owner) => owner.email), ...also], process.env.TEAM_EMAIL);
  if (!recipients.length) console.warn(`[lendhous-mail] no team recipient for ${subject}`);
  for (const email of recipients) await notify(email, subject, body, { eventCode, replyTo, ...about });
}
