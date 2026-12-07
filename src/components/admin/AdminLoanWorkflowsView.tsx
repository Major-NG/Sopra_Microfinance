import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import type {
  AuditLogEntry,
  ClientProfile,
  Loan,
  LoanRequest,
  PaymentOperator,
  RepaymentDeclaration,
} from '../../types/sopra';
import {
  apiAdminConfirmRepayment,
  apiAdminDecidePartialProposal,
  apiAdminDecideRenewal,
  apiAdminDisburseLoan,
} from '../../lib/apiClient';
import {
  addCalendarDays,
  calculateInterest,
  computeLoanFinancials,
  formatFcfa,
  formatShortDate,
  getTrustTierForCount,
  simulatePaymentAllocation,
  SOPRA_FINANCE_PARAMS,
} from '../../lib/financeEngine';
import { ClientAvatar } from '../ClientAvatar';
import { FilePreviewModal, type PreviewFileTarget } from '../FilePreviewModal';
import {
  LoanStatusDisplay,
  RepaymentStatusDisplay,
  RequestStatusDisplay,
  VerificationStatusDisplay,
} from '../StatusText';
import type { AdminUpdateFn } from './AdminKycAndClientsView';

export type AdminServerResultFn = (
  profile: ClientProfile,
  auditEntry?: AuditLogEntry
) => void;

/* ============================================================================
 * 1. LOAN REQUESTS REVIEW, OFFER ADJUSTMENT & DISBURSEMENT
 * ========================================================================== */

interface AdminRequestsViewProps {
  profiles: ClientProfile[];
  authToken?: string | null;
  referenceDate: string;
  onUpdateClient: AdminUpdateFn;
  onApplyServerResult?: AdminServerResultFn;
}

