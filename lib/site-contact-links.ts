/** A phone number as a tel: link: its digits, with a leading + kept. */
export const telHref = (phone: string) => `tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;

/** A number as an sms: link, which opens the phone's messages app with it filled in. */
export const smsHref = (phone: string) => `sms:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;
