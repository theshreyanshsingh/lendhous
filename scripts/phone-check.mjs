// Phone layout check against a running server and a seeded database: on every page, at phone widths, nothing may stick
// out past the screen and nothing may scroll sideways. Usage: npm run build && npm start, then npm run phone:check
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

if (existsSync(".env")) process.loadEnvFile(".env");
const BASE = process.env.BASE_URL || "http://localhost:3000";
const CHROME = process.env.CHROME || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome");
const PASSWORD = "Lendhous2026!";
const WIDTHS = [320, 375, 430, 768];

const PUBLIC = ["/", "/embed/quote", "/programs", "/rates", "/rewards", "/book", "/florida", "/florida/broward", "/programs/fix-flip", "/programs/dscr", "/programs/bridge", "/programs/construction", "/programs/portfolio", "/about", "/resources", "/resources/first-investment", "/resources/leverage", "/resources/dscr-explained", "/resources/draws", "/resources/interest-only", "/calculators", "/start", "/contact", "/disclosures", "/privacy", "/terms", "/login", "/login/forgot", "/login/signup", "/photos/demo", "/apply/demo", "/closing/demo", "/insurance/demo", "/contractor/demo", "/payoff", "/payoff-letter/demo", "/verify/demo"];
const SEATS = {
  "olivia.owner@lendhous.test": ["/admin", "/admin/collections", "/admin/reports", "/admin/errors", "/admin/letters", "/admin/tax", "/admin/brokers", "/admin/deals/d1", "/admin/deals/d2", "/admin/deals/d3", "/admin/deals/d5", "/admin/deals/d6", "/admin/deals/d4", "/admin/deals/d13", "/admin/deals/d7", "/admin/deals/d14", "/admin/deals/d11", "/admin/deals/d10", "/admin/deals/d16", "/admin/deals/d8", "/admin/deals/d15", "/admin/capital", "/admin/loan-sales", "/admin/draws", "/admin/servicing", "/admin/storms", "/admin/leads", "/admin/members", "/admin/audit", "/admin/partners", "/admin/settings", "/admin/conditions", "/admin/pricing", "/admin/new-loan", "/admin/account/notifications", "/admin/account/security"],
  "alex.sample@lendhous.test": ["/admin/borrower", "/admin/borrower/documents", "/admin/account/notifications", "/admin/borrower/d1", "/admin/borrower/d2", "/admin/borrower/d18", "/admin/borrower/d3", "/admin/borrower/d4", "/admin/borrower/d8", "/admin/borrower/d1/profile", "/admin/apply"],
  "bea.broker@lendhous.test": ["/admin/broker", "/admin/broker/new", "/admin/broker/deals/d3"],
  "pia.partner@lendhous.test": ["/admin/partner", "/admin/partner/portfolio", "/admin/account/tax", "/admin/partner/teasers/d11", "/admin/partner/teasers/d3"],
  "bella.buyer@lendhous.test": ["/admin/buyer", "/admin/buyer/loans/s-d9", "/admin/buyer/portfolio"],
};
// Tabs and steps that only render after a click.
const CLICKS = { "/admin": ["attention-toggle", "filters-toggle", "layout-board"], "/admin/deals/d8": ["loan-details-toggle", "move-closing", "tab-Conditions", "tab-Closing"], "/admin/deals/d15": ["tab-Closing", "settlement-enter"], "/admin/deals/d3": ["loan-details-toggle"], "/admin/storms": ["check-storms"], "/admin/deals/d11": ["tab-Capital Routing"], "/admin/deals/d10": ["tab-Servicing"], "/start": ["add-comp"], "/embed/quote": ["add-comp"], "/admin/reports": ["range-custom"], "/apply/demo": ["app-next", "app-next"], "/admin/deals/d13": ["tab-Servicing", "waive-fee", "declare-default", "start-payoff", "propose-modification", "add-notice", "add-bankruptcy", "tab-Messages"], "/admin/deals/d2": ["tab-Servicing", "stop-advances"], "/admin/deals/d14": ["tab-Servicing", "approve-extension"], "/admin/deals/d16": ["close-application"], "/admin/deals/d7": ["tab-Closing", "change-wire"], "/admin/borrower/d1": ["close-application", "doc-category-toggle", "timeline-summary"], "/admin/servicing": ["record-payment"], "/admin/apply": ["app-next"], "/admin/deals/d1": ["tab-Credit review", "fill-sponsor"], "/admin/deals/d5": ["tab-Credit review"], "/admin/deals/d6": ["tab-Credit review", "edit-sponsor"], "/photos/demo": ["photo-start", "photo-next", "photo-next", "photo-next", "photo-next"], "/admin/deals/d2": ["tab-Documents", "ask-photos"], "/admin/draws": ["draw-details-toggle", "ask-photos"], "/admin/deals/d3": ["tab-Credit review", "tab-Score & Flags", "tab-Capital Routing", "tab-Documents", "tab-Conditions", "tab-Messages", "manage-replies"], "/admin/borrower/d2": ["request-draw", "draw-pick-plumbing", "draw-next"], "/admin/borrower/d3": ["agents-prompt-later", "ask-value-review"], "/insurance/demo": [] };

