"use client";
import { borrowerTimeline, timelineIndex } from "@/lib/mockData";
export default function Tracker({ status }: { status: Parameters<typeof timelineIndex>[0] }) {
  // An application that ended before funding has no next step to show.
  if (status === "declined" || status === "withdrawn") return <p className="text-sm text-muted-foreground" data-testid="tracker">This application is {status}.</p>;
  const idx = timelineIndex(status);
  return (
    <div className="@container" data-testid="tracker">
      <ol className="flex items-start gap-1">
        {borrowerTimeline.map((t, i) => (
          <li key={t} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
            <div className={`h-2 w-full rounded-full ${i < idx ? "bg-primary" : i === idx ? "bg-link" : "bg-accent"}`} />
            <span className={`hidden text-xs leading-tight @min-[40rem]:block ${i === idx ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{t}</span>
          </li>
        ))}
      </ol>
      {/* Six labels fit side by side only on a wide card (not a phone, nor two cards in a row), so a narrow one names the current step instead. */}
      <p className="mt-1.5 text-xs text-muted-foreground @min-[40rem]:hidden">Step {idx + 1} of {borrowerTimeline.length}: <span className="font-semibold text-foreground">{borrowerTimeline[idx]}</span></p>
    </div>
  );
}
