/**
 * The quick check every post, caption, ad and video script gets before it goes out (the marketing plan, December 2026):
 * no rate or price promises, and plain language. It reads the words only, so it can miss a promise and can flag one
 * that isn't; anything it says about a rate, a price, approval or timing goes to whoever signs off LendHous's
 * advertising. Runs in the browser as the copy is typed (app/admin/(staff)/copy-check).
 */

export type CopyFlagKind =
  /** Reads as a promise about rates, prices, approval or timing: fix it before posting. */
  | "promise"
  /** Harder to read than it needs to be. */
  | "plain"
  /** Something the post should carry. */
  | "add";

export type CopyFlag = { kind: CopyFlagKind; phrase: string; at: number; why: string; instead?: string };

export type CopyReport = {
  flags: CopyFlag[];
  characters: number;
  words: number;
  sentences: number;
  /** About how many years of school it takes to read easily (Flesch-Kincaid); 0 for no words. */
  grade: number;
  /** Nothing reads as a promise. Plain-language notes and additions don't hold a post back. */
  ready: boolean;
};

// The line that goes under any post naming a number, a program limit or a loan's terms.
export const DISCLAIMER = "Business-purpose loans only. Subject to underwriting and approval.";

const RATE_WORDS = /\b(rates?|interest|apr|apy|points?|fees?|origination|pricing|price|cost|costs|yield)\b/i;
const LEVERAGE_WORDS = /\b(ltv|ltc|arv|loan[- ]to[- ](value|cost)|leverage|financing|financed|of (the )?(purchase|rehab|repairs?|cost|value))\b/i;
// Said earlier in the same sentence, these cover every figure after them ("up to 90% of the purchase and 100% of the rehab").
const HEDGED = /\b(up to|as much as|as little as|as few as|can|may|could|often|usually|typically)\b[^.!?\n]*$/i;
const DISCLAIMED = /\bsubject to (underwriting|approval|credit|eligibility)|not a commitment|terms (vary|may vary)|restrictions apply/i;
const ACTION = /\b(call|text|dm|message|visit|apply|get (a|your) (quote|terms)|book|link in bio|lendhous\.com|sign up|reach out|send (us|the))\b/i;

