"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, MessageSquare, Phone } from "lucide-react";
import { smsHref, telHref } from "@/lib/site-contact-links";

// The quote is its own page, and a payoff request isn't a new loan.
const HIDDEN = ["/start", "/payoff"];

/**
 * On a phone, once the visitor scrolls past the first screen, the quote rides at the foot of every public page, with Call
 * and Text beside it when Settings has the numbers.
 */
export function SitePhoneCta({ phone = "", text = "" }: { phone?: string; text?: string }) {
  const path = usePathname();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const check = () => setShown(window.scrollY > 480);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [path]);
  if (HIDDEN.some((prefix) => path.startsWith(prefix))) return null;
  return (
    <>
      <div className="phone-cta-space" aria-hidden="true" />
      <div className={`phone-cta${shown ? " on" : ""}${phone || text ? " reach" : ""}`} data-testid="phone-cta" aria-hidden={!shown}>
        <div className="phone-cta-row">
          {phone && <a className="phone-cta-icon" href={telHref(phone)} aria-label={`Call ${phone}`} data-testid="phone-cta-call" tabIndex={shown ? undefined : -1}><Phone size={19} aria-hidden="true" /><span>Call</span></a>}
          {text && <a className="phone-cta-icon" href={smsHref(text)} aria-label={`Text ${text}`} data-testid="phone-cta-text" tabIndex={shown ? undefined : -1}><MessageSquare size={19} aria-hidden="true" /><span>Text</span></a>}
          <Link className="button" href="/start" tabIndex={shown ? undefined : -1}>See your terms <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
        <span>Indicative terms on the spot. No credit check.</span>
      </div>
    </>
  );
}
