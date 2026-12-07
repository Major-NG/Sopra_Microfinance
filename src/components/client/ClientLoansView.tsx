import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileUp,
  Info,
  Loader2,
  RefreshCw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type {
  ClientProfile,
  Loan,
  PaymentOperator,
  RepaymentDeclaration,
} from '../../types/sopra';
import { apiUploadClientFile, type UploadedFileMeta } from '../../lib/apiClient';
import {
  addCalendarDays,
  calculateInterest,
  computeLoanFinancials,
  formatFcfa,
  formatShortDate,
  simulatePaymentAllocation,
} from '../../lib/financeEngine';
import { FilePreviewModal, type PreviewFileTarget } from '../FilePreviewModal';
import { LoanStatusDisplay, RepaymentStatusDisplay } from '../StatusText';

interface ClientLoansViewProps {
  profile: ClientProfile;
  authToken: string | null;
  referenceDate: string;
  allowSimulation?: boolean;
  onDeclareRepayment: (
    loanId: string,
    declaration: Omit<RepaymentDeclaration, 'id' | 'declaredAt' | 'status'>
  ) => Promise<string | null> | string | null;
  onSimulateAdminConfirmPayment: (loanId: string, declarationId: string) => void;
  onSubmitPartialProposal: (loanId: string, amount: number, reason: string) => void;
  onSubmitRenewalRequest: (loanId: string) => void;
  onGoToNewRequest: () => void;
}

