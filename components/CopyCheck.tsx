"use client";
import { useMemo, useState } from "react";
import { checkCopy, type CopyFlag, type CopyFlagKind } from "@/lib/copy-check";

const GROUPS: { kind: CopyFlagKind; title: string; tone: string }[] = [
  { kind: "promise", title: "Fix before posting", tone: "text-bad" },
  { kind: "add", title: "Add", tone: "text-warn" },
  { kind: "plain", title: "Make it plainer", tone: "text-muted-foreground" },
];

/** A post, caption, ad or script, checked as it's typed (lib/copy-check.ts). Nothing typed here is saved or sent. */
export function CopyCheck() {
  const [text, setText] = useState("");
  const report = useMemo(() => checkCopy(text), [text]);
  const has = text.trim().length > 0;
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="label">The post, caption, ad or video script</span>
        <textarea className="desk-input min-h-48 py-2" value={text} onChange={(event) => setText(event.target.value)} data-testid="copy-text" placeholder="Paste or type it here, hashtags and all." spellCheck />
      </label>
      {has && (
        <div className="space-y-4" data-testid="copy-report">
          <p className={`text-sm font-medium ${report.ready ? "text-good" : "text-bad"}`} data-testid="copy-verdict">
            {report.ready ? "No rate or price promises found." : `${report.flags.filter((flag) => flag.kind === "promise").length === 1 ? "One thing reads" : `${report.flags.filter((flag) => flag.kind === "promise").length} things read`} as a promise. Fix before posting.`}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">{report.words} words · {report.characters} characters · reads at about grade {report.grade}</p>
          {GROUPS.map((group) => {
            const flags = report.flags.filter((flag) => flag.kind === group.kind);
            return flags.length ? (
              <section key={group.kind} data-testid={`copy-${group.kind}`}>
                <h2 className={`eyebrow ${group.tone}`}>{group.title} ({flags.length})</h2>
                <ul className="mt-2 divide-y divide-border text-sm">{flags.map((flag, index) => <Flag key={`${flag.at}-${index}`} flag={flag} />)}</ul>
              </section>
            ) : null;
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">It reads the words only: it can miss a promise and can flag one that isn&apos;t. Anything about a rate, a price, approval or timing still goes to whoever signs off LendHous&apos;s advertising.</p>
    </div>
  );
}

function Flag({ flag }: { flag: CopyFlag }) {
  return (
    <li className="py-2">
      {flag.phrase && <q className="font-medium">{flag.phrase}</q>}
      <span className={`block text-muted-foreground ${flag.phrase ? "mt-0.5 text-xs" : ""}`}>{flag.why}</span>
      {flag.instead && flag.kind !== "add" && <span className="mt-0.5 block text-xs">Try: {flag.instead}</span>}
    </li>
  );
}
