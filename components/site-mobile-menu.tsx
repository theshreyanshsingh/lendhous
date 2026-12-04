"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, MessageSquare, Phone, X } from "lucide-react";
import { smsHref, telHref } from "@/lib/site-contact-links";

/**
 * The public site's phone menu. CSS hides it above 700px, where the header shows these links itself. It leads with Call
 * and Text when Settings has the numbers.
 */
export function SiteMobileMenu({ phone = "", text = "" }: { phone?: string; text?: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <>
      <button type="button" className="menu-toggle" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} data-testid="site-menu" onClick={() => setOpen(!open)}>
        {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
      </button>
      <div className="mobile-menu" data-open={open}>
        {(phone || text) && (
          <div className="mobile-menu-reach" data-testid="mobile-reach">
            {phone && <a href={telHref(phone)} aria-label={`Call us at ${phone}`}><Phone size={16} aria-hidden="true" /> Call us</a>}
            {text && <a href={smsHref(text)} aria-label={`Text us at ${text}`}><MessageSquare size={16} aria-hidden="true" /> Text us</a>}
          </div>
        )}
        <Link href="/programs">Loan programs</Link>
        <Link href="/about">About</Link>
        <Link href="/resources">Resources</Link>
        <Link href="/calculators">Calculators</Link>
        <Link href="/rates">Rates and leverage</Link>
        <Link href="/rewards">Borrower rewards</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/login" data-testid="mobile-portal-login">Portal login</Link>
      </div>
    </>
  );
}
