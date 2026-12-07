import type { Loan } from '../types/sopra';

export const SOPRA_FINANCE_PARAMS = {
  ratePer10000For30Days: 1300, // 1 300 FCFA par tranche de 10 000 FCFA pour 30 jours (13 %)
  gracePeriodDays: 3, // 3 jours calendaires de grâce
  weeklyPenaltyFcfa: 500, // 500 FCFA par période complète de 7 jours
  penaltyPeriodDays: 7,
  minLoanAmount: 5000,
  maxLoanCeilingV1: 75000,
  availableDurations: [7, 15, 21, 30, 45, 60] as const,
};

export interface TrustTier {
  level: number;
  label: string;
  minRepaid: number;
  maxRepaid: number | null;
  ceilingFcfa: number;
}

export const TRUST_TIERS: TrustTier[] = [
  { level: 1, label: 'Palier Initial', minRepaid: 0, maxRepaid: 0, ceilingFcfa: 20000 },
  { level: 2, label: 'Palier Régulier', minRepaid: 1, maxRepaid: 2, ceilingFcfa: 30000 },
  { level: 3, label: 'Palier Confirmé', minRepaid: 3, maxRepaid: 4, ceilingFcfa: 40000 },
  { level: 4, label: 'Palier Avancé', minRepaid: 5, maxRepaid: 5, ceilingFcfa: 50000 },
  { level: 5, label: 'Palier Privilège', minRepaid: 6, maxRepaid: null, ceilingFcfa: 75000 },
];

/**
 * Arrondi à l'entier FCFA le plus proche avec arrondi supérieur à 0,5.
 */
export function roundFcfa(value: number): number {
  if (value <= 0) return 0;
  return Math.floor(value + 0.5);
}

/**
 * Formate un montant entier en FCFA avec séparateur de milliers.
 */