// Reads the page in the browser: anything past the right edge, and anything that scrolls sideways.
const measure = () => {
  const width = document.documentElement.clientWidth;
  const name = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""}.${String(el.className.baseVal ?? el.className).split(/\s+/).slice(0, 3).join(".")} "${(el.innerText || "").trim().slice(0, 30).replace(/\n/g, " ")}"`;
  const hiddenByAncestor = (el) => el.closest("[aria-hidden='true'], .sr-only");
  // A row meant to slide sideways (data-scroll-row, like a loan's tabs) may; the row itself still has to fit the page.
  const inScrollRow = (el) => el.parentElement?.closest("[data-scroll-row]");
  const past = [];
  const scrollers = [];
  for (const el of document.querySelectorAll("body *")) {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.position === "fixed") continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || hiddenByAncestor(el)) continue;
    if ((box.right > width + 1 || box.left < -1) && !inScrollRow(el)) past.push(`${name(el)} right=${Math.round(box.right)}`);
    if (["auto", "scroll"].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.hasAttribute("data-scroll-row")) scrollers.push(`${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
  }
  return { docWidth: document.documentElement.scrollWidth, width, past: past.slice(0, 4), scrollers: scrollers.slice(0, 3) };
};

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const failures = [];
let pages = 0;

async function sweep(context, routes) {
  const page = await context.newPage();
  for (const route of routes) {
    await page.goto(BASE + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(150);
    const states = [[route, null], ...(CLICKS[route] ?? []).map((tab) => [`${route} ${tab}`, tab])];
    for (const [label, tab] of states) {
      if (tab) {
        // Some toggles only exist at phone widths (folds a desktop shows open); at other widths there's no such state.
        const target = page.getByTestId(tab).first();
        if (!(await target.isVisible())) continue;
        await target.click();
        await page.waitForTimeout(100);
      }
      const result = await page.evaluate(measure);
      pages += 1;
      if (result.docWidth > result.width + 1 || result.past.length || result.scrollers.length) failures.push(`${result.width}px ${label}\n    page width ${result.docWidth}\n    past the edge: ${result.past.join(" | ") || "none"}\n    scrolls sideways: ${result.scrollers.join(" | ") || "none"}`);
    }
  }
  await page.close();
}

for (const width of WIDTHS) {
  const options = { viewport: { width, height: 800 }, deviceScaleFactor: 1, isMobile: width < 768, hasTouch: true };
  const open = await browser.newContext(options);
  await sweep(open, PUBLIC);
  await open.close();
  for (const [email, routes] of Object.entries(SEATS)) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.goto(BASE + "/login");
    await page.getByTestId("login-email").fill(email);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await page.close();
    await sweep(context, routes);
    await context.close();
  }
}
await browser.close();

// Each run signs in many times, which would trip the sign-in rate limit on the next run.
const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();
await prisma.rateWindow.deleteMany({ where: { key: { startsWith: "login:" } } });
await prisma.$disconnect();

console.log(`Checked ${pages} page states at ${WIDTHS.join(", ")}px.`);
if (failures.length) {
  console.log(`FAIL ${failures.length} overflow:\n${failures.join("\n")}`);
  process.exitCode = 1;
} else console.log("PASS nothing sticks out and nothing scrolls sideways");
