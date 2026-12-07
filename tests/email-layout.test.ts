import { describe, expect, it } from "vitest";
import { buttonFor, emailHtml, escapeHtml, preheader } from "@/lib/email-layout";
import { campaignFooter } from "@/lib/campaigns";

const LINK = "https://lendhous.com/login/set-password?token=abc123";
const signup = `Thanks for signing up with LendHous.\n\nConfirm this is your email and choose a password here:\n${LINK}\n\nThe link works once and expires in seven days. Until you use it, the account can't sign in. If you didn't sign up, ignore this email and nothing happens.`;

describe("the branded email", () => {
  it("leads with the wordmark and the subject, and turns the link into a button with the address under it", () => {
    const html = emailHtml({ subject: "Confirm your email to finish your LendHous account", body: signup, action: { label: "Confirm and set password", url: LINK } });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain("LendHous<span style=\"color:#677d67;\">.</span>");
    expect(html).toContain(">Confirm your email to finish your LendHous account</h1>");
    expect(html).toContain(`<a href="${LINK}" target="_blank"`);
    expect(html).toContain(">Confirm and set password</a>");
    expect(html).toContain("Or copy this address into your browser:");
    // The button stands in for the link line, and isn't added a second time.
    expect(html.match(/Confirm and set password/g)).toHaveLength(1);
    expect(html).toContain("Confirm this is your email and choose a password here:");
    expect(html).toContain("the account can&#39;t sign in");
    expect(html).toContain("font-family:Georgia");
    expect(html).toContain("font-family:Verdana");
  });
  it("shows the first sentence in the inbox preview", () => {
    expect(preheader(signup)).toBe("Thanks for signing up with LendHous.");
    expect(preheader(`Hi Sam,\n\nYour draw was approved.`)).toBe("Your draw was approved.");
  });
  it("escapes what people typed, so a name or a note can't become markup", () => {
    const html = emailHtml({ subject: "Note from <b>Sam</b>", body: `Sam wrote: <script>alert(1)</script> & "more"` });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;more&quot;");
    expect(html).toContain("<title>Note from &lt;b&gt;Sam&lt;/b&gt;</title>");
    expect(escapeHtml(`<a href="x">'`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;");
  });
  it("names the button by the page a link opens, and leaves others as plain links", () => {
    expect(buttonFor("https://lendhous.com/photos/tok")).toBe("Open the photo guide");
    expect(buttonFor("https://lendhous.com/closing/tok")).toBe("Open the closing file");
    expect(buttonFor("https://lendhous.com/admin/deals/d1")).toBe("Open in LendHous");
    expect(buttonFor("https://lendhous.com/unsubscribe?t=1")).toBeNull();
    expect(buttonFor("https://example.com/somewhere")).toBeNull();
    expect(buttonFor(LINK, { label: "Set a new password", url: LINK })).toBe("Set a new password");
    const html = emailHtml({ subject: "s", body: "See https://example.com/page for more." });
    expect(html).toContain(`<a href="https://example.com/page" style="color:#2b5d6a;text-decoration:underline;word-break:break-all;">https://example.com/page</a> for more.`);
  });
  it("adds the page a notice is about as a button only when the text doesn't already link somewhere", () => {
    const action = { label: "Open in LendHous", url: "https://lendhous.com/admin/draws" };
    expect(emailHtml({ subject: "s", body: "A draw is waiting.", action })).toContain(">Open in LendHous</a>");
    expect(emailHtml({ subject: "s", body: "A draw is waiting: https://lendhous.com/admin/draws/x", action })).not.toContain(">Open in LendHous</a>");
  });
  it("sets a campaign's address and unsubscribe line as small print, and lists LendHous's details at the foot", () => {
    const html = emailHtml({ subject: "News", body: `Rates are out.${campaignFooter("1 Main St\nMiami, FL", "https://lendhous.com/unsubscribe?t=9")}`, footer: { address: "1 Main St\nMiami, FL 33101", nmlsId: "123456", phone: "(305) 555-0100", email: "hello@lendhous.com" } });
    expect(html).toContain("border-top:1px solid #e1e3dd;font-family:Verdana");
    expect(html).toContain(`To stop these emails: <a href="https://lendhous.com/unsubscribe?t=9"`);
    expect(html).not.toContain(">Open the link</a>");
    expect(html).toContain("1 Main St, Miami, FL 33101 · NMLS\u00a0#123456 · (305) 555-0100 · hello@lendhous.com");
  });
  it("turns a list of lines starting with dashes into a list", () => {
    expect(emailHtml({ subject: "s", body: "Still needed:\n\n- Bank statement\n- Insurance binder" })).toContain(`<li style="margin:0 0 4px;">Bank statement</li><li style="margin:0 0 4px;">Insurance binder</li>`);
  });
});