export function formatFcfa(amount: number): string {
  const rounded = roundFcfa(amount);
  return `${rounded.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;
}

/**
 * Calcule l'intérêt selon la formule officielle :
 * I = (C / 10 000) × 1 300 × (D / 30)
 */
export function calculateInterest(
  capital: number,
  durationDays: number,
  ratePer10k30d = SOPRA_FINANCE_PARAMS.ratePer10000For30Days
): number {
  if (capital <= 0 || durationDays <= 0) return 0;
  const raw = (capital / 10000) * ratePer10k30d * (durationDays / 30);
  return roundFcfa(raw);
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const start = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const end = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

export function addCalendarDays(fromIso: string, days: number): string {
  const date = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Retourne la date du jour au format YYYY-MM-DD selon le fuseau horaire de Yaoundé (Africa/Douala).
 */
export function getTodayIsoYaounde(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Douala',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Calcule le palier de confiance et le plafond maximal selon le nombre de prêts entièrement remboursés.
 */
export function getTrustTierForCount(repaidLoansCount: number): TrustTier {
  for (const tier of TRUST_TIERS) {
    if (tier.maxRepaid === null && repaidLoansCount >= tier.minRepaid) {
      return tier;
    }
    if (
      tier.maxRepaid !== null &&
      repaidLoansCount >= tier.minRepaid &&
      repaidLoansCount <= tier.maxRepaid
    ) {
      return tier;
    }
  }
  return TRUST_TIERS[0];
}

/**
 * Calcul des pénalités de retard :
 * - 3 jours calendaires de grâce après l'échéance.
 * - 500 FCFA par période complète de 7 jours au-delà de la période de grâce.
 */
export function calculatePenaltyBreakdown(dueDateIso: string, referenceDateIso: string) {
  const daysPastDue = Math.max(0, diffCalendarDays(dueDateIso, referenceDateIso));
  const daysAfterGrace = Math.max(0, daysPastDue - SOPRA_FINANCE_PARAMS.gracePeriodDays);
  const completedWeeks = Math.floor(daysAfterGrace / SOPRA_FINANCE_PARAMS.penaltyPeriodDays);
  const penaltyGenerated = completedWeeks * SOPRA_FINANCE_PARAMS.weeklyPenaltyFcfa;
  const daysUntilNextPenalty =
    daysPastDue === 0
      ? null
      : daysPastDue < SOPRA_FINANCE_PARAMS.gracePeriodDays
        ? SOPRA_FINANCE_PARAMS.gracePeriodDays - daysPastDue + SOPRA_FINANCE_PARAMS.penaltyPeriodDays
        : SOPRA_FINANCE_PARAMS.penaltyPeriodDays -
          (daysAfterGrace % SOPRA_FINANCE_PARAMS.penaltyPeriodDays);

  return {
    daysPastDue,
    inGracePeriod: daysPastDue > 0 && daysPastDue <= SOPRA_FINANCE_PARAMS.gracePeriodDays,
    daysAfterGrace,
    completedWeeks,
    penaltyGenerated,
    daysUntilNextPenalty,
  };
}

export interface LiveLoanFinancials {
  principalRemaining: number;
  accruedInterestClosedPeriods: number;
  accruedInterestCurrentPeriod: number;
  currentPeriodDaysUsed: number;
  totalInterestAccruedToDate: number;
  interestRemaining: number;
  projectedInterestAtMaturity: number;
  penaltyGenerated: number;
  penaltyRemaining: number;
  totalDueToday: number;
  totalAlreadyPaid: number;
  daysRemaining: number;
  daysPastDue: number;
  inGracePeriod: boolean;
  completedLateWeeks: number;
  isOverdue: boolean;
  progressPercent: number;
}

/**
 * Calcule la situation financière exacte d'un prêt à une date de référence (Option A : prorata strict par période).
 */
export function computeLoanFinancials(loan: Loan, referenceDateIso: string): LiveLoanFinancials {
  if (loan.status === 'REMBOURSE') {
    const totalAccrued = loan.interestPeriods.reduce((acc, p) => acc + p.interestAccrued, 0);
    return {
      principalRemaining: 0,
      accruedInterestClosedPeriods: totalAccrued,
      accruedInterestCurrentPeriod: 0,
      currentPeriodDaysUsed: 0,
      totalInterestAccruedToDate: totalAccrued,
      interestRemaining: 0,
      projectedInterestAtMaturity: totalAccrued,
      penaltyGenerated: loan.penaltyPaid,
      penaltyRemaining: 0,
      totalDueToday: 0,
      totalAlreadyPaid: loan.principalInitial + loan.interestPaid + loan.penaltyPaid,
      daysRemaining: 0,
      daysPastDue: 0,
      inGracePeriod: false,
      completedLateWeeks: 0,
      isOverdue: false,
      progressPercent: 100,
    };
  }

  const closedInterest = loan.interestPeriods
    .filter((p) => p.endDate !== null)
    .reduce((sum, p) => sum + p.interestAccrued, 0);

  const openPeriod = loan.interestPeriods.find((p) => p.endDate === null);
  const currentPeriodDaysUsed = openPeriod
    ? Math.max(0, diffCalendarDays(openPeriod.startDate, referenceDateIso))
    : 0;

  const openPeriodInterest = openPeriod
    ? calculateInterest(openPeriod.capitalUsed, currentPeriodDaysUsed, loan.interestRatePer10k30d)
    : 0;

  const totalInterestAccruedToDate = closedInterest + openPeriodInterest;
  const interestRemaining = Math.max(0, totalInterestAccruedToDate - loan.interestPaid);

  const remainingDaysToDue = Math.max(0, diffCalendarDays(referenceDateIso, loan.dueDate));
  const projectedOpenPeriodFull = openPeriod
    ? calculateInterest(
        openPeriod.capitalUsed,
        Math.max(0, diffCalendarDays(openPeriod.startDate, loan.dueDate)),
        loan.interestRatePer10k30d
      )
    : 0;
  const projectedInterestAtMaturity = closedInterest + projectedOpenPeriodFull;

  const penalty = calculatePenaltyBreakdown(loan.dueDate, referenceDateIso);
  const penaltyRemaining = Math.max(0, penalty.penaltyGenerated - loan.penaltyPaid);

  const totalDueToday = loan.principalRemaining + interestRemaining + penaltyRemaining;

  const principalRepaid = loan.principalInitial - loan.principalRemaining;
  const totalAlreadyPaid = principalRepaid + loan.interestPaid + loan.penaltyPaid;
  const denominator = loan.principalInitial + totalInterestAccruedToDate + penalty.penaltyGenerated;
  const progressPercent =
    denominator > 0 ? Math.min(100, Math.round((totalAlreadyPaid / denominator) * 100)) : 0;

  const rawDaysDiff = diffCalendarDays(referenceDateIso, loan.dueDate);

  return {
    principalRemaining: loan.principalRemaining,
    accruedInterestClosedPeriods: closedInterest,
    accruedInterestCurrentPeriod: openPeriodInterest,
    currentPeriodDaysUsed,
    totalInterestAccruedToDate,
    interestRemaining,
    projectedInterestAtMaturity,
    penaltyGenerated: penalty.penaltyGenerated,
    penaltyRemaining,
    totalDueToday,
    totalAlreadyPaid,
    daysRemaining: Math.max(0, rawDaysDiff),
    daysPastDue: penalty.daysPastDue,
    inGracePeriod: penalty.inGracePeriod,
    completedLateWeeks: penalty.completedWeeks,
    isOverdue: penalty.daysPastDue > 0,
    progressPercent,
  };
}

/**
 * Règle officielle d'imputation d'un paiement :
 * - Prêt non en retard : Principal en premier, puis Intérêts.
 * - Prêt en retard : Pénalités de retard, puis Principal, puis Intérêts échus.
 */
export function simulatePaymentAllocation(params: {
  amount: number;
  isOverdue: boolean;
  penaltyDue: number;
  principalDue: number;
  interestDue: number;
}): {
  penalty: number;
  principal: number;
  interest: number;
  unappliedSurplus: number;
} {
  let remaining = Math.max(0, roundFcfa(params.amount));
  let penalty = 0;
  let principal = 0;
  let interest = 0;

  if (params.isOverdue) {
    penalty = Math.min(remaining, Math.max(0, params.penaltyDue));
    remaining -= penalty;
    principal = Math.min(remaining, Math.max(0, params.principalDue));
    remaining -= principal;
    interest = Math.min(remaining, Math.max(0, params.interestDue));
    remaining -= interest;
  } else {
    principal = Math.min(remaining, Math.max(0, params.principalDue));
    remaining -= principal;
    interest = Math.min(remaining, Math.max(0, params.interestDue));
    remaining -= interest;
  }

  return {
    penalty,
    principal,
    interest,
    unappliedSurplus: remaining,
  };
}
