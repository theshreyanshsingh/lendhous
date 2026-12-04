import { describe, expect, it } from "vitest";
import { checkCopy, DISCLAIMER } from "@/lib/copy-check";
import { contactFrom, smsHref } from "@/lib/site-contact";
import { businessSchema } from "@/lib/site-schema";
import { cleanProfileUrl, socialLinksFrom, socialLinksFromForm } from "@/lib/social-links";

const promises = (text: string) => checkCopy(text).flags.filter((flag) => flag.kind === "promise").map((flag) => flag.phrase);
const plain = (text: string) => checkCopy(text).flags.filter((flag) => flag.kind === "plain");
const adds = (text: string) => checkCopy(text).flags.filter((flag) => flag.kind === "add");

describe("the copy check: no rate or price promises", () => {
  it("holds back a post that promises approval, a rate, a price or a time", () => {
    const report = checkCopy("Guaranteed approval! Lowest rates in Florida. Close in 7 days with no fees. 90% LTV at 9.99% interest.");
    expect(report.ready).toBe(false);
    expect(promises("Guaranteed approval! Lowest rates in Florida. Close in 7 days with no fees. 90% LTV at 9.99% interest.")).toEqual(["Guaranteed", "Lowest rates", "Close in 7 days", "no fees", "90%", "9.99%"]);
    expect(report.flags.find((flag) => flag.phrase === "90%")?.instead).toBe("up to 90%");
    expect(report.flags.find((flag) => flag.phrase === "Close in 7 days")?.instead).toBe("can close in as little as 7 days");
  });
  it("catches a starting rate or payment, a payment figure and approval talk", () => {
    expect(promises("Rates from 8.5%. Payments as low as $1,200 a month.")).toEqual(expect.arrayContaining(["Rates from", "8.5%", "$1,200"]));
    expect(promises("You're pre-approved, everyone qualifies.")).toEqual(["pre-approved", "everyone qualifies"]);
    expect(promises("Same-day funding on every deal.")).toEqual(["Same-day funding"]);
  });
  it("lets hedged figures, times and a quote's credit check through", () => {
    expect(promises("We lend up to 90% of the purchase and 100% of the rehab.")).toEqual([]);
    expect(promises("Investors can close in as little as 10 days.")).toEqual([]);
    expect(promises("No credit check for a quote. See your terms at lendhous.com/start")).toEqual([]);
    expect(promises("No credit check, just fast cash.")).toEqual(["No credit check"]);
  });
  it("is ready to post when nothing reads as a promise, whatever else it suggests", () => {
    const report = checkCopy("We utilize our team in order to help you.");
    expect(report.ready).toBe(true);
    expect(plain("We utilize our team in order to help you.").map((flag) => flag.instead)).toEqual(["use", "to"]);
  });
});

describe("the copy check: plain language", () => {
  it("asks for an acronym to be spelled out once, and stops once it is", () => {
    expect(plain("Loans based on ARV.").map((flag) => flag.phrase)).toEqual(["ARV"]);
    expect(plain("Loans based on the after-repair value (ARV).").map((flag) => flag.phrase)).toEqual([]);
  });
  it("flags long sentences, shouting, piles of exclamation marks and a long opening", () => {
    const long = "This sentence keeps on going and going with words that could have been split into two or three shorter sentences for anyone reading on a phone today.";
    expect(plain(long).some((flag) => flag.why.startsWith("A long sentence"))).toBe(true);
    expect(plain("HUGE news for investors!!").map((flag) => flag.phrase)).toEqual(expect.arrayContaining(["HUGE", "!"]));
    expect(plain("DSCR loans for rentals.").map((flag) => flag.phrase)).toEqual(["DSCR"]);
    expect(plain(`${"word ".repeat(30)}end.`).some((flag) => flag.why.includes("125 characters"))).toBe(true);
  });
  it("counts words and gives a reading grade", () => {
    const report = checkCopy("Find the deal. We help fund it.");
    expect(report.words).toBe(7);
    expect(report.sentences).toBe(2);
    expect(report.grade).toBeLessThanOrEqual(8);
  });
});

describe("the copy check: what a post should carry", () => {
  it("asks for the disclaimer when a post names a number or a limit, until it's there", () => {
    expect(adds("We lend up to 90% of the purchase. Get a quote at lendhous.com/start").map((flag) => flag.instead)).toEqual([DISCLAIMER]);
    expect(adds(`We lend up to 90% of the purchase. ${DISCLAIMER} Get a quote at lendhous.com/start`)).toEqual([]);
  });
  it("asks for one call to action on a post of any length", () => {
    expect(adds("A kitchen, a roof and a new life for a 1950s ranch house in Ocala.").some((flag) => flag.why.startsWith("End with one call to action"))).toBe(true);
    expect(adds("A kitchen, a roof and a new life for a 1950s ranch house in Ocala. Link in bio.")).toEqual([]);
  });
});