export function ClientLoansView({
  profile,
  authToken,
  referenceDate,
  allowSimulation = true,
  onDeclareRepayment,
  onSimulateAdminConfirmPayment,
  onSubmitPartialProposal,
  onSubmitRenewalRequest,
  onGoToNewRequest,
}: ClientLoansViewProps) {
  const activeOrFirstLoan =
    profile.loans.find((l) => l.status !== 'REMBOURSE') ?? profile.loans[0] ?? null;

  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(
    activeOrFirstLoan ? activeOrFirstLoan.id : null
  );
  const [actionTab, setActionTab] = useState<'declare' | 'partial' | 'renewal'>('declare');

  // Repayment declaration form
  const [operator, setOperator] = useState<PaymentOperator>('ORANGE_MONEY');
  const [amountInput, setAmountInput] = useState('20000');
  const [senderPhone, setSenderPhone] = useState(profile.phone);
  const [txRef, setTxRef] = useState('');
  const [transferDateTime, setTransferDateTime] = useState(`${referenceDate} 14:30`);
  const [proofUpload, setProofUpload] = useState<UploadedFileMeta | null>(null);
  const [proofUploading, setProofUploading] = useState(false);
  const [declareSubmitting, setDeclareSubmitting] = useState(false);
  const [comment, setComment] = useState('');
  const [declareError, setDeclareError] = useState<string | null>(null);
  const [declareSuccess, setDeclareSuccess] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(null);

  // Partial proposal form
  const [partialAmount, setPartialAmount] = useState('20000');
  const [partialReason, setPartialReason] = useState('');
  const [partialMsg, setPartialMsg] = useState<string | null>(null);

  // Renewal message
  const [renewalMsg, setRenewalMsg] = useState<string | null>(null);

  const selectedLoan: Loan | null =
    profile.loans.find((l) => l.id === selectedLoanId) ?? activeOrFirstLoan;

  if (profile.loans.length === 0) {
    return (
      <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-8 text-center dark:border-[#224129] dark:bg-[#0F2114]">
        <h2 className="font-display text-lg font-bold text-[#152819] dark:text-[#ECF5EE]">
          Aucun prêt enregistré
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#4B604F] dark:text-[#A8C2AE]">
          Vous n’avez pas encore de prêt actif ou clôturé. Dès qu’une demande est acceptée et que
          le décaissement est confirmé par l’administration, votre prêt apparaît ici.
        </p>
        <button
          type="button"
          onClick={onGoToNewRequest}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#173F1E] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
        >
          <span>Faire une demande de prêt</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  if (!selectedLoan) return null;

  const financials = computeLoanFinancials(selectedLoan, referenceDate);
  const isClosed = selectedLoan.status === 'REMBOURSE';

  const parsedDeclareAmt = Number(amountInput) || 0;
  const declarePreview = simulatePaymentAllocation({
    amount: parsedDeclareAmt,
    isOverdue: financials.isOverdue,
    penaltyDue: financials.penaltyRemaining,
    principalDue: financials.principalRemaining,
    interestDue: financials.interestRemaining,
  });

  const parsedPartialAmt = Number(partialAmount) || 0;
  const partialPreview = simulatePaymentAllocation({
    amount: parsedPartialAmt,
    isOverdue: financials.isOverdue,
    penaltyDue: financials.penaltyRemaining,
    principalDue: financials.principalRemaining,
    interestDue: financials.interestRemaining,
  });

  const canRenew =
    !isClosed &&
    selectedLoan.renewalsCount < selectedLoan.maxRenewals &&
    selectedLoan.principalRemaining > 0 &&
    !financials.isOverdue;

  const nextRenewalInterest = calculateInterest(
    selectedLoan.principalRemaining,
    selectedLoan.durationDays,
    selectedLoan.interestRatePer10k30d
  );

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!authToken) {
      setDeclareError('Session expirée. Reconnectez-vous pour joindre un justificatif.');
      return;
    }

    setDeclareError(null);
    setProofUploading(true);
    try {
      const uploaded = await apiUploadClientFile(authToken, file, 'PAYMENT_PROOF');
      setProofUpload(uploaded);
    } catch (err) {
      setDeclareError(
        err instanceof Error ? err.message : 'Erreur lors du téléversement du justificatif.'
      );
    } finally {
      setProofUploading(false);
    }
  };

  const handleDeclareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeclareError(null);
    setDeclareSuccess(null);

    if (proofUploading) {
      setDeclareError('Patientez jusqu’à la fin du téléversement du justificatif.');
      return;
    }
    if (parsedDeclareAmt <= 0) {
      setDeclareError('Le montant envoyé doit être supérieur à 0 FCFA.');
      return;
    }
    if (!senderPhone.trim() || !txRef.trim()) {
      setDeclareError('Veuillez renseigner le numéro émetteur et la référence de transaction.');
      return;
    }

    setDeclareSubmitting(true);
    try {
      const err = await onDeclareRepayment(selectedLoan.id, {
        loanId: selectedLoan.id,
        amount: Math.round(parsedDeclareAmt),
        operator,
        senderPhone: senderPhone.trim(),
        transactionRef: txRef.trim().toUpperCase(),
        transferDateTime: transferDateTime.trim() || `${referenceDate} 12:00`,
        proofFileName: proofUpload?.originalName,
        proofFileId: proofUpload?.fileId,
        comment: comment.trim() || undefined,
      });

      if (err) {
        setDeclareError(err);
        return;
      }

      setDeclareSuccess(
        'Déclaration enregistrée avec le statut « En attente de vérification ». Votre solde sera mis à jour dès confirmation par l’administrateur.'
      );
      setTxRef('');
      setComment('');
      setProofUpload(null);
    } finally {
      setDeclareSubmitting(false);
    }
  };

  const handlePartialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPartialMsg(null);
    if (parsedPartialAmt <= 0 || parsedPartialAmt >= financials.totalDueToday) {
      setPartialMsg(
        'Le montant partiel doit être supérieur à 0 FCFA et inférieur au total restant dû.'
      );
      return;
    }
    onSubmitPartialProposal(
      selectedLoan.id,
      Math.round(parsedPartialAmt),
      partialReason.trim() || 'Remboursement partiel anticipé'
    );
    setPartialMsg(
      'Proposition de remboursement partiel transmise à l’administration pour accord.'
    );
    setPartialReason('');
  };

  const handleRenewalSubmit = () => {
    setRenewalMsg(null);
    onSubmitRenewalRequest(selectedLoan.id);
    setRenewalMsg(
      'Demande de renouvellement soumise. Elle reste soumise à l’approbation de l’administrateur et au règlement des intérêts exigibles.'
    );
  };

  const inputClass =
    'mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2 text-sm text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:placeholder:text-[#A8C2AE]/50 dark:focus:border-[#8CE9A8]';

  return (
    <motion.div
      key="tab-loans"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="space-y-6"
    >
      {/* Loan selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            Mes prêts & suivi détaillé
          </h1>
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Décompte en temps réel selon le prorata strict par période (Option A)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.loans.map((loan) => (
            <button
              key={loan.id}
              type="button"
              onClick={() => setSelectedLoanId(loan.id)}
              className={`min-h-[38px] rounded-full border px-4 py-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                selectedLoan.id === loan.id
                  ? 'border-[#173F1E] bg-[#173F1E] text-white dark:border-[#B5F4C8] dark:bg-[#B5F4C8] dark:text-[#071109]'
                  : 'border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] hover:bg-[#E2ECE4] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:bg-[#132919]'
              }`}
            >
              {loan.id} · {formatFcfa(loan.principalInitial)}
            </button>
          ))}
        </div>
      </div>

      {/* Main Loan Summary Card */}
      <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-5 sm:p-6 dark:border-[#224129] dark:bg-[#0F2114]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                {selectedLoan.id}
              </span>
              <LoanStatusDisplay status={selectedLoan.status} />
            </div>
            <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              Décaissé le {formatShortDate(selectedLoan.disbursedAt)}{' '}
              <span aria-hidden="true">·</span> Durée accordée : {selectedLoan.durationDays} jours{' '}
              <span aria-hidden="true">·</span> Échéance :{' '}
              <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                {formatShortDate(selectedLoan.dueDate)}
              </span>{' '}
              <span aria-hidden="true">·</span> Renouvellements : {selectedLoan.renewalsCount}/
              {selectedLoan.maxRenewals}
            </p>
          </div>

          <div className="text-right">
            <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              Total restant dû au {formatShortDate(referenceDate)}
            </p>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#173F1E] dark:text-[#FFD11A]">
              {formatFcfa(financials.totalDueToday)}
            </p>
          </div>
        </div>

        {/* Strict Separation: Principal / Interests / Penalties */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
            <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
              Principal restant dû
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
              {formatFcfa(financials.principalRemaining)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
              Initial : {formatFcfa(selectedLoan.principalInitial)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
            <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
              Intérêts courus à ce jour
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#173F1E] dark:text-[#8CE9A8]">
              {formatFcfa(financials.interestRemaining)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
              Prévus à l’échéance : {formatFcfa(financials.projectedInterestAtMaturity)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
            <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
              Pénalités de retard
            </p>
            <p
              className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                financials.penaltyRemaining > 0
                  ? 'text-[#B91C1C] dark:text-[#F87171]'
                  : 'text-[#152819] dark:text-[#ECF5EE]'
              }`}
            >
              {formatFcfa(financials.penaltyRemaining)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
              {financials.isOverdue
                ? financials.inGracePeriod
                  ? `Délai de grâce (${financials.daysPastDue}/3 j)`
                  : `${financials.daysPastDue} j de retard (${financials.completedLateWeeks} sem. complète)`
                : 'Aucune pénalité'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
            <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
              {isClosed
                ? 'Clôture du prêt'
                : financials.isOverdue
                  ? 'Situation d’échéance'
                  : 'Jours restants'}
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
              {isClosed
                ? formatShortDate(selectedLoan.closedAt || '')
                : financials.isOverdue
                  ? `+${financials.daysPastDue} jours`
                  : `${financials.daysRemaining} jours`}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
              Déjà confirmé : {formatFcfa(financials.totalAlreadyPaid)}
            </p>
          </div>
        </div>

        {/* Repayment Progress Bar */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
              Progression des remboursements confirmés
            </span>
            <span className="font-mono font-semibold tabular-nums text-[#173F1E] dark:text-[#8CE9A8]">
              {financials.progressPercent}%
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#D0DED3] dark:bg-[#193320]">
            <div
              className="h-full rounded-full bg-[#179A22] transition-all duration-300 dark:bg-[#6EE779]"
              style={{ width: `${financials.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Option A Interest Periods Ledger */}
      <div className="overflow-hidden rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]">
        <div className="border-b border-[#C6D6CA] bg-[#E2ECE4] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 dark:border-[#224129] dark:bg-[#0A180D]">
          <div>
            <h2 className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
              Détail du calcul des intérêts par période (Option A — Prorata strict)
            </h2>
            <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              Chaque remboursement partiel confirmé clôt la période en cours et réduit la base de
              calcul.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#C6D6CA] text-xs font-semibold text-[#4B604F] dark:border-[#224129] dark:text-[#A8C2AE]">
                <th className="px-5 py-3">Période</th>
                <th className="px-5 py-3">Dates</th>
                <th className="px-5 py-3 text-right">Capital utilisé</th>
                <th className="px-5 py-3 text-right">Jours réels</th>
                <th className="px-5 py-3 text-right">Intérêts acquis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C6D6CA] tabular-nums dark:divide-[#224129]">
              {selectedLoan.interestPeriods.map((period) => {
                const isOpen = period.endDate === null && !isClosed;
                const liveDays = isOpen ? financials.currentPeriodDaysUsed : period.daysUsed;
                const liveInterest = isOpen
                  ? financials.accruedInterestCurrentPeriod
                  : period.interestAccrued;

                return (
                  <tr key={period.id}>
                    <td className="px-5 py-3 font-medium text-[#152819] dark:text-[#ECF5EE]">
                      {period.label}
                      {isOpen && (
                        <span className="ml-2 text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
                          (en cours)
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-[#4B604F] dark:text-[#A8C2AE]">
                      {formatShortDate(period.startDate)} →{' '}
                      {period.endDate
                        ? formatShortDate(period.endDate)
                        : formatShortDate(referenceDate)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">
                      {formatFcfa(period.capitalUsed)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">{liveDays} j</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                      {formatFcfa(liveInterest)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Actions on Active Loan */}
      {!isClosed && (
        <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-5 sm:p-6 dark:border-[#224129] dark:bg-[#0F2114]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
            <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
              Opérations sur ce prêt
            </h2>
            <div className="flex flex-wrap gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0A180D]">
              <button
                type="button"
                onClick={() => setActionTab('declare')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  actionTab === 'declare'
                    ? 'bg-[#173F1E] text-white shadow-xs dark:bg-[#173F1E] dark:text-white'
                    : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                }`}
              >
                Déclarer un remboursement
              </button>
              <button
                type="button"
                onClick={() => setActionTab('partial')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  actionTab === 'partial'
                    ? 'bg-[#173F1E] text-white shadow-xs dark:bg-[#173F1E] dark:text-white'
                    : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                }`}
              >
                Proposer un partiel
              </button>
              <button
                type="button"
                onClick={() => setActionTab('renewal')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  actionTab === 'renewal'
                    ? 'bg-[#173F1E] text-white shadow-xs dark:bg-[#173F1E] dark:text-white'
                    : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                }`}
              >
                Demander un renouvellement
              </button>
            </div>
          </div>

          {/* Tab 1: Declare Repayment */}
          {actionTab === 'declare' && (
            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handleDeclareSubmit} className="space-y-4 lg:col-span-7">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setOperator('ORANGE_MONEY')}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                      operator === 'ORANGE_MONEY'
                        ? 'border-[#173F1E] bg-[#D6E6DA] text-[#173F1E] dark:border-[#8CE9A8] dark:bg-[#132919] dark:text-[#8CE9A8]'
                        : 'border-[#C6D6CA] bg-[#F5F8F6] text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>Orange Money</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOperator('MTN_MOMO')}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                      operator === 'MTN_MOMO'
                        ? 'border-[#173F1E] bg-[#D6E6DA] text-[#173F1E] dark:border-[#8CE9A8] dark:bg-[#132919] dark:text-[#8CE9A8]'
                        : 'border-[#C6D6CA] bg-[#F5F8F6] text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>MTN Mobile Money</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dec-amt"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Montant envoyé (FCFA) *
                    </label>
                    <input
                      id="dec-amt"
                      type="number"
                      min={100}
                      max={financials.totalDueToday}
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dec-phone"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Numéro émetteur *
                    </label>
                    <input
                      id="dec-phone"
                      type="tel"
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dec-ref"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Référence de transaction *
                    </label>
                    <input
                      id="dec-ref"
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="Ex : OM-261206-91204"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dec-dt"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Date et heure du transfert *
                    </label>
                    <input
                      id="dec-dt"
                      type="text"
                      value={transferDateTime}
                      onChange={(e) => setTransferDateTime(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      Justificatif (JPG, PNG ou PDF · max 5 Mo)
                    </label>
                    <div className="mt-1 flex min-h-[40px] items-center justify-between gap-2 rounded-xl border border-[#C6D6CA] bg-[#E2ECE4] px-3 py-2 text-xs text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                      <span className="truncate font-mono">
                        {proofUploading
                          ? 'Envoi en cours...'
                          : proofUpload
                            ? `${proofUpload.originalName} (${Math.max(1, Math.round(proofUpload.sizeBytes / 1024))} Ko)`
                            : 'Joindre une capture ou reçu'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {proofUpload && (
                          <button
                            type="button"
                            onClick={() => setProofUpload(null)}
                            aria-label="Retirer le justificatif"
                            className="inline-flex items-center rounded-full border border-[#B91C1C]/30 bg-[#F9E8E8] p-1 text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/30 dark:bg-[#260D10] dark:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-2.5 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8]">
                          {proofUploading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileUp className="h-3.5 w-3.5" />
                          )}
                          <span>{proofUpload ? 'Changer' : 'Choisir'}</span>
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.pdf"
                            disabled={proofUploading}
                            className="hidden"
                            onChange={handleProofUpload}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="dec-com"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Commentaire (facultatif)
                    </label>
                    <input
                      id="dec-com"
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Ex : Remboursement partiel"
                      className={inputClass}
                    />
                  </div>
                </div>

                {declareError && (
                  <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                    {declareError}
                  </p>
                )}
                {declareSuccess && (
                  <p
                    className="text-xs font-semibold text-[#179A22] dark:text-[#6EE779]"
                    role="status"
                  >
                    {declareSuccess}
                  </p>
                )}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(financials.totalDueToday))}
                    className="min-h-[44px] rounded-full border border-[#C6D6CA] px-4 py-2 text-xs font-semibold text-[#152819] hover:bg-[#E2ECE4] dark:border-[#224129] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
                  >
                    Remplir le solde total ({formatFcfa(financials.totalDueToday)})
                  </button>
                  <button
                    type="submit"
                    disabled={declareSubmitting}
                    className="min-h-[44px] flex-1 rounded-full bg-[#173F1E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                  >
                    {declareSubmitting ? 'Enregistrement...' : 'Déclarer ce paiement'}
                  </button>
                </div>
              </form>

              {/* Imputation live preview */}
              <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-5 lg:col-span-5 dark:border-[#224129] dark:bg-[#0A180D]">
                <p className="text-xs font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                  Aperçu de l’imputation après validation
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                  {financials.isOverdue
                    ? 'Prêt en retard : affectation prioritaire aux pénalités, puis au principal, puis aux intérêts échus.'
                    : 'Prêt à jour : affectation prioritaire au principal, puis aux intérêts courus.'}
                </p>
                <div className="mt-4 space-y-2 border-t border-[#C6D6CA] pt-3 text-xs tabular-nums dark:border-[#224129]">
                  <div className="flex justify-between">
                    <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                      Sur pénalités de retard
                    </span>
                    <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      {formatFcfa(declarePreview.penalty)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                      Sur le principal restant
                    </span>
                    <span className="font-mono font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                      {formatFcfa(declarePreview.principal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B604F] dark:text-[#A8C2AE]">Sur les intérêts dus</span>
                    <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      {formatFcfa(declarePreview.interest)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#C6D6CA] pt-2 font-semibold dark:border-[#224129]">
                    <span>Nouveau principal restant estimé</span>
                    <span className="font-mono text-[#173F1E] dark:text-[#FFD11A]">
                      {formatFcfa(
                        Math.max(0, financials.principalRemaining - declarePreview.principal)
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Partial Repayment Proposal */}
          {actionTab === 'partial' && (
            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handlePartialSubmit} className="space-y-4 lg:col-span-7">
                <p className="text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                  Proposez un montant inférieur au solde total. Après accord de l’administrateur,
                  vous effectuerez le transfert Mobile Money et le déclarerez. Les intérêts cesseront
                  de courir sur la part du principal remboursée dès confirmation.
                </p>
                <div>
                  <label
                    htmlFor="part-amt"
                    className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                  >
                    Montant partiel souhaité (FCFA) *
                  </label>
                  <input
                    id="part-amt"
                    type="number"
                    min={1000}
                    max={Math.max(1000, financials.totalDueToday - 1)}
                    value={partialAmount}
                    onChange={(e) => setPartialAmount(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="part-reason"
                    className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                  >
                    Précision sur votre proposition
                  </label>
                  <input
                    id="part-reason"
                    type="text"
                    value={partialReason}
                    onChange={(e) => setPartialReason(e.target.value)}
                    placeholder="Ex : Règlement d’une première tranche avant le solde final"
                    className={inputClass}
                  />
                </div>
                {partialMsg && (
                  <p
                    className="text-xs font-semibold text-[#173F1E] dark:text-[#8CE9A8]"
                    role="status"
                  >
                    {partialMsg}
                  </p>
                )}
                <button
                  type="submit"
                  className="min-h-[44px] rounded-full bg-[#173F1E] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                >
                  Soumettre la proposition partielle
                </button>
              </form>

              <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-5 lg:col-span-5 text-xs space-y-2 tabular-nums dark:border-[#224129] dark:bg-[#0A180D]">
                <p className="font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Simulation d’imputation
                </p>
                <div className="flex justify-between">
                  <span className="text-[#4B604F] dark:text-[#A8C2AE]">Pénalités</span>
                  <span className="font-mono font-semibold">
                    {formatFcfa(partialPreview.penalty)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4B604F] dark:text-[#A8C2AE]">Principal réduit de</span>
                  <span className="font-mono font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                    {formatFcfa(partialPreview.principal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4B604F] dark:text-[#A8C2AE]">Intérêts couverts</span>
                  <span className="font-mono font-semibold">
                    {formatFcfa(partialPreview.interest)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Renewal */}
          {actionTab === 'renewal' && (
            <div className="mt-5 space-y-4">
              {selectedLoan.renewalsCount >= selectedLoan.maxRenewals ? (
                <div className="flex items-start gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 text-sm text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#173F1E] dark:text-[#8CE9A8]" />
                  <p>Ce prêt a déjà atteint la limite maximale d’un (1) renouvellement.</p>
                </div>
              ) : financials.isOverdue ? (
                <div className="flex items-start gap-3 rounded-2xl border border-[#B91C1C]/30 bg-[#F9E8E8] p-4 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#260D10] dark:text-[#FECACA]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">Renouvellement bloqué pour retard</p>
                    <p className="mt-1 text-xs">
                      Un prêt en retard ne peut pas être renouvelé pour masquer un impayé. Vous
                      devez d’abord déclarer et faire confirmer le règlement des pénalités (
                      {formatFcfa(financials.penaltyRemaining)}) et des intérêts échus (
                      {formatFcfa(financials.interestRemaining)}).
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-3 text-sm text-[#4B604F] dark:text-[#A8C2AE] lg:col-span-7">
                    <p>
                      Le renouvellement consiste à régler les intérêts courus à ce jour pour
                      prolonger le principal restant dû sur une nouvelle période de{' '}
                      <strong className="text-[#152819] dark:text-[#ECF5EE]">
                        {selectedLoan.durationDays} jours
                      </strong>
                      .
                    </p>
                    <ul className="space-y-1.5 text-xs">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#179A22] dark:text-[#6EE779]" />
                        <span>
                          Basé uniquement sur votre principal restant dû (
                          {formatFcfa(financials.principalRemaining)}).
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <RefreshCw className="h-3.5 w-3.5 text-[#173F1E] dark:text-[#8CE9A8]" />
                        <span>Limité à 1 renouvellement par prêt et soumis à validation admin.</span>
                      </li>
                    </ul>
                    {renewalMsg && (
                      <p
                        className="text-xs font-semibold text-[#173F1E] dark:text-[#8CE9A8]"
                        role="status"
                      >
                        {renewalMsg}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!canRenew}
                      onClick={handleRenewalSubmit}
                      className="min-h-[44px] rounded-full bg-[#173F1E] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-50 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                    >
                      Solliciter le renouvellement
                    </button>
                  </div>

                  <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-5 text-xs space-y-2 tabular-nums lg:col-span-5 dark:border-[#224129] dark:bg-[#0A180D]">
                    <p className="font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Conditions du renouvellement
                    </p>
                    <div className="flex justify-between">
                      <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                        Intérêts exigibles à régler
                      </span>
                      <span className="font-mono font-semibold text-[#B45309] dark:text-[#FBBF24]">
                        {formatFcfa(financials.interestRemaining)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#4B604F] dark:text-[#A8C2AE]">Capital reconduit</span>
                      <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                        {formatFcfa(financials.principalRemaining)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#4B604F] dark:text-[#A8C2AE]">Nouvelle durée</span>
                      <span className="font-mono font-semibold">{selectedLoan.durationDays} jours</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                        Intérêts estimés nouvelle période
                      </span>
                      <span className="font-mono font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                        {formatFcfa(nextRenewalInterest)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-[#C6D6CA] pt-2 dark:border-[#224129]">
                      <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                        Nouvelle échéance estimée
                      </span>
                      <span className="font-mono font-semibold">
                        {formatShortDate(
                          addCalendarDays(selectedLoan.dueDate, selectedLoan.durationDays)
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Loan Repayments List */}
      <div className="overflow-hidden rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]">
        <div className="border-b border-[#C6D6CA] bg-[#E2ECE4] px-5 py-3.5 dark:border-[#224129] dark:bg-[#0A180D]">
          <h2 className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
            Déclarations de remboursement liées à ce prêt
          </h2>
        </div>

        {selectedLoan.repayments.length === 0 && selectedLoan.partialProposals.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            <CalendarClock className="mx-auto h-6 w-6 text-[#4B604F]/60 dark:text-[#A8C2AE]/60" />
            <p className="mt-2">
              Aucun remboursement déclaré pour le moment sur {selectedLoan.id}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#C6D6CA] dark:divide-[#224129]">
            {selectedLoan.partialProposals.map((prop) => (
              <div
                key={prop.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    Proposition de remboursement partiel · {formatFcfa(prop.proposedAmount)}
                  </p>
                  <p className="text-[#4B604F] dark:text-[#A8C2AE]">
                    Soumise le {prop.submittedAt} — {prop.reason}
                  </p>
                </div>
                <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  En attente d’accord admin
                </span>
              </div>
            ))}

            {selectedLoan.repayments.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs sm:text-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                      {formatFcfa(rep.amount)}
                    </span>
                    <RepaymentStatusDisplay status={rep.status} />
                  </div>
                  <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    {rep.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN Mobile Money'} · Réf :{' '}
                    <span className="font-mono text-[#152819] dark:text-[#ECF5EE]">
                      {rep.transactionRef}
                    </span>{' '}
                    · Déclaré le {rep.declaredAt}
                  </p>
                  {rep.allocation && (
                    <p className="mt-1 font-mono text-[11px] text-[#173F1E] dark:text-[#8CE9A8]">
                      Imputation : Pénalités {formatFcfa(rep.allocation.penalty)} · Principal{' '}
                      {formatFcfa(rep.allocation.principal)} · Intérêts{' '}
                      {formatFcfa(rep.allocation.interest)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(rep.proofFileName || rep.proofFileId) && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewTarget({
                          fileId: rep.proofFileId,
                          fileName: rep.proofFileName || 'recu_paiement',
                          title: `Justificatif · ${rep.transactionRef}`,
                          subtitle: `${formatFcfa(rep.amount)} · ${rep.declaredAt}`,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] px-3.5 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#8CE9A8] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Aperçu du reçu</span>
                    </button>
                  )}

                  {allowSimulation && rep.status === 'EN_ATTENTE_VERIFICATION' && (
                    <button
                      type="button"
                      onClick={() => onSimulateAdminConfirmPayment(selectedLoan.id, rep.id)}
                      className="min-h-[38px] rounded-full border border-[#173F1E] bg-[#E2ECE4] px-4 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#173F1E] hover:text-white transition-colors dark:border-[#8CE9A8] dark:bg-[#0A180D] dark:text-[#8CE9A8] dark:hover:bg-[#B5F4C8] dark:hover:text-[#071109] cursor-pointer"
                    >
                      Simuler confirmation admin (tester Option A)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <FilePreviewModal
        target={previewTarget}
        authToken={authToken}
        onClose={() => setPreviewTarget(null)}
      />
    </motion.div>
  );
}
