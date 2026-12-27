export const PLAN_PERIODS = {
  trial_1d: { label: 'Teste (1 dia)', months: null, days: 1 },
  monthly: { label: 'Mensal', months: 1 },
  quarterly: { label: 'Trimestral', months: 3 },
  annual: { label: 'Anual', months: 12 },
  lifetime: { label: 'Vitalício', months: null },
};

/**
 * Normalizes period strings coming from webhooks or admin UI.
 * Missing/unknown empty values default to 'lifetime' per spec.
 */
export function normalizePeriod(raw) {
  if (!raw || typeof raw !== 'string') return 'lifetime';
  const v = raw.trim().toLowerCase();
  if (!v) return 'lifetime';

  if (['trial_1d', 'trial', 'teste', 'teste_1d', 'teste (1 dia)', '1d', '1_day', 'daily'].includes(v)) {
    return 'trial_1d';
  }
  if (['monthly', 'mensal', 'month', 'mes', 'mês'].includes(v)) return 'monthly';
  if (['quarterly', 'trimestral', 'quarter', 'trimester'].includes(v)) return 'quarterly';
  if (['annual', 'yearly', 'anual', 'year', 'ano'].includes(v)) return 'annual';
  if (['lifetime', 'vitalicio', 'vitalício', 'eternal', 'forever', 'one_time', 'single'].includes(v)) {
    return 'lifetime';
  }
  return 'lifetime';
}

export function getPlanLabel(period) {
  const normalized = normalizePeriod(period);
  return PLAN_PERIODS[normalized]?.label || 'Vitalício';
}

/**
 * Parses timestamps like "2026-12-21 09:50:00" or ISO strings into a Date object.
 */
export function parseFlexibleDate(input) {
  if (!input) return new Date();
  if (input instanceof Date && !Number.isNaN(input.getTime())) return input;
  const str = String(input).trim();
  if (!str) return new Date();

  // Convert "YYYY-MM-DD HH:mm:ss" into ISO format treated as UTC if no timezone is specified
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)
    ? str.replace(' ', 'T') + 'Z'
    : /^\d{4}-\d{2}-\d{2}$/.test(str)
      ? `${str}T12:00:00Z`
      : str;

  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/**
 * Adds calendar months while keeping the exact same day of the month.
 * If the target month has fewer days (e.g., Jan 31 + 1 month), clamps to the last day of that month.
 */
export function addMonthsSameDay(baseDate, monthsToAdd) {
  const date = parseFlexibleDate(baseDate);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();

  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;

  // Last day of target month
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay, hours, minutes, seconds));
}

export function calculateExpirationIso(period, startDateInput = null, durationDaysOverride = null) {
  const normalized = normalizePeriod(period);
  const meta = PLAN_PERIODS[normalized];
  if (!meta) return null;

  const base = parseFlexibleDate(startDateInput);
  if (meta.days) {
    const days = Number.isFinite(Number(durationDaysOverride)) && Number(durationDaysOverride) > 0
      ? Number(durationDaysOverride)
      : meta.days;
    return new Date(base.getTime() + days * 86400 * 1000).toISOString();
  }
  if (meta.months === null) return null;

  return addMonthsSameDay(base, meta.months).toISOString();
}

export function isSubscriptionActive(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.subscription_status === 'canceled' || user.subscription_status === 'expired') {
    return false;
  }
  if (user.plan_period === 'lifetime' || !user.expires_at) {
    return true;
  }
  const exp = new Date(user.expires_at).getTime();
  if (Number.isNaN(exp)) return true;
  return exp >= Date.now();
}

export function cleanEmail(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  // Handle accidental markdown mailto links like "[joao@exemplo.com](mailto:joao@exemplo.com)"
  const mdMatch = trimmed.match(/\[([^\]]+@[^\]]+)\]\(mailto:[^)]+\)/i);
  if (mdMatch) {
    trimmed = mdMatch[1].trim();
  }
  return trimmed.toLowerCase();
}
