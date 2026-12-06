import { create } from 'zustand';

type Month = { year: number; month: number };
const useMonths = create<{ months: Record<string, Month | undefined> }>(() => ({ months: {} }));

const set = (homeId: string, value?: Month) => useMonths.setState((s) => ({ months: { ...s.months, [homeId]: value } }));

/** Back to the current month — called when the user leaves the home. */
export const resetHomeMonth = (homeId: string) => set(homeId);

/** The month a home is being viewed on, shared by its Dashboard and Expenses tabs. `viewMonth` is 0-based. */
export function useHomeMonth(homeId: string) {
  const stored = useMonths((s) => s.months[homeId]);
  const now = new Date();
  const viewYear = stored?.year ?? now.getFullYear();
  const viewMonth = stored?.month ?? now.getMonth();
  const step = (by: number) => {
    const d = new Date(viewYear, viewMonth + by, 1);
    set(homeId, { year: d.getFullYear(), month: d.getMonth() });
  };
  return {
    viewYear, viewMonth,
    prevMonth: () => step(-1),
    nextMonth: () => step(1),
    isCurrentMonth: viewYear === now.getFullYear() && viewMonth === now.getMonth(),
  };
}
