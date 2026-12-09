import type { DashboardSettings } from '../types';

export function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fmt(iso: string) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function fmtShort(iso: string) {
  if (!iso) return '—';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function addDaysISO(iso: string, days: number) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function diffDays(aISO: string, bISO: string) {
  const a = new Date(aISO + 'T00:00:00').getTime();
  const b = new Date(bISO + 'T00:00:00').getTime();
  return Math.round((b - a) / 86400000);
}

export function todayISO() {
  return toISO(new Date());
}

export function clampNum(v: number, min: number, max: number) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function monthWindowStart(today: string, months: number) {
  const d = new Date(today + 'T00:00:00');
  const targetMonth = d.getMonth() - (months - 1);
  const target = new Date(d.getFullYear(), targetMonth, 1);
  return toISO(target);
}

export function banRangeLabel(s: DashboardSettings) {
  if (s.banMonths <= 1) return 'Đã bán trong tháng hiện tại';
  return `Đã bán trong ${s.banMonths} tháng gần nhất`;
}

export function monthStartISO(iso: string) { return `${iso.slice(0, 7)}-01`; }
export function monthEndISO(iso: string) {
  const [y, m] = iso.split('-').map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}