describe("LendHous's profiles", () => {
  it("keeps an https address on the network's own site, and turns a handle into one", () => {
    expect(cleanProfileUrl("instagram", "instagram.com/lendhous")).toBe("https://instagram.com/lendhous");
    expect(cleanProfileUrl("instagram", "@lendhous")).toBe("https://www.instagram.com/lendhous/");
    expect(cleanProfileUrl("tiktok", "@lendhous")).toBe("https://www.tiktok.com/@lendhous");
    expect(cleanProfileUrl("youtube", "http://www.youtube.com/@lendhous#top")).toBe("https://www.youtube.com/@lendhous");
    expect(cleanProfileUrl("linkedin", "https://www.linkedin.com/company/lendhous")).toBe("https://www.linkedin.com/company/lendhous");
    expect(cleanProfileUrl("google", "https://g.page/r/abc123")).toBe("https://g.page/r/abc123");
    expect(cleanProfileUrl("google", "https://www.google.com/maps/place/LendHous")).toBe("https://www.google.com/maps/place/LendHous");
  });
  it("keeps nothing that isn't a profile on that network", () => {
    expect(cleanProfileUrl("instagram", "https://evil.example/instagram.com")).toBe("");
    expect(cleanProfileUrl("instagram", "https://instagram.com.evil.example/lendhous")).toBe("");
    expect(cleanProfileUrl("facebook", "javascript:alert(1)")).toBe("");
    expect(cleanProfileUrl("facebook", "https://www.facebook.com/")).toBe("");
    expect(cleanProfileUrl("google", "https://www.google.com/search?q=lendhous")).toBe("");
    expect(cleanProfileUrl("linkedin", "@lendhous")).toBe("");
    expect(cleanProfileUrl("youtube", "https://user:pass@youtube.com/@x")).toBe("");
  });
  it("lists the saved ones in order, and keeps what the form didn't send", () => {
    expect(socialLinksFrom({ youtube: "https://youtube.com/@lendhous", facebook: "https://facebook.com/lendhous", tiktok: "" }).map((link) => link.label)).toEqual(["Facebook", "YouTube"]);
    expect(socialLinksFrom(null)).toEqual([]);
    const form = new FormData();
    form.set("social-instagram", "@lendhous");
    form.set("social-facebook", "");
    const saved = socialLinksFromForm(form, { facebook: "https://facebook.com/old", youtube: "https://youtube.com/@lendhous" });
    expect(saved).toMatchObject({ instagram: "https://www.instagram.com/lendhous/", facebook: "", youtube: "https://youtube.com/@lendhous" });
  });
});

describe("Call, Text and the business's structured data", () => {
  it("carries the texting number and profiles in the site's contact details", () => {
    const contact = contactFrom({ lenderPhone: "(305) 555-0100", textPhone: " (305) 555-0199 ", socialLinks: { instagram: "@lendhous" } });
    expect(contact.text).toBe("(305) 555-0199");
    expect(contact.social).toEqual([{ key: "instagram", label: "Instagram", url: "https://www.instagram.com/lendhous/" }]);
    expect(smsHref("+1 (305) 555-0199")).toBe("sms:+13055550199");
  });
  it("names the business, its details and profiles, and leaves out what's blank", () => {
    const contact = contactFrom({ lenderPhone: "(305) 555-0100", contactEmail: "hello@lendhous.com", socialLinks: { facebook: "https://facebook.com/lendhous", google: "https://g.page/r/abc" } });
    const data = JSON.parse(businessSchema(contact, "https://lendhous.com/"));
    expect(data).toMatchObject({ "@type": "FinancialService", name: "LendHous", url: "https://lendhous.com/", telephone: "(305) 555-0100", email: "hello@lendhous.com", sameAs: ["https://facebook.com/lendhous", "https://g.page/r/abc"] });
    expect(data).not.toHaveProperty("address");
    expect(JSON.parse(businessSchema(contactFrom({}), "https://lendhous.com"))).not.toHaveProperty("sameAs");
  });
  it("can't be closed early by anything typed in Settings", () => {
    const html = businessSchema(contactFrom({ lenderAddress: "</script><script>alert(1)</script>" }), "https://lendhous.com");
    expect(html).not.toContain("</script>");
    expect(JSON.parse(html).address).toBe("</script><script>alert(1)</script>");
  });
});