export function AdminRequestsAndDisbursementsView({
  profiles,
  authToken,
  referenceDate,
  onUpdateClient,
  onApplyServerResult,
}: AdminRequestsViewProps) {
  const [subTab, setSubTab] = useState<'REVIEW' | 'DISBURSEMENT' | 'HISTORY'>('REVIEW');
  const [amountDrafts, setAmountDrafts] = useState<Record<string, number>>({});
  const [durationDrafts, setDurationDrafts] = useState<Record<string, number>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [disburseOperator, setDisburseOperator] = useState<Record<string, PaymentOperator>>({});
  const [disburseRef, setDisburseRef] = useState<Record<string, string>>({});
  const [disbursingId, setDisbursingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const allRequests = useMemo(
    () =>
      profiles.flatMap((client) =>
        client.loanRequests.map((request) => ({ client, request }))
      ),
    [profiles]
  );

  const reviewQueue = useMemo(
    () =>
      allRequests.filter(
        ({ request }) =>
          request.status === 'EN_ATTENTE' ||
          request.status === 'EN_COURS_EXAMEN' ||
          request.status === 'INFOS_COMPLEMENTAIRES'
      ),
    [allRequests]
  );

  const disbursementQueue = useMemo(
    () =>
      allRequests.filter(
        ({ request }) => request.status === 'EN_ATTENTE_DECAISSEMENT'
      ),
    [allRequests]
  );

  const historyQueue = useMemo(
    () =>
      allRequests.filter(
        ({ request }) =>
          request.status === 'EN_ATTENTE_CONFIRMATION_CONDITIONS' ||
          request.status === 'ACCEPTEE' ||
          request.status === 'REFUSEE' ||
          request.status === 'ANNULEE'
      ),
    [allRequests]
  );

  const handleProposeOffer = (client: ClientProfile, request: LoanRequest) => {
    const hasActiveLoan = client.loans.some((l) => l.status !== 'REMBOURSE');
    if (hasActiveLoan) {
      setFeedback(
        `Action bloquée : ${client.firstName} ${client.lastName} possède déjà un prêt actif (règle d’un seul prêt à la fois).`
      );
      return;
    }
    if (client.verificationStatus !== 'VERIFIE') {
      setFeedback('Action bloquée : le dossier d’identité (KYC) du client doit d’abord être validé.');
      return;
    }

    const approvedAmount = Math.max(
      SOPRA_FINANCE_PARAMS.minLoanAmount,
      Math.min(
        SOPRA_FINANCE_PARAMS.maxLoanCeilingV1,
        amountDrafts[request.id] ?? request.requestedAmount
      )
    );
    const approvedDuration =
      durationDrafts[request.id] ?? request.requestedDurationDays;
    const estInterest = calculateInterest(approvedAmount, approvedDuration);
    const estDueDate = addCalendarDays(referenceDate, approvedDuration);
    const note =
      (noteDrafts[request.id] ?? '').trim() ||
      (approvedAmount !== request.requestedAmount
        ? `Montant ajusté à ${formatFcfa(approvedAmount)} selon le profil et la trésorerie disponible.`
        : 'Demande étudiée et approuvée aux conditions proposées.');

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        loanRequests: prev.loanRequests.map((r) =>
          r.id === request.id
            ? {
                ...r,
                status: 'EN_ATTENTE_CONFIRMATION_CONDITIONS',
                decisionDate: referenceDate,
                decisionNote: note,
                finalOffer: {
                  approvedAmount,
                  approvedDurationDays: approvedDuration,
                  estimatedInterest: estInterest,
                  totalAtMaturity: approvedAmount + estInterest,
                  estimatedDueDate: estDueDate,
                  ratePer10k30d: SOPRA_FINANCE_PARAMS.ratePer10000For30Days,
                },
              }
            : r
        ),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: `Offre proposée (${request.id})`,
            message: `L’administration vous propose ${formatFcfa(approvedAmount)} sur ${approvedDuration} jours. Rendez-vous dans « Mes demandes » pour confirmer ces conditions avant le transfert.`,
            category: 'DEMANDE',
            createdAt: `${referenceDate} 11:15`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'DEMANDE_PRET',
        targetId: request.id,
        summary: `Proposition d’offre ${formatFcfa(approvedAmount)} / ${approvedDuration} j`,
        details: `${note} (Demandé initialement : ${formatFcfa(request.requestedAmount)} / ${request.requestedDurationDays} j).`,
      }
    );

    setFeedback(
      `Conditions définitives (${formatFcfa(approvedAmount)} / ${approvedDuration} j) transmises à ${client.firstName} ${client.lastName}.`
    );
  };

  const handleRequestDecisionOther = (
    client: ClientProfile,
    request: LoanRequest,
    status: 'INFOS_COMPLEMENTAIRES' | 'REFUSEE'
  ) => {
    const note = (noteDrafts[request.id] ?? '').trim();
    if (!note) {
      setFeedback('Veuillez saisir un motif ou une précision avant d’enregistrer cette décision.');
      return;
    }

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        loanRequests: prev.loanRequests.map((r) =>
          r.id === request.id
            ? {
                ...r,
                status,
                decisionDate: referenceDate,
                decisionNote: note,
              }
            : r
        ),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title:
              status === 'REFUSEE'
                ? `Demande ${request.id} refusée`
                : `Précisions demandées (${request.id})`,
            message: note,
            category: 'DEMANDE',
            createdAt: `${referenceDate} 11:20`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'DEMANDE_PRET',
        targetId: request.id,
        summary:
          status === 'REFUSEE'
            ? `Refus de la demande ${request.id}`
            : `Demande d’informations complémentaires (${request.id})`,
        details: note,
      }
    );

    setFeedback(`Décision enregistrée sur la demande ${request.id}.`);
  };

  const handleConfirmDisbursement = async (client: ClientProfile, request: LoanRequest) => {
    const hasActiveLoan = client.loans.some((l) => l.status !== 'REMBOURSE');
    if (hasActiveLoan) {
      setFeedback(
        `Décaissement impossible : ${client.firstName} ${client.lastName} détient déjà un prêt actif.`
      );
      return;
    }

    const operator = disburseOperator[request.id] ?? 'ORANGE_MONEY';
    const refInput = (disburseRef[request.id] ?? '').trim();

    if (authToken && onApplyServerResult) {
      setDisbursingId(request.id);
      try {
        const res = await apiAdminDisburseLoan(authToken, client.id, {
          requestId: request.id,
          operator,
          transactionRef: refInput || undefined,
          referenceDate,
        });
        onApplyServerResult(res.profile, res.auditEntry);
        setFeedback(`Décaissement confirmé : ${res.auditEntry.targetId} est désormais actif.`);
      } catch (err) {
        setFeedback(
          err instanceof Error ? err.message : 'Erreur lors du décaissement administrateur.'
        );
      } finally {
        setDisbursingId(null);
      }
      return;
    }

    const txRef =
      refInput ||
      `${operator === 'ORANGE_MONEY' ? 'OM' : 'MOMO'}-DEC-${referenceDate.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 899)}`;

    const amount = request.finalOffer?.approvedAmount ?? request.requestedAmount;
    const duration = request.finalOffer?.approvedDurationDays ?? request.requestedDurationDays;
    const estInterest = calculateInterest(amount, duration);
    const dueDate = addCalendarDays(referenceDate, duration);
    const newLoanId = `PRET-2026-${Math.floor(200 + Math.random() * 799)}`;

    const newLoan: Loan = {
      id: newLoanId,
      requestId: request.id,
      principalInitial: amount,
      principalRemaining: amount,
      interestRatePer10k30d: SOPRA_FINANCE_PARAMS.ratePer10000For30Days,
      interestEstimatedAtStart: estInterest,
      interestPaid: 0,
      penaltyPaid: 0,
      disbursedAt: referenceDate,
      dueDate,
      durationDays: duration,
      renewalsCount: 0,
      maxRenewals: 1,
      status: 'ACTIF',
      interestPeriods: [
        {
          id: `PER-${Date.now()}`,
          startDate: referenceDate,
          endDate: null,
          capitalUsed: amount,
          daysUsed: 0,
          interestAccrued: 0,
          label: `Période initiale (${formatFcfa(amount)})`,
        },
      ],
      repayments: [],
      partialProposals: [],
      renewalRequests: [],
    };

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        loanRequests: prev.loanRequests.map((r) =>
          r.id === request.id
            ? {
                ...r,
                status: 'ACCEPTEE',
                decisionDate: referenceDate,
                decisionNote: `Fonds transférés via ${operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN Mobile Money'} (réf. ${txRef}).`,
              }
            : r
        ),
        loans: [newLoan, ...prev.loans],
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: `Décaissement effectué (${newLoanId})`,
            message: `${formatFcfa(amount)} envoyés via ${operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'} (réf. ${txRef}). Échéance : ${formatShortDate(dueDate)}.`,
            category: 'DECAISSEMENT',
            createdAt: `${referenceDate} 12:10`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'DECAISSEMENT',
        targetId: newLoanId,
        summary: `Décaissement ${formatFcfa(amount)} (${operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'})`,
        details: `Référence transfert : ${txRef} · Prêt ${newLoanId} activé jusqu’au ${formatShortDate(dueDate)} pour ${client.firstName} ${client.lastName}.`,
      }
    );

    setFeedback(`Décaissement confirmé (${txRef}) : le prêt ${newLoanId} est désormais actif.`);
  };

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            Étude des demandes, ajustement d’offres & décaissements
          </h1>
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Aucune demande n’est approuvée automatiquement : ajustez le montant ou décaissez après accord client.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0A180D]">
          {(
            [
              { id: 'REVIEW', label: `À étudier (${reviewQueue.length})` },
              { id: 'DISBURSEMENT', label: `À décaisser (${disbursementQueue.length})` },
              { id: 'HISTORY', label: `Suivi & Historique (${historyQueue.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === t.id
                  ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                  : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#179A22]/35 bg-[#E2ECE4] px-4 py-3 text-xs font-semibold text-[#173F1E] dark:border-[#6EE779]/35 dark:bg-[#132919] dark:text-[#8CE9A8]">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Fermer
          </button>
        </div>
      )}

      {/* SUBTAB 1: REVIEW & ADJUST */}
      {subTab === 'REVIEW' && (
        <div className="space-y-4">
          {reviewQueue.length === 0 ? (
            <div className={`p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE] ${cardClass}`}>
              <CheckCircle2 className="mx-auto h-7 w-7 text-[#179A22] dark:text-[#6EE779]" />
              <p className="mt-2 font-semibold text-[#152819] dark:text-[#ECF5EE]">
                Aucune nouvelle demande de prêt en file d’attente.
              </p>
            </div>
          ) : (
            reviewQueue.map(({ client, request }) => {
              const draftAmount = amountDrafts[request.id] ?? request.requestedAmount;
              const draftDuration = durationDrafts[request.id] ?? request.requestedDurationDays;
              const previewInterest = calculateInterest(draftAmount, draftDuration);
              const previewTotal = draftAmount + previewInterest;
              const previewDue = addCalendarDays(referenceDate, draftDuration);

              return (
                <div key={request.id} className={`p-5 sm:p-6 ${cardClass}`}>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                    <div className="flex items-center gap-3">
                      <ClientAvatar
                        key={client.id}
                        firstName={client.firstName}
                        lastName={client.lastName}
                        avatarUrl={client.avatarUrl}
                        avatarColor={client.avatarColor}
                        size="md"
                      />
                      <div>
                        <p className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {client.firstName} {client.lastName} ·{' '}
                          <span className="font-mono text-sm text-[#173F1E] dark:text-[#8CE9A8]">
                            {request.id}
                          </span>
                        </p>
                        <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          {client.trustLevelLabel} (plafond {formatFcfa(client.borrowingCeiling)}) ·{' '}
                          {client.repaidLoansCount} prêt(s) soldé(s) · soumise le {formatShortDate(request.submittedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <VerificationStatusDisplay status={client.verificationStatus} />
                      <RequestStatusDisplay status={request.status} />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <div className="space-y-3 text-xs lg:col-span-6">
                      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-3.5 dark:border-[#224129] dark:bg-[#0A180D]">
                        <div>
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">Montant souhaité</span>
                          <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
                            {formatFcfa(request.requestedAmount)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">Durée souhaitée</span>
                          <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
                            {request.requestedDurationDays} jours
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5 leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                        <p>
                          <strong className="text-[#152819] dark:text-[#ECF5EE]">Motif :</strong>{' '}
                          {request.purpose}
                        </p>
                        <p>
                          <strong className="text-[#152819] dark:text-[#ECF5EE]">Détail :</strong>{' '}
                          {request.detailedNeed}
                        </p>
                        <p>
                          <strong className="text-[#152819] dark:text-[#ECF5EE]">Source de remboursement :</strong>{' '}
                          {request.repaymentSource}
                        </p>
                        <p>
                          <strong className="text-[#152819] dark:text-[#ECF5EE]">Plan annoncé :</strong>{' '}
                          {request.repaymentPlan}
                        </p>
                      </div>
                    </div>

                    {/* Offer Adjustment Panel */}
                    <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 space-y-3 lg:col-span-6 dark:border-[#224129] dark:bg-[#0A180D]">
                      <p className="text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                        Ajustement administratif de l’offre définitive
                      </p>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                            Montant accordé (FCFA)
                          </label>
                          <input
                            type="number"
                            min={SOPRA_FINANCE_PARAMS.minLoanAmount}
                            max={SOPRA_FINANCE_PARAMS.maxLoanCeilingV1}
                            step={1000}
                            value={draftAmount}
                            onChange={(e) =>
                              setAmountDrafts((prev) => ({
                                ...prev,
                                [request.id]: Number(e.target.value) || SOPRA_FINANCE_PARAMS.minLoanAmount,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 font-mono text-xs font-semibold text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                            Durée accordée
                          </label>
                          <select
                            value={draftDuration}
                            onChange={(e) =>
                              setDurationDrafts((prev) => ({
                                ...prev,
                                [request.id]: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 font-mono text-xs font-semibold text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                          >
                            {SOPRA_FINANCE_PARAMS.availableDurations.map((d) => (
                              <option key={d} value={d}>
                                {d} jours
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#C6D6CA] bg-[#EEF4EF] p-2.5 text-[11px] tabular-nums dark:border-[#224129] dark:bg-[#0F2114]">
                        <div>
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">Intérêts (30j=13%)</span>
                          <p className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                            {formatFcfa(previewInterest)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">Total à terme</span>
                          <p className="font-mono font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                            {formatFcfa(previewTotal)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">Échéance estimée</span>
                          <p className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                            {formatShortDate(previewDue)}
                          </p>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={noteDrafts[request.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [request.id]: e.target.value }))
                        }
                        placeholder="Note ou motif de décision (ex : ajustement au plafond / capacité)..."
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                      />

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleProposeOffer(client, request)}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Proposer ces conditions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleRequestDecisionOther(client, request, 'INFOS_COMPLEMENTAIRES')
                          }
                          className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#B45309]/40 bg-[#F7EFE0] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] dark:border-[#FBBF24]/40 dark:bg-[#231907] dark:text-[#FDE68A] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Infos +
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestDecisionOther(client, request, 'REFUSEE')}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBTAB 2: DISBURSEMENTS */}
      {subTab === 'DISBURSEMENT' && (
        <div className="space-y-4">
          {disbursementQueue.length === 0 ? (
            <div className={`p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE] ${cardClass}`}>
              <Banknote className="mx-auto h-7 w-7 text-[#179A22] dark:text-[#6EE779]" />
              <p className="mt-2 font-semibold text-[#152819] dark:text-[#ECF5EE]">
                Aucun décaissement en attente de transfert.
              </p>
              <p className="mt-1 text-xs">
                Les demandes apparaissent ici dès que le client a confirmé l’offre définitive proposée.
              </p>
            </div>
          ) : (
            disbursementQueue.map(({ client, request }) => {
              const amount = request.finalOffer?.approvedAmount ?? request.requestedAmount;
              const duration =
                request.finalOffer?.approvedDurationDays ?? request.requestedDurationDays;
              const op = disburseOperator[request.id] ?? 'ORANGE_MONEY';

              return (
                <div key={request.id} className={`p-5 sm:p-6 ${cardClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                    <div className="flex items-center gap-3">
                      <ClientAvatar
                        key={client.id}
                        firstName={client.firstName}
                        lastName={client.lastName}
                        avatarUrl={client.avatarUrl}
                        avatarColor={client.avatarColor}
                        size="md"
                      />
                      <div>
                        <p className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {client.firstName} {client.lastName} ·{' '}
                          <span className="font-mono text-sm text-[#173F1E] dark:text-[#8CE9A8]">
                            {request.id}
                          </span>
                        </p>
                        <p className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          Bénéficiaire : {client.phone} · Conditions acceptées par le client
                        </p>
                      </div>
                    </div>
                    <RequestStatusDisplay status={request.status} />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 items-end">
                    <div className="grid grid-cols-3 gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 text-xs tabular-nums lg:col-span-6 dark:border-[#224129] dark:bg-[#0A180D]">
                      <div>
                        <span className="text-[#4B604F] dark:text-[#A8C2AE]">Montant à virer</span>
                        <p className="mt-1 font-mono text-base font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                          {formatFcfa(amount)}
                        </p>
                      </div>
                      <div>
                        <span className="text-[#4B604F] dark:text-[#A8C2AE]">Durée</span>
                        <p className="mt-1 font-mono text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {duration} jours
                        </p>
                      </div>
                      <div>
                        <span className="text-[#4B604F] dark:text-[#A8C2AE]">Échéance dès aujourd’hui</span>
                        <p className="mt-1 font-mono text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {formatShortDate(addCalendarDays(referenceDate, duration))}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-2.5 lg:col-span-6">
                      <div className="flex-1 min-w-[130px]">
                        <label className="block text-[11px] font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                          Canal de transfert
                        </label>
                        <select
                          value={op}
                          onChange={(e) =>
                            setDisburseOperator((prev) => ({
                              ...prev,
                              [request.id]: e.target.value as PaymentOperator,
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                        >
                          <option value="ORANGE_MONEY">Orange Money</option>
                          <option value="MTN_MOMO">MTN Mobile Money</option>
                        </select>
                      </div>

                      <div className="flex-1 min-w-[160px]">
                        <label className="block text-[11px] font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                          Référence transfert (optionnel)
                        </label>
                        <input
                          type="text"
                          value={disburseRef[request.id] ?? ''}
                          onChange={(e) =>
                            setDisburseRef((prev) => ({ ...prev, [request.id]: e.target.value }))
                          }
                          placeholder="Ex : OM-DEC-261206-101"
                          className="mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 font-mono text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={disbursingId === request.id}
                        onClick={() => handleConfirmDisbursement(client, request)}
                        className="min-h-[38px] rounded-full bg-[#F5A600] px-4 py-2 text-xs font-bold text-[#152819] hover:bg-[#FFD11A] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {disbursingId === request.id
                          ? 'Décaissement...'
                          : 'Confirmer décaissement'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBTAB 3: HISTORY */}
      {subTab === 'HISTORY' && (
        <div className={`overflow-hidden ${cardClass}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#C6D6CA] bg-[#E2ECE4] font-semibold text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                  <th className="px-4 py-3">Demande</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3 text-right">Demandé</th>
                  <th className="px-4 py-3 text-right">Offre retenue</th>
                  <th className="px-4 py-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C6D6CA] tabular-nums dark:divide-[#224129]">
                {historyQueue.map(({ client, request }) => (
                  <tr key={request.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      {request.id}
                      <span className="block font-sans text-[11px] font-normal text-[#4B604F] dark:text-[#A8C2AE]">
                        {formatShortDate(request.submittedAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                        {client.firstName} {client.lastName}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#4B604F] dark:text-[#A8C2AE]">
                      {formatFcfa(request.requestedAmount)} / {request.requestedDurationDays} j
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      {request.finalOffer
                        ? `${formatFcfa(request.finalOffer.approvedAmount)} / ${request.finalOffer.approvedDurationDays} j`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <RequestStatusDisplay status={request.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. MOBILE MONEY REPAYMENT CONFIRMATIONS & OPTION A STRICT PRORATA
 * ========================================================================== */

interface AdminRepaymentsViewProps {
  profiles: ClientProfile[];
  authToken: string | null;
  referenceDate: string;
  onUpdateClient: AdminUpdateFn;
  onApplyServerResult?: AdminServerResultFn;
}

export function AdminRepaymentsView({
  profiles,
  authToken,
  referenceDate,
  onUpdateClient,
  onApplyServerResult,
}: AdminRepaymentsViewProps) {
  const [filter, setFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(null);

  const items = useMemo(
    () =>
      profiles.flatMap((client) =>
        client.loans.flatMap((loan) =>
          loan.repayments.map((declaration) => ({ client, loan, declaration }))
        )
      ),
    [profiles]
  );

  const visibleItems = useMemo(
    () =>
      filter === 'PENDING'
        ? items.filter((i) => i.declaration.status === 'EN_ATTENTE_VERIFICATION')
        : items,
    [items, filter]
  );

  const handleConfirmPayment = async (
    client: ClientProfile,
    loan: Loan,
    declaration: RepaymentDeclaration
  ) => {
    if (authToken && onApplyServerResult) {
      setConfirmingId(declaration.id);
      try {
        const res = await apiAdminConfirmRepayment(authToken, client.id, declaration.id, {
          loanId: loan.id,
          referenceDate,
        });
        onApplyServerResult(res.profile, res.auditEntry);
        setFeedback(
          `Paiement ${declaration.id} confirmé pour ${client.firstName} ${client.lastName} : ${res.auditEntry.details}`
        );
      } catch (err) {
        setFeedback(
          err instanceof Error
            ? err.message
            : 'Erreur lors de la confirmation du paiement côté serveur.'
        );
      } finally {
        setConfirmingId(null);
      }
      return;
    }

    const fin = computeLoanFinancials(loan, referenceDate);
    const allocation = simulatePaymentAllocation({
      amount: declaration.amount,
      isOverdue: fin.isOverdue,
      penaltyDue: fin.penaltyRemaining,
      principalDue: fin.principalRemaining,
      interestDue: fin.interestRemaining,
    });

    onUpdateClient(
      client.id,
      (prev) => {
        let loanSettled = false;
        const updatedLoans = prev.loans.map((l) => {
          if (l.id !== loan.id) return l;

          const newPrincipalRemaining = Math.max(0, l.principalRemaining - allocation.principal);
          const newInterestPaid = l.interestPaid + allocation.interest;
          const newPenaltyPaid = l.penaltyPaid + allocation.penalty;

          const closedPeriods = l.interestPeriods.map((p) => {
            if (p.endDate !== null) return p;
            return {
              ...p,
              endDate: referenceDate,
              daysUsed: fin.currentPeriodDaysUsed,
              interestAccrued: fin.accruedInterestCurrentPeriod,
            };
          });

          const totalAccrued = closedPeriods.reduce((s, p) => s + p.interestAccrued, 0);
          const remainingInterestAfter = Math.max(0, totalAccrued - newInterestPaid);
          const remainingPenaltyAfter = Math.max(0, fin.penaltyGenerated - newPenaltyPaid);

          const isFullySettled =
            newPrincipalRemaining === 0 &&
            remainingInterestAfter === 0 &&
            remainingPenaltyAfter === 0;

          if (isFullySettled) loanSettled = true;

          const nextPeriods =
            !isFullySettled && newPrincipalRemaining > 0
              ? [
                  ...closedPeriods,
                  {
                    id: `PER-${Date.now()}`,
                    startDate: referenceDate,
                    endDate: null,
                    capitalUsed: newPrincipalRemaining,
                    daysUsed: 0,
                    interestAccrued: 0,
                    label: `Nouvelle période après paiement (${formatFcfa(newPrincipalRemaining)})`,
                  },
                ]
              : closedPeriods;

          return {
            ...l,
            principalRemaining: newPrincipalRemaining,
            interestPaid: newInterestPaid,
            penaltyPaid: newPenaltyPaid,
            status: isFullySettled ? ('REMBOURSE' as const) : l.status,
            closedAt: isFullySettled ? referenceDate : undefined,
            interestPeriods: nextPeriods,
            repayments: l.repayments.map((r) =>
              r.id === declaration.id
                ? {
                    ...r,
                    status: 'CONFIRME' as const,
                    confirmedAt: `${referenceDate} 15:00`,
                    allocation: {
                      penalty: allocation.penalty,
                      principal: allocation.principal,
                      interest: allocation.interest,
                    },
                  }
                : r
            ),
          };
        });

        const nextRepaidCount = loanSettled ? prev.repaidLoansCount + 1 : prev.repaidLoansCount;
        const nextTier = getTrustTierForCount(nextRepaidCount);

        return {
          ...prev,
          repaidLoansCount: nextRepaidCount,
          trustLevelLabel: nextTier.label,
          borrowingCeiling: nextTier.ceilingFcfa,
          accountStatus:
            loanSettled && prev.accountStatus === 'SUSPENDU_RETARD'
              ? 'ACTIF'
              : prev.accountStatus,
          loans: updatedLoans,
          notifications: [
            {
              id: `NOTIF-${Date.now()}`,
              title: loanSettled
                ? `Prêt ${loan.id} soldé avec succès`
                : `Remboursement confirmé (${declaration.id})`,
              message: loanSettled
                ? `Votre paiement de ${formatFcfa(declaration.amount)} solde intégralement ${loan.id}. Votre plafond passe à ${formatFcfa(nextTier.ceilingFcfa)}.`
                : `Paiement de ${formatFcfa(declaration.amount)} confirmé (imputation : ${formatFcfa(allocation.penalty)} pén., ${formatFcfa(allocation.principal)} principal, ${formatFcfa(allocation.interest)} intérêts).`,
              category: loanSettled ? 'PLAFOND' : 'PAIEMENT',
              createdAt: `${referenceDate} 15:00`,
              read: false,
            },
            ...prev.notifications,
          ],
        };
      },
      {
        category: 'REMBOURSEMENT',
        targetId: declaration.id,
        summary: `Confirmation paiement ${formatFcfa(declaration.amount)} (${declaration.transactionRef})`,
        details: `Prêt ${loan.id} · Imputation : ${formatFcfa(allocation.penalty)} pénalité, ${formatFcfa(allocation.principal)} principal, ${formatFcfa(allocation.interest)} intérêts. Prorata Option A appliqué au ${formatShortDate(referenceDate)}.`,
      }
    );

    setFeedback(
      `Paiement ${declaration.id} confirmé pour ${client.firstName} ${client.lastName} : ${formatFcfa(allocation.principal)} déduits du principal.`
    );
  };

  const handleRejectPayment = (
    client: ClientProfile,
    loan: Loan,
    declaration: RepaymentDeclaration
  ) => {
    const reason = (rejectReasons[declaration.id] ?? '').trim();
    if (!reason) {
      setFeedback('Veuillez saisir un motif avant de rejeter une déclaration de remboursement.');
      return;
    }

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        loans: prev.loans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                repayments: l.repayments.map((r) =>
                  r.id === declaration.id
                    ? { ...r, status: 'REJETE', rejectionReason: reason }
                    : r
                ),
              }
            : l
        ),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: `Déclaration rejetée (${declaration.id})`,
            message: `Votre déclaration ${declaration.transactionRef} (${formatFcfa(declaration.amount)}) a été rejetée : ${reason}`,
            category: 'PAIEMENT',
            createdAt: `${referenceDate} 15:05`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'REMBOURSEMENT',
        targetId: declaration.id,
        summary: `Rejet déclaration ${declaration.id} (${declaration.transactionRef})`,
        details: reason,
      }
    );

    setFeedback(`Déclaration ${declaration.id} rejetée avec motif.`);
  };

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            Confirmation des paiements Orange Money / MTN MoMo
          </h1>
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            La confirmation applique l’ordre officiel d’imputation et arrête les intérêts sur le capital remboursé à date (Option A).
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0A180D]">
          <button
            type="button"
            onClick={() => setFilter('PENDING')}
            className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'PENDING'
                ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
            }`}
          >
            À vérifier ({items.filter((i) => i.declaration.status === 'EN_ATTENTE_VERIFICATION').length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'ALL'
                ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
            }`}
          >
            Tous ({items.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#179A22]/35 bg-[#E2ECE4] px-4 py-3 text-xs font-semibold text-[#173F1E] dark:border-[#6EE779]/35 dark:bg-[#132919] dark:text-[#8CE9A8]">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Fermer
          </button>
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className={`p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE] ${cardClass}`}>
          <CheckCircle2 className="mx-auto h-7 w-7 text-[#179A22] dark:text-[#6EE779]" />
          <p className="mt-2 font-semibold text-[#152819] dark:text-[#ECF5EE]">
            Aucun paiement en attente de vérification.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map(({ client, loan, declaration }) => {
            const fin = computeLoanFinancials(loan, referenceDate);
            const previewAlloc = simulatePaymentAllocation({
              amount: declaration.amount,
              isOverdue: fin.isOverdue,
              penaltyDue: fin.penaltyRemaining,
              principalDue: fin.principalRemaining,
              interestDue: fin.interestRemaining,
            });
            const isPending = declaration.status === 'EN_ATTENTE_VERIFICATION';

            return (
              <div key={declaration.id} className={`p-5 sm:p-6 ${cardClass}`}>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                  <div className="flex items-center gap-3">
                    <ClientAvatar
                      key={client.id}
                      firstName={client.firstName}
                      lastName={client.lastName}
                      avatarUrl={client.avatarUrl}
                      avatarColor={client.avatarColor}
                      size="md"
                    />
                    <div>
                      <p className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                        {client.firstName} {client.lastName} ·{' '}
                        <span className="font-mono text-sm text-[#173F1E] dark:text-[#8CE9A8]">
                          {formatFcfa(declaration.amount)}
                        </span>
                      </p>
                      <p className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        {declaration.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'} · Réf.{' '}
                        {declaration.transactionRef} · Émetteur : {declaration.senderPhone}
                      </p>
                      <p className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                        Prêt {loan.id} · Déclaré le {declaration.declaredAt}
                        {declaration.proofFileName && ` · Preuve : ${declaration.proofFileName}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(declaration.proofFileName || declaration.proofFileId) && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            fileId: declaration.proofFileId,
                            fileName: declaration.proofFileName || 'recu_paiement',
                            title: `${client.firstName} ${client.lastName} · ${declaration.transactionRef}`,
                            subtitle: `${formatFcfa(declaration.amount)} · ${declaration.declaredAt}`,
                          })
                        }
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] px-3 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#8CE9A8] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Aperçu du reçu</span>
                      </button>
                    )}
                    <LoanStatusDisplay status={loan.status} />
                    <RepaymentStatusDisplay status={declaration.status} />
                  </div>
                </div>

                {isPending ? (
                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 text-xs space-y-2 tabular-nums lg:col-span-7 dark:border-[#224129] dark:bg-[#0A180D]">
                      <div className="flex items-center justify-between font-bold text-[#152819] dark:text-[#ECF5EE]">
                        <span>
                          Simulation d’imputation au {formatShortDate(referenceDate)}
                        </span>
                        <span className="text-[11px] font-normal text-[#4B604F] dark:text-[#A8C2AE]">
                          {fin.isOverdue
                            ? 'Ordre retard : Pénalités → Principal → Intérêts'
                            : 'Ordre normal : Principal → Intérêts'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="rounded-xl bg-[#EEF4EF] p-2.5 dark:bg-[#0F2114]">
                          <span className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">Pénalités imputées</span>
                          <p className="font-mono text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                            {formatFcfa(previewAlloc.penalty)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#EEF4EF] p-2.5 dark:bg-[#0F2114]">
                          <span className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">Principal réduit</span>
                          <p className="font-mono text-sm font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                            {formatFcfa(previewAlloc.principal)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#EEF4EF] p-2.5 dark:bg-[#0F2114]">
                          <span className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">Intérêts couverts</span>
                          <p className="font-mono text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                            {formatFcfa(previewAlloc.interest)}
                          </p>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                        Après confirmation : nouveau capital restant dû ={' '}
                        <strong className="font-mono text-[#152819] dark:text-[#ECF5EE]">
                          {formatFcfa(Math.max(0, loan.principalRemaining - previewAlloc.principal))}
                        </strong>{' '}
                        (sur {formatFcfa(fin.totalDueToday)} dû à date).
                      </p>
                    </div>

                    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 lg:col-span-5 dark:border-[#224129] dark:bg-[#0A180D]">
                      <input
                        type="text"
                        value={rejectReasons[declaration.id] ?? ''}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({
                            ...prev,
                            [declaration.id]: e.target.value,
                          }))
                        }
                        placeholder="Motif de rejet (uniquement en cas de refus)..."
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={confirmingId === declaration.id}
                          onClick={() => handleConfirmPayment(client, loan, declaration)}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {confirmingId === declaration.id
                              ? 'Confirmation...'
                              : 'Confirmer & Imputer'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectPayment(client, loan, declaration)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Rejeter</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  declaration.allocation && (
                    <p className="mt-3 font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Imputation enregistrée : {formatFcfa(declaration.allocation.penalty)} pén. ·{' '}
                      {formatFcfa(declaration.allocation.principal)} principal ·{' '}
                      {formatFcfa(declaration.allocation.interest)} intérêts
                    </p>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      <FilePreviewModal
        target={previewTarget}
        authToken={authToken}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}

/* ============================================================================
 * 3. RENEWALS & PARTIAL PROPOSALS APPROVAL
 * ========================================================================== */

interface AdminRenewalsViewProps {
  profiles: ClientProfile[];
  authToken: string | null;
  referenceDate: string;
  onUpdateClient: AdminUpdateFn;
  onApplyServerResult?: AdminServerResultFn;
}

export function AdminRenewalsAndPartialsView({
  profiles,
  authToken,
  referenceDate,
  onUpdateClient,
  onApplyServerResult,
}: AdminRenewalsViewProps) {
  const [overdueConfirmed, setOverdueConfirmed] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const renewalQueue = useMemo(
    () =>
      profiles.flatMap((client) =>
        client.loans.flatMap((loan) =>
          loan.renewalRequests.map((req) => ({ client, loan, req }))
        )
      ),
    [profiles]
  );

  const partialQueue = useMemo(
    () =>
      profiles.flatMap((client) =>
        client.loans.flatMap((loan) =>
          loan.partialProposals.map((prop) => ({ client, loan, prop }))
        )
      ),
    [profiles]
  );

  const handleRenewalDecision = async (
    client: ClientProfile,
    loan: Loan,
    reqId: string,
    approve: boolean
  ) => {
    const targetReq = loan.renewalRequests.find((r) => r.id === reqId);
    if (!targetReq) return;

    const fin = computeLoanFinancials(loan, referenceDate);
    const isOverdue = loan.status === 'EN_RETARD' || fin.isOverdue;

    if (approve && loan.renewalsCount >= loan.maxRenewals) {
      setFeedback('Impossible : ce prêt a déjà atteint la limite d’un seul renouvellement autorisé.');
      return;
    }

    if (approve && isOverdue && !overdueConfirmed[reqId]) {
      setFeedback(
        'Règle SOPRA : un prêt en retard exige d’abord la régularisation effective des intérêts échus et pénalités avant renouvellement.'
      );
      return;
    }

    const note = (notes[reqId] ?? '').trim();
    const newDueDate = addCalendarDays(referenceDate, loan.durationDays);
    const newBasis = loan.principalRemaining;
    const newInterestEst = calculateInterest(newBasis, loan.durationDays, loan.interestRatePer10k30d);

    if (authToken) {
      setDecidingId(reqId);
      setFeedback(null);
      try {
        const res = await apiAdminDecideRenewal(authToken, client.id, reqId, {
          loanId: loan.id,
          approve,
          note: note || undefined,
          overdueConfirmed: Boolean(overdueConfirmed[reqId]),
          referenceDate,
        });
        onApplyServerResult?.(res.profile, res.auditEntry);
        setFeedback(
          approve
            ? `Renouvellement ${reqId} approuvé jusqu’au ${formatShortDate(newDueDate)}.`
            : `Renouvellement ${reqId} refusé.`
        );
      } catch (err) {
        setFeedback(
          err instanceof Error
            ? err.message
            : 'Erreur lors du traitement du renouvellement.'
        );
      } finally {
        setDecidingId(null);
      }
      return;
    }

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        accountStatus:
          approve && prev.accountStatus === 'SUSPENDU_RETARD' ? 'ACTIF' : prev.accountStatus,
        loans: prev.loans.map((l) => {
          if (l.id !== loan.id) return l;

          if (!approve) {
            return {
              ...l,
              renewalRequests: l.renewalRequests.map((r) =>
                r.id === reqId
                  ? { ...r, status: 'REFUSEE', adminNote: note || 'Renouvellement refusé.' }
                  : r
              ),
            };
          }

          const closedPeriods = l.interestPeriods.map((p) =>
            p.endDate !== null
              ? p
              : {
                  ...p,
                  endDate: referenceDate,
                  daysUsed: fin.currentPeriodDaysUsed,
                  interestAccrued: fin.accruedInterestCurrentPeriod,
                }
          );

          return {
            ...l,
            status: 'ACTIF',
            dueDate: newDueDate,
            renewalsCount: l.renewalsCount + 1,
            interestPaid: l.interestPaid + fin.interestRemaining,
            penaltyPaid: l.penaltyPaid + fin.penaltyRemaining,
            interestEstimatedAtStart: newInterestEst,
            interestPeriods: [
              ...closedPeriods,
              {
                id: `PER-REN-${Date.now()}`,
                startDate: referenceDate,
                endDate: null,
                capitalUsed: newBasis,
                daysUsed: 0,
                interestAccrued: 0,
                label: `Renouvellement (${formatFcfa(newBasis)} · ${l.durationDays} j)`,
              },
            ],
            renewalRequests: l.renewalRequests.map((r) =>
              r.id === reqId
                ? {
                    ...r,
                    status: 'ACCEPTEE',
                    adminNote:
                      note ||
                      `Renouvelé pour ${l.durationDays} jours sur principal restant de ${formatFcfa(newBasis)}.`,
                  }
                : r
            ),
          };
        }),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: approve
              ? `Renouvellement accepté (${loan.id})`
              : `Renouvellement refusé (${loan.id})`,
            message: approve
              ? `Votre prêt ${loan.id} est renouvelé pour ${loan.durationDays} jours jusqu’au ${formatShortDate(newDueDate)} sur le principal restant de ${formatFcfa(newBasis)}.`
              : note || 'Votre demande de renouvellement n’a pas été acceptée.',
            category: 'RENOUVELLEMENT',
            createdAt: `${referenceDate} 16:00`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'RENOUVELLEMENT',
        targetId: reqId,
        summary: approve
          ? `Renouvellement approuvé sur ${loan.id} (${formatFcfa(newBasis)})`
          : `Refus renouvellement ${reqId}`,
        details: approve
          ? `Nouvelle échéance : ${formatShortDate(newDueDate)} · Durée identique (${loan.durationDays} j). Intérêts calculés uniquement sur le capital restant.`
          : note || 'Refusé par l’administrateur.',
      }
    );

    setFeedback(
      approve
        ? `Renouvellement ${reqId} approuvé jusqu’au ${formatShortDate(newDueDate)}.`
        : `Renouvellement ${reqId} refusé.`
    );
  };

  const handlePartialDecision = async (
    client: ClientProfile,
    loan: Loan,
    propId: string,
    approve: boolean
  ) => {
    const note = (notes[propId] ?? '').trim();

    if (authToken) {
      setDecidingId(propId);
      setFeedback(null);
      try {
        const res = await apiAdminDecidePartialProposal(authToken, client.id, propId, {
          loanId: loan.id,
          approve,
          note: note || undefined,
          referenceDate,
        });
        onApplyServerResult?.(res.profile, res.auditEntry);
        setFeedback(`Proposition ${propId} ${approve ? 'acceptée' : 'refusée'}.`);
      } catch (err) {
        setFeedback(
          err instanceof Error
            ? err.message
            : 'Erreur lors du traitement de la proposition partielle.'
        );
      } finally {
        setDecidingId(null);
      }
      return;
    }

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        loans: prev.loans.map((l) =>
          l.id !== loan.id
            ? l
            : {
                ...l,
                partialProposals: l.partialProposals.map((p) =>
                  p.id === propId
                    ? {
                        ...p,
                        status: approve ? 'ACCEPTEE' : 'REFUSEE',
                        adminNote:
                          note ||
                          (approve
                            ? 'Accord donné : vous pouvez effectuer et déclarer le paiement Mobile Money.'
                            : 'Proposition non retenue.'),
                      }
                    : p
                ),
              }
        ),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: approve
              ? `Remboursement partiel autorisé (${loan.id})`
              : `Proposition partielle refusée (${loan.id})`,
            message: approve
              ? 'Votre proposition de remboursement partiel a été approuvée. Déclarez votre transfert Mobile Money dès qu’il est effectué.'
              : note || 'Votre proposition de remboursement partiel n’a pas été retenue.',
            category: 'PAIEMENT',
            createdAt: `${referenceDate} 15:40`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'REMBOURSEMENT',
        targetId: propId,
        summary: approve
          ? `Accord remboursement partiel (${propId})`
          : `Refus proposition partielle (${propId})`,
        details: note || `Prêt ${loan.id} · Client ${client.firstName} ${client.lastName}.`,
      }
    );

    setFeedback(`Proposition ${propId} ${approve ? 'acceptée' : 'refusée'}.`);
  };

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
          Gestion des renouvellements & remboursements partiels
        </h1>
        <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
          Un renouvellement porte uniquement sur le capital restant dû, conserve la durée initiale et n’efface jamais un retard non régularisé.
        </p>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#179A22]/35 bg-[#E2ECE4] px-4 py-3 text-xs font-semibold text-[#173F1E] dark:border-[#6EE779]/35 dark:bg-[#132919] dark:text-[#8CE9A8]">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Fermer
          </button>
        </div>
      )}

      {/* Renewals */}
      <div className={`p-5 sm:p-6 space-y-4 ${cardClass}`}>
        <div className="flex items-center gap-2 border-b border-[#C6D6CA] pb-3 dark:border-[#224129]">
          <RefreshCw className="h-4 w-4 text-[#173F1E] dark:text-[#8CE9A8]" />
          <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
            Demandes de renouvellement ({renewalQueue.length})
          </h2>
        </div>

        {renewalQueue.length === 0 ? (
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Aucune demande de renouvellement soumise.
          </p>
        ) : (
          <div className="space-y-4">
            {renewalQueue.map(({ client, loan, req }) => {
              const fin = computeLoanFinancials(loan, referenceDate);
              const isOverdue = loan.status === 'EN_RETARD' || fin.isOverdue;
              const isPending = req.status === 'EN_ATTENTE';

              return (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 space-y-3 dark:border-[#224129] dark:bg-[#0A180D]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ClientAvatar
                        key={client.id}
                        firstName={client.firstName}
                        lastName={client.lastName}
                        avatarUrl={client.avatarUrl}
                        avatarColor={client.avatarColor}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {client.firstName} {client.lastName} ·{' '}
                          <span className="font-mono text-xs text-[#173F1E] dark:text-[#8CE9A8]">
                            {loan.id} ({req.id})
                          </span>
                        </p>
                        <p className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          Base principal restant : {formatFcfa(loan.principalRemaining)} · Durée reconduite :{' '}
                          {loan.durationDays} j · Soumise le {formatShortDate(req.submittedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <LoanStatusDisplay status={loan.status} />
                      <span className="font-mono text-xs font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                        {req.status === 'EN_ATTENTE'
                          ? 'En attente'
                          : req.status === 'ACCEPTEE'
                            ? 'Approuvé'
                            : 'Refusé'}
                      </span>
                    </div>
                  </div>

                  {isPending && isOverdue && (
                    <div className="rounded-xl border border-[#B91C1C]/35 bg-[#F9E8E8] p-3 text-xs text-[#991B1B] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA]">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <p className="font-semibold">
                            Prêt actuellement en retard ({fin.daysPastDue} jour(s)) — Renouvellement bloqué sans régularisation préalable.
                          </p>
                          <p className="mt-0.5">
                            Intérêts échus : {formatFcfa(fin.interestRemaining)} · Pénalités dues :{' '}
                            {formatFcfa(fin.penaltyRemaining)} (Total à régulariser avant renouvellement :{' '}
                            <strong>{formatFcfa(fin.interestRemaining + fin.penaltyRemaining)}</strong>).
                          </p>
                          <label className="mt-2 inline-flex items-center gap-2 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(overdueConfirmed[req.id])}
                              onChange={(e) =>
                                setOverdueConfirmed((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 accent-[#173F1E]"
                            />
                            <span>
                              Confirmation administrative : intérêts échus et pénalités encaissés
                            </span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {isPending ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={notes[req.id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Note administrative (optionnelle pour validation, utile en cas de refus)..."
                        className="flex-1 min-w-[200px] rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                      />
                      <button
                        type="button"
                        disabled={decidingId === req.id}
                        onClick={() => handleRenewalDecision(client, loan, req.id, true)}
                        className="min-h-[36px] rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {decidingId === req.id ? 'Traitement...' : 'Approuver renouvellement'}
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === req.id}
                        onClick={() => handleRenewalDecision(client, loan, req.id, false)}
                        className="min-h-[36px] rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-60 dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Refuser
                      </button>
                    </div>
                  ) : (
                    req.adminNote && (
                      <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Décision : {req.adminNote}
                      </p>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Partial Repayment Proposals */}
      <div className={`p-5 sm:p-6 space-y-4 ${cardClass}`}>
        <div className="flex items-center gap-2 border-b border-[#C6D6CA] pb-3 dark:border-[#224129]">
          <Clock className="h-4 w-4 text-[#173F1E] dark:text-[#8CE9A8]" />
          <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
            Propositions de remboursement partiel ({partialQueue.length})
          </h2>
        </div>

        {partialQueue.length === 0 ? (
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Aucune proposition de remboursement partiel à examiner.
          </p>
        ) : (
          <div className="space-y-3">
            {partialQueue.map(({ client, loan, prop }) => (
              <div
                key={prop.id}
                className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 space-y-3 dark:border-[#224129] dark:bg-[#0A180D]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#152819] dark:text-[#ECF5EE]">
                      {client.firstName} {client.lastName} · {loan.id} ·{' '}
                      <span className="font-mono text-[#173F1E] dark:text-[#8CE9A8]">
                        {formatFcfa(prop.proposedAmount)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[#4B604F] dark:text-[#A8C2AE]">
                      Motif client : {prop.reason} (soumis le {formatShortDate(prop.submittedAt)})
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    {prop.status === 'EN_ATTENTE'
                      ? 'En attente'
                      : prop.status === 'ACCEPTEE'
                        ? 'Accord donné'
                        : 'Refusée'}
                  </span>
                </div>

                {prop.status === 'EN_ATTENTE' ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={notes[prop.id] ?? ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [prop.id]: e.target.value }))
                      }
                      placeholder="Message pour le client..."
                      className="flex-1 min-w-[200px] rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                    />
                    <button
                      type="button"
                      disabled={decidingId === prop.id}
                      onClick={() => handlePartialDecision(client, loan, prop.id, true)}
                      className="min-h-[36px] rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                    >
                      {decidingId === prop.id ? 'Traitement...' : 'Donner accord'}
                    </button>
                    <button
                      type="button"
                      disabled={decidingId === prop.id}
                      onClick={() => handlePartialDecision(client, loan, prop.id, false)}
                      className="min-h-[36px] rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-60 dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer"
                    >
                      Refuser
                    </button>
                  </div>
                ) : (
                  prop.adminNote && (
                    <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Note : {prop.adminNote}
                    </p>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
