import { getCurrentUser } from "@/lib/auth";
import { lookUpProperty, propertyRecordsOn } from "@/lib/property-lookup";
import { lookupReady, publicFacts } from "@/lib/property-records";
import { viewFor } from "@/lib/permissions";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A property's public records for an address picked or typed on the quote form, the application or a new loan. Public,
// like the address lookup, because the quote form and the application link have no sign-in: rate limited per visitor,
// and paid lookups are capped per day (lib/property-lookup.ts). Owners of record go only to the team.
export async function GET(request: Request) {
  if (!propertyRecordsOn()) return Response.json({ enabled: false });
  const meta = await requestMeta();
  if (!(await consumeRateLimit(`property-records:${meta.ipAddress}`, 30, 60 * 60 * 1000))) return Response.json({ error: "Too many lookups. Type the details instead." }, { status: 429 });
  const asked = new URL(request.url).searchParams;
  const address = { street: (asked.get("street") ?? "").slice(0, 200), city: (asked.get("city") ?? "").slice(0, 100), state: (asked.get("state") ?? "").slice(0, 2).toUpperCase(), zip: (asked.get("zip") ?? "").slice(0, 10) };
  if (!lookupReady(address)) return Response.json({ error: "Enter the street, city, state and ZIP first." }, { status: 400 });
  const result = await lookUpProperty(address);
  if ("error" in result) return Response.json({ error: result.error }, { status: result.off ? 503 : 502 });
  if ("missing" in result) return Response.json({ found: false });
  const user = await getCurrentUser().catch(() => null);
  const staff = Boolean(user && user.accountStatus === "APPROVED" && viewFor(user.roleCodes) === "admin");
  return Response.json({ found: true, facts: staff ? result.facts : publicFacts(result.facts) });
}
