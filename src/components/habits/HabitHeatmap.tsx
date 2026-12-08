"use client";

import { cn } from "@/lib/cn";
import { addDays, dayOfWeek, endOfMonth, formatDate, type ISODate } from "@/lib/dates";

type Props = {
  /** First day of the month, "YYYY-MM-01". */
  month: ISODate;
  today: ISODate;
  weekStartsOn: 0 | 1;
  done: Set<ISODate>;
  onToggle: (date: ISODate) => void;
};

/** Days of a month, with empty slots before the 1st so weekdays line up in columns. */
function cells(month: ISODate, weekStartsOn: 0 | 1): Array<ISODate | null> {
  const lead = (dayOfWeek(month) - weekStartsOn + 7) % 7;
  const last = endOfMonth(month);
  const out: Array<ISODate | null> = Array.from({ length: lead }, () => null);
  for (let d = month; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}

function Day({
  date,
  today,
  done,
  onToggle,
  className,
  children,
}: {
  date: ISODate;
  today: ISODate;
  done: boolean;
  onToggle: (date: ISODate) => void;
  className: string;
  children?: React.ReactNode;
}) {
  const future = date > today;
  const label = formatDate(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return (
    <button
      type="button"
      disabled={future}
      aria-pressed={future ? undefined : done}
      aria-label={`${label}: ${future ? "upcoming" : done ? "done" : "not done"}`}
      title={label}
      onClick={() => onToggle(date)}
      className={cn(
        "flex items-center justify-center transition-colors duration-150 ease-out",
        future ? "habit-future cursor-default" : done ? "habit-done" : "habit-missed hover:brightness-95",
        date === today && "outline outline-1 outline-offset-1 outline-text-secondary",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** One month as a small grid of rounded squares, with its name beside it (year view). */
export function MonthHeatmap({ month, today, weekStartsOn, done, onToggle, onOpen }: Props & { onOpen: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${formatDate(month, { month: "long" })}`}
        className="w-8 shrink-0 rounded-sm text-left text-label text-text-secondary hover:text-text"
      >
        {formatDate(month, { month: "short" }).slice(0, 3)}
      </button>
      <div role="group" aria-label={formatDate(month, { month: "long", year: "numeric" })} className="grid grid-cols-7 gap-1">
        {cells(month, weekStartsOn).map((d, i) =>
          d ? (
            <Day key={d} date={d} today={today} done={done.has(d)} onToggle={onToggle} className="size-3.5 rounded-[4px]" />
          ) : (
            <span key={`pad-${i}`} className="size-3.5" aria-hidden />
          ),
        )}
      </div>
    </div>
  );
}

/** One month, larger, with weekday initials and day numbers (month view). */
export function MonthHeatmapLarge({ month, today, weekStartsOn, done, onToggle }: Props) {
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    // 4 Jan 1970 was a Sunday.
    formatDate(addDays("1970-01-04", (i + weekStartsOn) % 7), { weekday: "narrow" }),
  );
  return (
    <div className="grid w-fit grid-cols-7 gap-1.5 sm:gap-2">
      {weekdays.map((w, i) => (
        <span key={i} aria-hidden className="text-center text-label text-text-secondary">
          {w}
        </span>
      ))}
      {cells(month, weekStartsOn).map((d, i) =>
        d ? (
          <Day
            key={d}
            date={d}
            today={today}
            done={done.has(d)}
            onToggle={onToggle}
            className={cn(
              "size-10 rounded-lg text-secondary tabular-nums sm:size-11",
              !done.has(d) && "text-text-secondary",
              d > today && "text-text-disabled",
            )}
          >
            {Number(d.slice(8))}
          </Day>
        ) : (
          <span key={`pad-${i}`} className="size-10 sm:size-11" aria-hidden />
        ),
      )}
    </div>
  );
}