// Words that read as a promise however they're used.
// `unless` is what may follow the words and make them fine ("no credit check for a quote").
const PROMISES: { pattern: RegExp; why: string; instead?: string; unless?: RegExp }[] = [
  { pattern: /\b(guarantee[sd]?|guaranteeing)\b/gi, why: "Promises an outcome. Every loan is subject to underwriting, so nothing about approval, terms or timing can be guaranteed.", instead: "say what usually happens, or leave it out" },
  { pattern: /\b(pre-?approved|you('re| are) approved|you'?ll be approved|everyone (qualifies|is approved|gets approved)|no one (is )?(turned away|denied)|can'?t be (denied|turned down)|instant approval|automatic approval|100% approval)\b/gi, why: "Tells people they'll be approved before anyone has looked at the deal.", instead: "see if your deal fits" },
  { pattern: /\b(lowest|best|cheapest|unbeatable|beat any|better|great|low|competitive)\s+(interest\s+)?(rates?|pricing|prices?|fees?|terms|costs?)\b/gi, why: "Claims a rate or price that can't be true for every borrower and deal.", instead: "say what the loan is for, not how cheap it is" },
  { pattern: /\b(no|zero|\$0)\s+(fees?|closing costs?|points|origination|junk fees|upfront (fees?|costs?))\b/gi, why: "Says something costs nothing. If a fee can apply to any loan, this is a price promise.", instead: "leave fees to the term sheet" },
  { pattern: /\bfree\s+(money|loans?|appraisals?|closing|cash|capital)\b/gi, why: "Says something costs nothing." },
  { pattern: /\b(payments?|rates?)\s+(as low as|from|starting at|starting from)\b/gi, why: "Names a starting rate or payment: a rate promise to anyone who reads it.", instead: "leave rates to the quote" },
  { pattern: /\b(same[- ]day|next[- ]day|overnight)\s+(approvals?|funding|closings?|closes?|decisions?)\b/gi, why: "Promises a time. Say how long it can take only if it's true for that program, and say \"can\".", instead: "can close quickly once the file is complete" },
  { pattern: /\bno credit check\b/gi, why: "Reads as a loan without a credit check. It's the quote that needs none.", instead: "no credit check for a quote", unless: /^\s*(is needed\s+)?(for|on) (a|the|your) (quote|estimate)/i },
  { pattern: /\b(risk[- ]free|no risk|can'?t lose|sure thing|easy money|get rich)\b/gi, why: "Promises a result from the investment itself." },
];

// Wordy words and phrases, with the plain one. Matched as whole words.
const SWAPS: [RegExp, string][] = [
  [/\butili[sz](e|es|ed|ing)\b/gi, "use"],
  [/\bin order to\b/gi, "to"],
  [/\bprior to\b/gi, "before"],
  [/\bsubsequent to\b/gi, "after"],
  [/\bcommence[sd]?\b/gi, "start"],
  [/\bapproximately\b/gi, "about"],
  [/\bassist(ance|s|ed|ing)?\b/gi, "help"],
  [/\bobtain(s|ed|ing)?\b/gi, "get"],
  [/\bfacilitat(e|es|ed|ing)\b/gi, "help"],
  [/\bin the event that\b/gi, "if"],
  [/\bat this (point in )?time\b/gi, "now"],
  [/\bdue to the fact that\b/gi, "because"],
  [/\ba (large )?number of\b/gi, "some, or the number"],
  [/\bendeavou?r\b/gi, "try"],
  [/\bexpedit(e|es|ed|ing)\b/gi, "speed up"],
  [/\bsufficient\b/gi, "enough"],
  [/\badditional\b/gi, "more"],
  [/\bnumerous\b/gi, "many"],
  [/\b(with regard to|in regards? to|regarding)\b/gi, "about"],
  [/\binquire\b/gi, "ask"],
  [/\bindividuals\b/gi, "people"],
  [/\b(seamless(ly)?|best-in-class|world-class|cutting-edge|synerg(y|ies)|innovative solutions?)\b/gi, "say what it actually does"],
];

// Terms to spell out once, with how. An investor audience knows some, a new one doesn't.
const ACRONYMS: [string, RegExp, string][] = [
  ["ARV", /after[- ]repair value/i, "after-repair value (ARV)"],
  ["LTV", /loan[- ]to[- ]value/i, "loan-to-value (LTV)"],
  ["LTC", /loan[- ]to[- ]cost/i, "loan-to-cost (LTC)"],
  ["DSCR", /debt[- ]service coverage/i, "debt service coverage ratio (DSCR), how well the rent covers the payment"],
  ["APR", /annual percentage rate/i, "annual percentage rate (APR)"],
  ["BRRRR", /buy,? rehab,? rent/i, "buy, rehab, rent, refinance, repeat (BRRRR)"],
  ["REO", /bank[- ]owned/i, "bank-owned (REO)"],
  ["NOI", /net operating income/i, "net operating income (NOI)"],
];
const KNOWN_CAPS = new Set([...ACRONYMS.map(([term]) => term), "LLC", "FAQ", "HOA", "USA", "FHA", "IRS", "NMLS", "SFR", "STR", "DM", "ASAP", "FEMA", "NFIP"]);

const LONG_SENTENCE = 22;
const FIRST_LINE = 125;

export function checkCopy(input: string): CopyReport {
  const text = input.replace(/\r\n?/g, "\n");
  const flags: CopyFlag[] = [];
  const flag = (kind: CopyFlagKind, phrase: string, at: number, why: string, instead?: string) => {
    if (!flags.some((other) => other.kind === kind && other.at === at && other.phrase === phrase && other.why === why)) flags.push({ kind, phrase, at, why, ...(instead ? { instead } : {}) });
  };

  for (const rule of PROMISES) {
    for (const match of text.matchAll(rule.pattern)) {
      const at = match.index ?? 0;
      if (!rule.unless?.test(text.slice(at + match[0].length, at + match[0].length + 40))) flag("promise", match[0], at, rule.why, rule.instead);
    }
  }

  // A percentage next to a rate or fee is a rate promise; next to leverage it needs "up to" in front of it.
  let numbered = false;
  for (const match of text.matchAll(/\b\d+(?:\.\d+)?\s?(%|percent\b)/gi)) {
    numbered = true;
    const at = match.index ?? 0;
    const before = text.slice(Math.max(0, at - 80), at);
    const after = text.slice(at + match[0].length, at + match[0].length + 25);
    const around = text.slice(Math.max(0, at - 40), at + match[0].length + 40);
    // What the figure is of comes first: "90% LTV at 9.99% interest" is one leverage figure and one rate.
    const leverage = LEVERAGE_WORDS.test(after) || (!RATE_WORDS.test(after) && LEVERAGE_WORDS.test(around) && !RATE_WORDS.test(before.slice(-25)));
    if (leverage) {
      if (!HEDGED.test(before)) flag("promise", match[0], at, "A leverage figure without \"up to\" reads as what every loan gets.", `up to ${match[0]}`);
    } else if (RATE_WORDS.test(around)) flag("promise", match[0], at, "Names a rate or fee. Rates depend on the deal and the borrower, so any figure here reads as a promise.", "leave rates to the quote");
  }
  // A dollar figure next to a fee, a payment or a closing cost is a price promise.
  for (const match of text.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|mm|million|thousand)\b)?/gi)) {
    numbered = true;
    const at = match.index ?? 0;
    const around = text.slice(Math.max(0, at - 40), at + match[0].length + 40);
    if (/\b(fees?|closing costs?|payments?|per month|a month|monthly|\/mo|down payment|points?)\b/i.test(around)) flag("promise", match[0], at, "Names a price or payment.", "leave prices to the term sheet");
  }
  // "Close in 10 days" promises the time; "can close in as little as 10 days" doesn't.
  for (const match of text.matchAll(/\b(clos(?:e|es|ing)|fund(?:s|ed|ing)?|approv(?:e|al|ed)|decisions?)\s+(in|within)\s+(\d+|one|two|three|five|seven|ten)\s*(business\s+)?(hours?|days?|weeks?)\b/gi)) {
    const at = match.index ?? 0;
    if (!/\b(can|could|may|as little as|as few as)\b/i.test(text.slice(Math.max(0, at - 25), at + match[0].length))) flag("promise", match[0], at, "Promises a time. Say \"can\", and only if it's true for that program.", `can ${match[0].toLowerCase().replace(/\b(in|within)\b/, "in as little as")}`);
  }
  if (/\b(up to|ltv|ltc|arv|loan amounts?|leverage|loan-to-(value|cost))\b/i.test(text)) numbered = true;

  for (const [pattern, plain] of SWAPS) for (const match of text.matchAll(pattern)) flag("plain", match[0], match.index ?? 0, `A plainer word: "${plain}".`, plain);

  for (const [term, spelled, explained] of ACRONYMS) {
    const at = text.search(new RegExp(`\\b${term}\\b`));
    if (at >= 0 && !spelled.test(text)) flag("plain", term, at, `Spell it out once: ${explained}. Not every reader knows it.`, explained);
  }

  for (const match of text.matchAll(/\b[A-Z]{4,}\b/g)) if (!KNOWN_CAPS.has(match[0])) flag("plain", match[0], match.index ?? 0, "Capitals read as shouting.", match[0][0] + match[0].slice(1).toLowerCase());
  const exclamations = (text.match(/!/g) ?? []).length;
  if (exclamations > 1) flag("plain", "!", text.indexOf("!"), `${exclamations} exclamation marks. One at most, or none.`);
  const hashtags = text.match(/(^|\s)#\w+/g) ?? [];
  if (hashtags.length > 5) flag("plain", hashtags[5].trim(), text.indexOf(hashtags[5].trim()), `${hashtags.length} hashtags. A few relevant ones do better than many.`);

  const sentences = splitSentences(text);
  for (const sentence of sentences) {
    const count = wordCount(sentence.text);
    if (count > LONG_SENTENCE) flag("plain", sentence.text.slice(0, 60) + (sentence.text.length > 60 ? "…" : ""), sentence.at, `A long sentence (${count} words). Split it: short sentences are easier on a phone.`);
  }
  // Instagram and TikTok show about the first 125 characters of a caption before "more": the hook has to be in them.
  const opening = sentences[0];
  if (opening && opening.at + opening.text.length > FIRST_LINE) flag("plain", opening.text.slice(0, 60) + (opening.text.length > 60 ? "…" : ""), opening.at, `The opening sentence runs past ${FIRST_LINE} characters, where Instagram and TikTok cut a caption off. Open with a short hook.`);

  const words = wordCount(text);
  const grade = readingGrade(text, words, Math.max(1, sentences.length));
  if (words >= 20 && grade > 8) flag("plain", "", 0, `Reads at about grade ${grade}. Aim for 8 or below: shorter sentences and shorter words.`);

  if (numbered && !DISCLAIMED.test(text)) flag("add", "", text.length, `It names a number, a limit or loan terms. Add the line: "${DISCLAIMER}"`, DISCLAIMER);
  if (words >= 8 && !ACTION.test(text)) flag("add", "", text.length, "End with one call to action, such as \"Get your terms at lendhous.com/start\".");

  flags.sort((a, b) => order(a.kind) - order(b.kind) || a.at - b.at);
  return { flags, characters: text.length, words, sentences: sentences.length, grade: words ? grade : 0, ready: !flags.some((item) => item.kind === "promise") };
}

const order = (kind: CopyFlagKind) => (kind === "promise" ? 0 : kind === "add" ? 1 : 2);

function wordCount(text: string) {
  return (text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []).length;
}

function splitSentences(text: string): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = [];
  for (const match of text.matchAll(/[^.!?\n]+[.!?]*/g)) {
    const sentence = match[0].trim();
    if (wordCount(sentence)) out.push({ text: sentence, at: (match.index ?? 0) + match[0].indexOf(sentence) });
  }
  return out;
}

// Syllables by vowel groups, less a silent final e: rough, but it only has to rank copy, not grade it exactly.
function syllables(word: string) {
  const lower = word.toLowerCase().replace(/[^a-z]/g, "");
  if (lower.length <= 3) return 1;
  const groups = lower.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

function readingGrade(text: string, words: number, sentences: number) {
  if (!words) return 0;
  const total = (text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []).reduce((sum, word) => sum + syllables(word), 0);
  return Math.max(0, Math.round(0.39 * (words / sentences) + 11.8 * (total / words) - 15.59));
}
