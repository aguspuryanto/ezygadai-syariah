export type Rate = {
  max_percent: number; max_tenor_days: number; ujrah_method: "flat" | "appraisal" | null; ujrah_rate: number | null; ujrah_period_days: number | null;
};
export type Simulation = { loan: number; ujrah: { perPeriod: number; periods: number; periodDays: number; total: number } | null };

/** Batas agar perkalian di bawah tetap bilangan bulat yang tepat. */
export const MAX_VALUE = 5_000_000_000;

/** Rumusnya harus sama dengan check_financing (0003) dan prepare_contract (0004). */
export function simulate(value: number, tenor: number, rate: Rate): Simulation {
  const loan = Math.floor((value * Math.round(rate.max_percent * 100)) / 10_000);
  const { ujrah_method: method, ujrah_rate: fee, ujrah_period_days: periodDays } = rate;
  if (!method || fee === null || !periodDays) return { loan, ujrah: null };
  const perPeriod = method === "flat" ? fee : Math.round((value * Math.round(fee * 10_000)) / 1_000_000);
  const periods = Math.ceil(tenor / periodDays);
  return { loan, ujrah: { perPeriod, periods, periodDays, total: perPeriod * periods } };
}
