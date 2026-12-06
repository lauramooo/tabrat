// "YYYY-MM-DD" has no time component, so JS's Date parser treats it as UTC midnight — reading it
// back with local getters (getMonth/getFullYear/getDate) then shifts it a day earlier in any
// timezone behind UTC, which silently drops date-only values into the wrong month. Parse those
// as local-midnight instead; anything with a time/offset (e.g. a real ISO timestamp) is left to
// the normal parser since it already carries real UTC information worth converting.
//
// The app's own display format ("Oct 20, 2026", or "Oct. 20, 2026") is parsed by hand too: the
// phone's JS engine (Hermes) returns Invalid Date for it, even though every desktop browser reads
// it — so a date picked on the phone silently came out blank while the same flow worked on web.
const MONTH_INDEX: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};
export function parseLocalDate(d: Date | string): Date {
  if (typeof d !== 'string') return d;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const named = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(d.trim());
  if (named && MONTH_INDEX[named[1].toLowerCase()] !== undefined) {
    return new Date(Number(named[3]), MONTH_INDEX[named[1].toLowerCase()], Number(named[2]));
  }
  return new Date(d);
}

export function fmtDate(d: Date | string): string {
  const date = parseLocalDate(d);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtMonthYear(d: Date | string): string {
  const date = parseLocalDate(d);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// For tight date pills (side-by-side start/end date fields) where a full 4-digit year is often
// what pushes a date onto a second line — e.g. "Sep 21, 26" instead of "Sep 21, 2026". Not a
// replacement for fmtDate everywhere; only where horizontal space is genuinely constrained.
export function fmtDateShort(d: Date | string): string {
  const date = parseLocalDate(d);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

/** "Nov 3" — for lists already scoped to one trip/month, where the year is noise. */
export function fmtMonthDay(d: Date | string): string {
  const date = parseLocalDate(d);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtMonthAbbr(d: Date): string {
  return `${d.toLocaleDateString('en-US', { month: 'short' })}.`;
}

// The single combined "when" field for a trip — one date reads "Sep. 17, 2026"; a range collapses
// the shared month/year rather than repeating them: "Sep. 17-28, 2026" (same month), "Sep. 28 -
// Oct. 5, 2026" (crosses a month), or "Dec. 28, 2026 - Jan. 3, 2027" (crosses a year).
export function fmtDateRange(start: Date | string, end?: Date | string | null): string {
  const s = parseLocalDate(start);
  if (isNaN(s.getTime())) return '';
  if (!end) return `${fmtMonthAbbr(s)} ${s.getDate()}, ${s.getFullYear()}`;
  const e = parseLocalDate(end);
  if (isNaN(e.getTime())) return `${fmtMonthAbbr(s)} ${s.getDate()}, ${s.getFullYear()}`;
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${fmtMonthAbbr(s)} ${s.getDate()}-${e.getDate()}, ${s.getFullYear()}`;
  }
  if (s.getFullYear() === e.getFullYear()) {
    return `${fmtMonthAbbr(s)} ${s.getDate()} - ${fmtMonthAbbr(e)} ${e.getDate()}, ${s.getFullYear()}`;
  }
  return `${fmtMonthAbbr(s)} ${s.getDate()}, ${s.getFullYear()} - ${fmtMonthAbbr(e)} ${e.getDate()}, ${e.getFullYear()}`;
}

/** "Nov 3, 2026" → "2026-11-03"; '' when it isn't in that shape. */
export function displayDateToISO(d: string): string {
  const m = d.match(/^(\w+)\s+(\d+),\s*(\d+)$/);
  if (!m) return '';
  const months: Record<string, string> = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
    Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
  };
  return `${m[3]}-${months[m[1]] ?? '01'}-${m[2].padStart(2, '0')}`;
}

/**
 * How long ago a moment (ms) was, in the shortest useful form: "just now", "4m ago", "2h ago",
 * "3d ago". Used to say how fresh a figure read off the server is, so a stale balance reads as
 * stale rather than as wrong.
 */
export function timeAgo(ms: number): string {
  const secs = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (secs < 45) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** The day an expense counts toward (YYYY-MM-DD): its receipt date, else the day it was saved. */
export function expenseISODate(r: { date: string; receiptDate?: string }): string {
  if (r.receiptDate) {
    const iso = displayDateToISO(r.receiptDate);
    if (iso) return iso;
  }
  const d = new Date(r.date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
