import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  FileUp,
  History,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  PlusCircle,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import type {
  ClientProfile,
  IdentityDocument,
  Loan,
  LoanRequest,
  RepaymentDeclaration,
} from '../../types/sopra';
import {
  apiDeclareRepayment,
  apiSubmitLoanRequest,
  apiUploadClientFile,
} from '../../lib/apiClient';
import {
  addCalendarDays,
  calculateInterest,
  computeLoanFinancials,
  formatFcfa,
  formatShortDate,
  getTodayIsoYaounde,
  getTrustTierForCount,
  simulatePaymentAllocation,
  SOPRA_FINANCE_PARAMS,
  TRUST_TIERS,
} from '../../lib/financeEngine';
import { DEMO_SCENARIOS, PROTOTYPE_TODAY } from '../../data/mockClientData';
import { SOPRA_LOGO_PATH } from '../PublicSite';
import { ThemeToggle } from '../ThemeToggle';
import { ClientAvatar } from '../ClientAvatar';
import { FilePreviewModal, type PreviewFileTarget } from '../FilePreviewModal';
import {
  AccountStatusDisplay,
  LoanStatusDisplay,
  RepaymentStatusDisplay,
  RequestStatusDisplay,
  VerificationStatusDisplay,
} from '../StatusText';
import { ClientLoansView } from './ClientLoansView';

export type ClientTab =
  | 'dashboard'
  | 'new-request'
  | 'requests'
  | 'loans'
  | 'history'
  | 'notifications'
  | 'profile';

interface ClientPortalProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  authToken: string | null;
  profile: ClientProfile;
  allAvailableProfiles: { id: string; label: string }[];
  activeScenarioId: string;
  initialPrefill?: { amount?: number; duration?: number };
  allowSimulation?: boolean;
  onSwitchScenario: (id: string) => void;
  onUpdateProfile: (updater: (prev: ClientProfile) => ClientProfile) => void;
  onReplaceProfile?: (nextProfile: ClientProfile) => void;
  onBackToPublicSite: () => void;
  onLogout: () => void;
  onReturnToAdmin?: () => void;
}

export function ClientPortal({
  theme,
  onToggleTheme,
  authToken,
  profile,
  allAvailableProfiles,
  activeScenarioId,
  initialPrefill,
  allowSimulation = true,
  onSwitchScenario,
  onUpdateProfile,
  onReplaceProfile,
  onBackToPublicSite,
  onLogout,
  onReturnToAdmin,
}: ClientPortalProps) {
  const isSeededDemoProfile = useMemo(
    () => DEMO_SCENARIOS.some((s) => s.profile.id === profile.id),
    [profile.id]
  );
  const defaultRefDate = isSeededDemoProfile ? PROTOTYPE_TODAY : getTodayIsoYaounde();

  const [activeTab, setActiveTab] = useState<ClientTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [referenceDate, setReferenceDate] = useState(defaultRefDate);

  useEffect(() => {
    setReferenceDate(defaultRefDate);
  }, [defaultRefDate]);

  // New loan request form state
  const [reqAmount, setReqAmount] = useState(() =>
    Math.min(initialPrefill?.amount ?? 20000, profile.borrowingCeiling)
  );
  const [reqDuration, setReqDuration] = useState<number>(initialPrefill?.duration ?? 30);
  const [reqPurpose, setReqPurpose] = useState('');
  const [reqDetailedNeed, setReqDetailedNeed] = useState('');
  const [reqSource, setReqSource] = useState('');
  const [reqPlan, setReqPlan] = useState('');
  const [reqDesiredDate, setReqDesiredDate] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<
    'ALL' | 'CONFIRME' | 'EN_ATTENTE_VERIFICATION' | 'REJETE'
  >('ALL');

  // Notifications filter
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'UNREAD'>('ALL');

  // Sensitive change request state
  const [changeField, setChangeField] = useState<'TELEPHONE' | 'DOCUMENT_IDENTITE'>('TELEPHONE');
  const [changeValue, setChangeValue] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [changeFeedback, setChangeFeedback] = useState<string | null>(null);

  // KYC document upload & preview state
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(null);
  const [newDocType, setNewDocType] = useState<IdentityDocument['type']>('CNI');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newDocUploading, setNewDocUploading] = useState(false);
  const [newDocFeedback, setNewDocFeedback] = useState<string | null>(null);
  const [newDocError, setNewDocError] = useState<string | null>(null);

  const activeLoan = useMemo(
    () => profile.loans.find((l) => l.status !== 'REMBOURSE') ?? null,
    [profile.loans]
  );

  const activeFinancials = useMemo(
    () => (activeLoan ? computeLoanFinancials(activeLoan, referenceDate) : null),
    [activeLoan, referenceDate]
  );

  const pendingRequest = useMemo(
    () =>
      profile.loanRequests.find((r) =>
        [
          'EN_ATTENTE',
          'EN_COURS_EXAMEN',
          'INFOS_COMPLEMENTAIRES',
          'EN_ATTENTE_CONFIRMATION_CONDITIONS',
          'EN_ATTENTE_DECAISSEMENT',
        ].includes(r.status)
      ) ?? null,
    [profile.loanRequests]
  );

  const unreadCount = profile.notifications.filter((n) => !n.read).length;

  const canSubmitNewLoan =
    profile.accountStatus === 'ACTIF' &&
    profile.verificationStatus === 'VERIFIE' &&
    !activeLoan &&
    !pendingRequest;

  const allRepayments = useMemo(
    () =>
      profile.loans
        .flatMap((loan) =>
          loan.repayments.map((r) => ({
            ...r,
            loanPrincipal: loan.principalInitial,
          }))
        )
        .sort((a, b) => b.declaredAt.localeCompare(a.declaredAt)),
    [profile.loans]
  );

  const filteredRepayments = allRepayments.filter((r) =>
    historyFilter === 'ALL' ? true : r.status === historyFilter
  );

  const simReqInterest = calculateInterest(reqAmount, reqDuration);
  const simReqTotal = reqAmount + simReqInterest;
  const simReqDueDate = addCalendarDays(referenceDate, reqDuration);

  // Handlers
  const handleCreateLoanRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError(null);
    if (!canSubmitNewLoan) {
      setReqError('Votre compte ne remplit pas les conditions d’éligibilité actuelles.');
      return;
    }
    if (reqAmount < SOPRA_FINANCE_PARAMS.minLoanAmount || reqAmount > profile.borrowingCeiling) {
      setReqError(
        `Le montant doit être compris entre ${formatFcfa(SOPRA_FINANCE_PARAMS.minLoanAmount)} et ${formatFcfa(profile.borrowingCeiling)}.`
      );
      return;
    }
    if (!reqPurpose.trim() || !reqDetailedNeed.trim() || !reqSource.trim() || !reqPlan.trim()) {
      setReqError(
        'Veuillez renseigner le motif, le besoin détaillé, la source et le plan de remboursement.'
      );
      return;
    }

    if (!authToken) {
      setReqError('Session expirée. Veuillez vous reconnecter.');
      return;
    }

    setReqSubmitting(true);
    try {
      const res = await apiSubmitLoanRequest(authToken, {
        requestedAmount: Math.round(reqAmount),
        requestedDurationDays: reqDuration,
        purpose: reqPurpose.trim(),
        detailedNeed: reqDetailedNeed.trim(),
        repaymentSource: reqSource.trim(),
        repaymentPlan: reqPlan.trim(),
        desiredDisbursementDate: reqDesiredDate || undefined,
        referenceDate,
        clientCode: onReturnToAdmin ? profile.id : undefined,
      });

      onReplaceProfile?.(res.profile);
      setReqPurpose('');
      setReqDetailedNeed('');
      setReqSource('');
      setReqPlan('');
      setReqDesiredDate('');
      setActiveTab('requests');
    } catch (err) {
      setReqError(
        err instanceof Error ? err.message : 'Erreur lors de la soumission de votre demande.'
      );
    } finally {
      setReqSubmitting(false);
    }
  };

  const handleAcceptFinalOffer = (requestId: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      loanRequests: prev.loanRequests.map((r) =>
        r.id === requestId ? { ...r, status: 'EN_ATTENTE_DECAISSEMENT' } : r
      ),
      notifications: [
        {
          id: `NOTIF-${Date.now()}`,
          title: 'Conditions définitives acceptées',
          message: `Vous avez accepté les conditions de la demande ${requestId}. L’administration va procéder au transfert Mobile Money.`,
          category: 'DEMANDE',
          createdAt: `${referenceDate} 10:15`,
          read: false,
        },
        ...prev.notifications,
      ],
    }));
  };

  const handleCancelRequest = (requestId: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      loanRequests: prev.loanRequests.map((r) =>
        r.id === requestId ? { ...r, status: 'ANNULEE' } : r
      ),
    }));
  };

  // Prototype helper: allow testing request -> active loan transition
  const handleSimulateDisbursement = (request: LoanRequest) => {
    const amount = request.finalOffer?.approvedAmount ?? request.requestedAmount;
    const duration = request.finalOffer?.approvedDurationDays ?? request.requestedDurationDays;
    const estInterest = calculateInterest(amount, duration);
    const dueDate = addCalendarDays(referenceDate, duration);

    const newLoan: Loan = {
      id: `PRET-2026-${Math.floor(200 + Math.random() * 799)}`,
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

    onUpdateProfile((prev) => ({
      ...prev,
      loanRequests: prev.loanRequests.map((r) =>
        r.id === request.id
          ? {
              ...r,
              status: 'ACCEPTEE',
              decisionDate: referenceDate,
              decisionNote: 'Décaissement simulé confirmé (test maquette).',
              finalOffer: r.finalOffer ?? {
                approvedAmount: amount,
                approvedDurationDays: duration,
                estimatedInterest: estInterest,
                totalAtMaturity: amount + estInterest,
                estimatedDueDate: dueDate,
                ratePer10k30d: SOPRA_FINANCE_PARAMS.ratePer10000For30Days,
              },
            }
          : r
      ),
      loans: [newLoan, ...prev.loans],
      notifications: [
        {
          id: `NOTIF-${Date.now()}`,
          title: `Décaissement confirmé (${newLoan.id})`,
          message: `Le transfert de ${formatFcfa(amount)} a été confirmé. Échéance fixée au ${formatShortDate(dueDate)}.`,
          category: 'DECAISSEMENT',
          createdAt: `${referenceDate} 11:00`,
          read: false,
        },
        ...prev.notifications,
      ],
    }));

    setActiveTab('loans');
  };

  const handleDeclareRepayment = async (
    loanId: string,
    declaration: Omit<RepaymentDeclaration, 'id' | 'declaredAt' | 'status'>
  ): Promise<string | null> => {
    if (!authToken) {
      return 'Session expirée. Veuillez vous reconnecter.';
    }

    try {
      const res = await apiDeclareRepayment(authToken, loanId, {
        amount: declaration.amount,
        operator: declaration.operator,
        senderPhone: declaration.senderPhone,
        transactionRef: declaration.transactionRef,
        transferDateTime: declaration.transferDateTime,
        proofFileName: declaration.proofFileName,
        proofFileId: declaration.proofFileId,
        comment: declaration.comment,
        referenceDate,
        clientCode: onReturnToAdmin ? profile.id : undefined,
      });
      onReplaceProfile?.(res.profile);
      return null;
    } catch (err) {
      return err instanceof Error
        ? err.message
        : 'Impossible d’enregistrer cette déclaration de paiement.';
    }
  };

  const handleSimulateAdminConfirmPayment = (loanId: string, declarationId: string) => {
    onUpdateProfile((prev) => {
      let loanClosed = false;
      const updatedLoans = prev.loans.map((loan) => {
        if (loan.id !== loanId) return loan;
        const targetRep = loan.repayments.find((r) => r.id === declarationId);
        if (!targetRep || targetRep.status !== 'EN_ATTENTE_VERIFICATION') return loan;

        const fin = computeLoanFinancials(loan, referenceDate);
        const allocation = simulatePaymentAllocation({
          amount: targetRep.amount,
          isOverdue: fin.isOverdue,
          penaltyDue: fin.penaltyRemaining,
          principalDue: fin.principalRemaining,
          interestDue: fin.interestRemaining,
        });

        const newPrincipalRemaining = Math.max(0, loan.principalRemaining - allocation.principal);
        const newInterestPaid = loan.interestPaid + allocation.interest;
        const newPenaltyPaid = loan.penaltyPaid + allocation.penalty;

        const closedPeriods = loan.interestPeriods.map((p) => {
          if (p.endDate !== null) return p;
          return {
            ...p,
            endDate: referenceDate,
            daysUsed: fin.currentPeriodDaysUsed,
            interestAccrued: fin.accruedInterestCurrentPeriod,
          };
        });

        const totalAccruedAfterClose = closedPeriods.reduce(
          (sum, p) => sum + p.interestAccrued,
          0
        );
        const remainingInterestAfterPay = Math.max(0, totalAccruedAfterClose - newInterestPaid);
        const remainingPenaltyAfterPay = Math.max(0, fin.penaltyGenerated - newPenaltyPaid);

        const isFullySettled =
          newPrincipalRemaining === 0 &&
          remainingInterestAfterPay === 0 &&
          remainingPenaltyAfterPay === 0;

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

        if (isFullySettled) {
          loanClosed = true;
        }

        return {
          ...loan,
          principalRemaining: newPrincipalRemaining,
          interestPaid: newInterestPaid,
          penaltyPaid: newPenaltyPaid,
          status: isFullySettled ? ('REMBOURSE' as const) : loan.status,
          closedAt: isFullySettled ? referenceDate : undefined,
          interestPeriods: nextPeriods,
          repayments: loan.repayments.map((r) =>
            r.id === declarationId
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

      const nextRepaidCount = loanClosed ? prev.repaidLoansCount + 1 : prev.repaidLoansCount;
      const nextTier = getTrustTierForCount(nextRepaidCount);

      return {
        ...prev,
        repaidLoansCount: nextRepaidCount,
        trustLevelLabel: nextTier.label,
        borrowingCeiling: nextTier.ceilingFcfa,
        accountStatus:
          loanClosed && prev.accountStatus === 'SUSPENDU_RETARD' ? 'ACTIF' : prev.accountStatus,
        loans: updatedLoans,
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: loanClosed
              ? `Prêt ${loanId} entièrement soldé`
              : `Paiement confirmé sur ${loanId}`,
            message: loanClosed
              ? `Votre prêt est clôturé. Votre plafond de confiance est désormais de ${formatFcfa(nextTier.ceilingFcfa)}.`
              : 'Le paiement a été confirmé : la période d’intérêts précédente a été arrêtée à la date de confirmation (Option A).',
            category: loanClosed ? 'PLAFOND' : 'PAIEMENT',
            createdAt: `${referenceDate} 15:00`,
            read: false,
          },
          ...prev.notifications,
        ],
      };
    });
  };

  const handleSubmitPartialProposal = (loanId: string, amount: number, reason: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      loans: prev.loans.map((l) =>
        l.id === loanId
          ? {
              ...l,
              partialProposals: [
                {
                  id: `PROP-${Date.now()}`,
                  loanId,
                  proposedAmount: amount,
                  reason,
                  submittedAt: referenceDate,
                  status: 'EN_ATTENTE',
                },
                ...l.partialProposals,
              ],
            }
          : l
      ),
    }));
  };

  const handleSubmitRenewalRequest = (loanId: string) => {
    const target = profile.loans.find((l) => l.id === loanId);
    if (!target) return;
    const fin = computeLoanFinancials(target, referenceDate);

    onUpdateProfile((prev) => ({
      ...prev,
      loans: prev.loans.map((l) =>
        l.id === loanId
          ? {
              ...l,
              renewalRequests: [
                {
                  id: `REN-${Date.now()}`,
                  loanId,
                  principalBasis: l.principalRemaining,
                  durationDays: l.durationDays,
                  interestsDueToPay: fin.interestRemaining,
                  penaltiesDueToPay: fin.penaltyRemaining,
                  submittedAt: referenceDate,
                  status: 'EN_ATTENTE',
                },
                ...l.renewalRequests,
              ],
            }
          : l
      ),
      notifications: [
        {
          id: `NOTIF-${Date.now()}`,
          title: `Demande de renouvellement (${loanId})`,
          message: `Votre demande de renouvellement basée sur le principal restant de ${formatFcfa(target.principalRemaining)} a été transmise.`,
          category: 'RENOUVELLEMENT',
          createdAt: `${referenceDate} 15:10`,
          read: false,
        },
        ...prev.notifications,
      ],
    }));
  };

  const handleSensitiveChangeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setChangeFeedback(null);
    if (!changeValue.trim() || !changeReason.trim()) {
      setChangeFeedback('Veuillez préciser la nouvelle information et le motif de la demande.');
      return;
    }
    onUpdateProfile((prev) => ({
      ...prev,
      sensitiveChangeRequests: [
        {
          id: `MOD-${Date.now()}`,
          field: changeField,
          requestedValue: changeValue.trim(),
          reason: changeReason.trim(),
          submittedAt: referenceDate,
          status: 'EN_ATTENTE',
        },
        ...prev.sensitiveChangeRequests,
      ],
    }));
    setChangeValue('');
    setChangeReason('');
    setChangeFeedback(
      'Demande de modification enregistrée. Elle sera vérifiée et validée par l’administration.'
    );
  };

  const handleUploadNewKycDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNewDocError(null);
    setNewDocFeedback(null);

    if (!authToken) {
      setNewDocError('Session expirée. Reconnectez-vous pour transmettre une pièce.');
      return;
    }

    setNewDocUploading(true);
    try {
      const uploaded = await apiUploadClientFile(authToken, file, 'KYC_DOCUMENT');
      const newDoc: IdentityDocument = {
        id: `DOC-${Date.now()}`,
        type: newDocType,
        documentNumber: newDocNumber.trim() || 'JUSTIF-MAJ',
        fileName: uploaded.originalName,
        fileId: uploaded.fileId,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        uploadedAt: referenceDate,
        status: 'EN_ATTENTE',
      };

      onUpdateProfile((prev) => ({
        ...prev,
        verificationStatus:
          prev.verificationStatus === 'DOCUMENTS_COMPLEMENTAIRES' ||
          prev.verificationStatus === 'REFUSE'
            ? 'EN_ATTENTE'
            : prev.verificationStatus,
        documents: [newDoc, ...prev.documents],
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: 'Nouvelle pièce justificative transmise',
            message: `Le fichier ${uploaded.originalName} a été ajouté à votre dossier KYC pour vérification.`,
            category: 'IDENTITE',
            createdAt: `${referenceDate} 15:20`,
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      setNewDocNumber('');
      setNewDocFeedback(
        `Pièce ${uploaded.originalName} enregistrée et transmise pour validation administrative.`
      );
    } catch (err) {
      setNewDocError(
        err instanceof Error ? err.message : 'Impossible de téléverser la pièce justificative.'
      );
    } finally {
      setNewDocUploading(false);
    }
  };

  const navItems: { id: ClientTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] =
    [
      { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
      { id: 'new-request', label: 'Nouvelle demande', icon: PlusCircle },
      { id: 'requests', label: 'Mes demandes', icon: FileText },
      { id: 'loans', label: 'Mes prêts', icon: CreditCard },
      { id: 'history', label: 'Historique', icon: History },
      { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
      { id: 'profile', label: 'Profil & KYC', icon: User },
    ];

  const currentTabTitle = navItems.find((n) => n.id === activeTab)?.label ?? 'Tableau de bord';

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';
  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 text-sm text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:placeholder:text-[#A8C2AE]/50 dark:focus:border-[#8CE9A8]';

  return (
    <div className="flex min-h-screen bg-[#DFE9E1] text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors">
      {/* Desktop Sidebar (260px) — Deep SOPRA Forest to eliminate bright white glare */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#224A29] lg:bg-[#123017] lg:text-[#E5F2E8] dark:lg:border-[#1E3B25] dark:lg:bg-[#0B190E]">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#224A29] px-5 dark:border-[#1E3B25]">
          <img
            src={SOPRA_LOGO_PATH}
            alt="Logo SOPRA"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-xl object-cover border border-white/20 dark:border-[#224129]"
          />
          <span className="font-display text-base font-extrabold text-[#DCFBE6] dark:text-[#B5F4C8]">
            SOPRA
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-2xl px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#B5F4C8] text-[#0E2B13] font-semibold dark:bg-[#B5F4C8] dark:text-[#071109]'
                    : 'text-[#C2DEC8] hover:bg-[#1B4222] hover:text-white dark:text-[#A8C2AE] dark:hover:bg-[#132919] dark:hover:text-[#ECF5EE]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      isActive
                        ? 'text-[#0E2B13] dark:text-[#071109]'
                        : 'text-[#FFD11A] dark:text-[#8CE9A8]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#224A29] p-3 space-y-1 dark:border-[#1E3B25]">
          <button
            type="button"
            onClick={onBackToPublicSite}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[#C2DEC8] hover:bg-[#1B4222] hover:text-white dark:text-[#A8C2AE] dark:hover:bg-[#132919] dark:hover:text-[#ECF5EE] cursor-pointer"
          >
            <Home className="h-4 w-4 shrink-0" />
            <span>Site public SOPRA</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#3A161A] dark:text-[#F87171] dark:hover:bg-[#2B1215] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Bar */}
        <header className="sticky top-0 z-30 border-b border-[#C6D6CA] bg-[#EAF1EC]/95 backdrop-blur-md dark:border-[#1E3B25] dark:bg-[#0C1B10]/95">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Ouvrir la navigation client"
                className="inline-flex lg:hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Espace client <span aria-hidden="true">/</span>{' '}
                  <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    {currentTabTitle}
                  </span>
                </p>
                <p className="truncate font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                  {profile.firstName} {profile.lastName} · {profile.id}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="surface" />
              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                aria-label="Voir les notifications"
                className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-2.5 text-[#152819] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="ml-1 font-mono text-xs font-bold text-[#173F1E] dark:text-[#FFD11A]">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab(activeLoan ? 'loans' : 'new-request')}
                className="hidden sm:inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#F5A600] px-4 py-1.5 text-xs font-bold text-[#152819] whitespace-nowrap shrink-0 hover:bg-[#FFD11A] cursor-pointer"
              >
                {activeLoan ? 'Gérer mon prêt' : 'Demander un prêt'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                title={`${profile.firstName} ${profile.lastName} — Mon profil`}
                aria-label={`Profil de ${profile.firstName} ${profile.lastName}`}
                className="inline-flex items-center justify-center rounded-full ring-2 ring-[#C6D6CA] transition-all hover:ring-[#173F1E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F1E] dark:ring-[#224129] dark:hover:ring-[#8CE9A8] cursor-pointer shrink-0"
              >
                <ClientAvatar
                  key={profile.id}
                  firstName={profile.firstName}
                  lastName={profile.lastName}
                  avatarUrl={profile.avatarUrl}
                  avatarColor={profile.avatarColor}
                  size="sm"
                />
              </button>
            </div>
          </div>

          {/* Prototype Test Toolbar (only shown in multi-profile preview or admin inspection) */}
          {(allAvailableProfiles.length > 1 || onReturnToAdmin) && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#C6D6CA] bg-[#D6E2D9] px-4 py-2 text-xs sm:px-6 dark:border-[#1E3B25] dark:bg-[#08150B]">
              <div className="flex flex-wrap items-center gap-2">
                {allAvailableProfiles.length > 1 && (
                  <>
                    <label
                      htmlFor="demo-scenario"
                      className="font-semibold text-[#173F1E] dark:text-[#8CE9A8]"
                    >
                      {onReturnToAdmin ? 'Dossier inspecté :' : 'Profil maquette :'}
                    </label>
                    <select
                      id="demo-scenario"
                      value={activeScenarioId}
                      onChange={(e) => {
                        onSwitchScenario(e.target.value);
                        setReferenceDate(defaultRefDate);
                        setActiveTab('dashboard');
                      }}
                      className="rounded-lg border border-[#BCCDC0] bg-[#F5F8F6] px-2.5 py-1 text-xs font-medium text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                    >
                      {allAvailableProfiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label htmlFor="sim-ref-date" className="font-medium text-[#3C5140] dark:text-[#A8C2AE]">
                  Date de référence :
                </label>
                <input
                  id="sim-ref-date"
                  type="date"
                  value={referenceDate}
                  onChange={(e) => setReferenceDate(e.target.value || defaultRefDate)}
                  className="rounded-lg border border-[#BCCDC0] bg-[#F5F8F6] px-2 py-1 font-mono text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                />
                {onReturnToAdmin && (
                  <button
                    type="button"
                    onClick={onReturnToAdmin}
                    className="inline-flex min-h-[28px] items-center rounded-full bg-[#173F1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Revenir à l’administration
                  </button>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#123017] text-[#E5F2E8] dark:bg-[#0B190E]">
              <div className="flex h-16 items-center justify-between border-b border-[#224A29] px-4 dark:border-[#1E3B25]">
                <span className="font-display text-base font-extrabold text-[#DCFBE6] dark:text-[#B5F4C8]">
                  SOPRA Client
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-2 text-[#C2DEC8] dark:text-[#A8C2AE]"
                  aria-label="Fermer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 p-3">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-2xl px-3.5 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-[#B5F4C8] text-[#0E2B13] font-semibold dark:bg-[#B5F4C8] dark:text-[#071109]'
                          : 'text-[#C2DEC8] hover:bg-[#1B4222] dark:text-[#ECF5EE]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="font-mono text-xs font-bold">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="border-t border-[#224A29] p-3 space-y-1 dark:border-[#1E3B25]">
                <button
                  type="button"
                  onClick={onBackToPublicSite}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl px-3 text-sm font-medium text-[#C2DEC8] dark:text-[#A8C2AE]"
                >
                  <Home className="h-4 w-4" /> Site public
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl px-3 text-sm font-medium text-[#FCA5A5] dark:text-[#F87171]"
                >
                  <LogOut className="h-4 w-4" /> Déconnexion
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {/* TAB: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <motion.div
              key="tab-dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-6"
            >
              {/* Contextual Alerts */}
              {profile.verificationStatus !== 'VERIFIE' && (
                <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-[#B45309]/30 bg-[#F7EFE0] p-5 dark:border-[#FBBF24]/30 dark:bg-[#231907]">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309] dark:text-[#FBBF24]" />
                    <div>
                      <p className="font-display text-sm font-bold text-[#92400E] dark:text-[#FDE68A]">
                        Vérification d’identité requise avant votre premier prêt
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#78350F] dark:text-[#FCD34D]/85">
                        {profile.verificationNote ||
                          'Vos documents sont en attente d’examen par l’administration SOPRA. Vous pourrez soumettre une demande de prêt dès validation.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="min-h-[38px] rounded-full border border-[#B45309]/40 bg-[#FAF5EB] px-4 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] dark:border-[#FBBF24]/40 dark:bg-[#151005] dark:text-[#FDE68A] cursor-pointer"
                  >
                    Voir mon dossier KYC
                  </button>
                </div>
              )}

              {activeFinancials?.isOverdue && (
                <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-[#B91C1C]/30 bg-[#F9E8E8] p-5 dark:border-[#F87171]/30 dark:bg-[#260D10]">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C] dark:text-[#F87171]" />
                    <div>
                      <p className="font-display text-sm font-bold text-[#991B1B] dark:text-[#FECACA]">
                        Retard de remboursement ({activeFinancials.daysPastDue} jours) — Nouvelles
                        demandes suspendues
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#7F1D1D] dark:text-[#FCA5A5]">
                        {activeFinancials.inGracePeriod
                          ? `Vous êtes dans la période de grâce de 3 jours calendaires (${activeFinancials.daysPastDue}/3). Régularisez avant l’application des pénalités hebdomadaires de 500 FCFA.`
                          : `Pénalités accumulées : ${formatFcfa(activeFinancials.penaltyRemaining)} (${activeFinancials.completedLateWeeks} semaine(s) complète(s) après grâce). Votre compte reste accessible pour déclarer un remboursement.`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('loans')}
                    className="min-h-[38px] rounded-full bg-[#B91C1C] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#991B1B] cursor-pointer"
                  >
                    Régulariser maintenant
                  </button>
                </div>
              )}

              {/* Identity & Trust Summary Strip */}
              <div className={`grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4 ${cardClass}`}>
                <div>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Client & statut</p>
                  <p className="mt-1 font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                    {profile.firstName} {profile.lastName}
                  </p>
                  <div className="mt-1">
                    <AccountStatusDisplay status={profile.accountStatus} />
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Vérification d’identité
                  </p>
                  <p className="mt-1 font-mono text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    {profile.id}
                  </p>
                  <div className="mt-1.5">
                    <VerificationStatusDisplay status={profile.verificationStatus} />
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Confiance & plafond</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#173F1E] dark:text-[#B5F4C8]">
                    {formatFcfa(profile.borrowingCeiling)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    {profile.trustLevelLabel}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Historique des prêts</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
                    {profile.repaidLoansCount} soldé(s) · {activeLoan ? '1 actif' : '0 actif'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Règle : 1 prêt actif max
                  </p>
                </div>
              </div>

              {/* Financial Situation Panel */}
              <div className={`p-5 sm:p-6 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Situation financière personnelle
                    </h2>
                    <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Décompte au {formatShortDate(referenceDate)} — Principal, intérêts et
                      pénalités présentés séparément
                    </p>
                  </div>
                  {activeLoan && <LoanStatusDisplay status={activeLoan.status} />}
                </div>

                {activeLoan && activeFinancials ? (
                  <>
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                        <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
                          Principal restant dû
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
                          {formatFcfa(activeFinancials.principalRemaining)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                        <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
                          Intérêts restants à date
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#173F1E] dark:text-[#8CE9A8]">
                          {formatFcfa(activeFinancials.interestRemaining)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                        <p className="text-xs font-medium text-[#4B604F] dark:text-[#A8C2AE]">
                          Pénalités éventuelles
                        </p>
                        <p
                          className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                            activeFinancials.penaltyRemaining > 0
                              ? 'text-[#B91C1C] dark:text-[#F87171]'
                              : 'text-[#152819] dark:text-[#ECF5EE]'
                          }`}
                        >
                          {formatFcfa(activeFinancials.penaltyRemaining)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#173F1E] p-4 text-white dark:bg-[#133519]">
                        <p className="text-xs text-white/80">Total restant à payer</p>
                        <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#FFD11A]">
                          {formatFcfa(activeFinancials.totalDueToday)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/75">
                          Échéance : {formatShortDate(activeLoan.dueDate)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#C6D6CA] pt-4 dark:border-[#224129]">
                      <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Prêt{' '}
                        <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                          {activeLoan.id}
                        </span>{' '}
                        ·{' '}
                        {activeFinancials.isOverdue
                          ? `${activeFinancials.daysPastDue} jour(s) de retard`
                          : `${activeFinancials.daysRemaining} jour(s) avant échéance`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('loans')}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        <span>Détails & déclaration de paiement</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-5 dark:border-[#224129] dark:bg-[#0A180D]">
                    <div>
                      <p className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                        Aucune dette en cours — 0 FCFA restant dû
                      </p>
                      <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        {pendingRequest
                          ? `Vous avez une demande en cours (${pendingRequest.id}). Consultez son avancement dans « Mes demandes ».`
                          : profile.verificationStatus === 'VERIFIE'
                            ? `Votre compte est éligible jusqu’à ${formatFcfa(profile.borrowingCeiling)}.`
                            : 'Votre dossier d’identité doit d’abord être validé avant de solliciter un prêt.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab(pendingRequest ? 'requests' : 'new-request')}
                      className="min-h-[40px] rounded-full bg-[#F5A600] px-5 py-2 text-xs font-bold text-[#152819] hover:bg-[#FFD11A] cursor-pointer"
                    >
                      {pendingRequest ? 'Suivre ma demande' : 'Nouvelle demande de prêt'}
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <div>
                <h2 className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Actions rapides
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      tab: 'new-request' as const,
                      title: 'Faire une demande de prêt',
                      desc: 'Simuler votre besoin et soumettre un dossier.',
                    },
                    {
                      tab: 'loans' as const,
                      title: 'Déclarer un remboursement',
                      desc: 'Enregistrer un transfert Orange Money ou MTN MoMo.',
                    },
                    {
                      tab: 'requests' as const,
                      title: 'Suivre mes demandes',
                      desc: 'Consulter les décisions et confirmer les conditions.',
                    },
                    {
                      tab: 'history' as const,
                      title: 'Historique des paiements',
                      desc: 'Voir les paiements confirmés et leur imputation.',
                    },
                    {
                      tab: 'notifications' as const,
                      title: 'Centre de notifications',
                      desc: `${unreadCount} message(s) non lu(s).`,
                    },
                    {
                      tab: 'profile' as const,
                      title: 'Profil & paliers de confiance',
                      desc: 'Documents d’identité et évolution de votre plafond.',
                    },
                  ].map((qa) => (
                    <button
                      key={qa.tab}
                      type="button"
                      onClick={() => setActiveTab(qa.tab)}
                      className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-5 text-left transition-all hover:-translate-y-0.5 hover:border-[#173F1E] hover:bg-[#E7F0E9] dark:border-[#224129] dark:bg-[#0F2114] dark:hover:border-[#8CE9A8] cursor-pointer"
                    >
                      <p className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                        {qa.title}
                      </p>
                      <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">{qa.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB: NEW LOAN REQUEST */}
          {activeTab === 'new-request' && (
            <motion.div
              key="tab-new-request"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-6"
            >
              <div>
                <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Nouvelle demande de prêt en ligne
                </h1>
                <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Plafond personnel actuel :{' '}
                  <span className="font-mono font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                    {formatFcfa(profile.borrowingCeiling)}
                  </span>{' '}
                  ({profile.trustLevelLabel})
                </p>
              </div>

              {!canSubmitNewLoan ? (
                <div className={`p-6 space-y-3 ${cardClass}`}>
                  <p className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Soumission temporairement bloquée
                  </p>
                  <ul className="space-y-2 text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                    {profile.verificationStatus !== 'VERIFIE' && (
                      <li className="flex items-center gap-2 text-[#B45309] dark:text-[#FBBF24]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>Votre identité doit être vérifiée avant toute première demande.</span>
                      </li>
                    )}
                    {profile.accountStatus === 'SUSPENDU_RETARD' && (
                      <li className="flex items-center gap-2 text-[#B91C1C] dark:text-[#F87171]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          Compte suspendu suite à un retard : régularisez votre prêt en cours avant
                          réévaluation.
                        </span>
                      </li>
                    )}
                    {activeLoan && (
                      <li className="flex items-center gap-2 text-[#173F1E] dark:text-[#8CE9A8]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          Un seul prêt actif est autorisé à la fois (prêt en cours : {activeLoan.id}
                          ).
                        </span>
                      </li>
                    )}
                    {pendingRequest && (
                      <li className="flex items-center gap-2 text-[#173F1E] dark:text-[#8CE9A8]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          Vous avez déjà une demande en cours de traitement ({pendingRequest.id}).
                        </span>
                      </li>
                    )}
                  </ul>
                  <div className="pt-2 flex gap-3">
                    {activeLoan && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('loans')}
                        className="min-h-[40px] rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        Voir mon prêt en cours
                      </button>
                    )}
                    {pendingRequest && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('requests')}
                        className="min-h-[40px] rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        Consulter ma demande en cours
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleCreateLoanRequest}
                    className={`space-y-4 p-6 lg:col-span-7 ${cardClass}`}
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="req-amt"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Montant souhaité (max {formatFcfa(profile.borrowingCeiling)}) *
                        </label>
                        <input
                          id="req-amt"
                          type="number"
                          min={SOPRA_FINANCE_PARAMS.minLoanAmount}
                          max={profile.borrowingCeiling}
                          step={500}
                          value={reqAmount}
                          onChange={(e) => setReqAmount(Number(e.target.value))}
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="req-dur"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Durée souhaitée *
                        </label>
                        <select
                          id="req-dur"
                          value={reqDuration}
                          onChange={(e) => setReqDuration(Number(e.target.value))}
                          className={inputClass}
                        >
                          {SOPRA_FINANCE_PARAMS.availableDurations.map((d) => (
                            <option key={d} value={d}>
                              {d} jours
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="req-purpose"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Motif du prêt *
                      </label>
                      <input
                        id="req-purpose"
                        type="text"
                        value={reqPurpose}
                        onChange={(e) => setReqPurpose(e.target.value)}
                        placeholder="Ex : Frais académiques, transport, urgence médicale"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="req-detail"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Explication détaillée du besoin *
                      </label>
                      <textarea
                        id="req-detail"
                        rows={3}
                        value={reqDetailedNeed}
                        onChange={(e) => setReqDetailedNeed(e.target.value)}
                        placeholder="Décrivez précisément l’utilisation prévue des fonds..."
                        className={inputClass}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="req-source"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Source de remboursement *
                        </label>
                        <input
                          id="req-source"
                          type="text"
                          value={reqSource}
                          onChange={(e) => setReqSource(e.target.value)}
                          placeholder="Ex : Bourse, job étudiant, soutien familial"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="req-date"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Date souhaitée (facultative)
                        </label>
                        <input
                          id="req-date"
                          type="date"
                          value={reqDesiredDate}
                          onChange={(e) => setReqDesiredDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="req-plan"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Plan de remboursement envisagé *
                      </label>
                      <input
                        id="req-plan"
                        type="text"
                        value={reqPlan}
                        onChange={(e) => setReqPlan(e.target.value)}
                        placeholder="Ex : Paiement intégral à réception de ma prestation le 20 du mois"
                        className={inputClass}
                      />
                    </div>

                    {reqError && (
                      <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                        {reqError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={reqSubmitting}
                      className="flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#F5A600] px-5 py-2.5 text-sm font-bold text-[#152819] hover:bg-[#FFD11A] disabled:opacity-60 cursor-pointer"
                    >
                      {reqSubmitting
                        ? 'Enregistrement de votre demande...'
                        : 'Soumettre ma demande de prêt'}
                    </button>
                  </form>

                  {/* Indicative Financial Simulation */}
                  <div className="rounded-3xl bg-[#173F1E] p-6 text-white lg:col-span-5 self-start dark:border dark:border-[#224129] dark:bg-[#0E2B13]">
                    <h2 className="font-display text-base font-bold">
                      Simulation financière indicative
                    </h2>
                    <p className="mt-1 text-xs text-white/75">
                      Formule : (C / 10 000) × 1 300 × (D / 30)
                    </p>

                    <div className="mt-5 space-y-3 border-t border-white/15 pt-4 text-sm tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-white/80">Montant demandé</span>
                        <span className="font-mono font-semibold">{formatFcfa(reqAmount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-white/80">Durée souhaitée</span>
                        <span className="font-mono font-semibold">{reqDuration} jours</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-white/80">Taux de référence</span>
                        <span className="font-mono text-xs">1 300 FCFA / 10k / 30j</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-white/80">Intérêts estimés à terme</span>
                        <span className="font-mono font-semibold text-[#FFD11A]">
                          {formatFcfa(simReqInterest)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-white/15 pt-3 text-base font-bold">
                        <span>Total estimé à rembourser</span>
                        <span className="font-mono text-[#FFD11A]">{formatFcfa(simReqTotal)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-white/80">
                        <span>Échéance prévisionnelle</span>
                        <span className="font-mono">{formatShortDate(simReqDueDate)}</span>
                      </div>
                    </div>

                    <p className="mt-5 border-t border-white/15 pt-4 text-xs leading-relaxed text-white/80">
                      Cette simulation ne constitue pas une approbation automatique. Le calcul
                      définitif est arrêté par le serveur selon le montant validé par
                      l’administrateur et la date effective de décaissement.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: REQUESTS */}
          {activeTab === 'requests' && (
            <motion.div
              key="tab-requests"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Mes demandes de prêt
                  </h1>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Suivi en temps réel et confirmation des conditions définitives proposées
                  </p>
                </div>
                {canSubmitNewLoan && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('new-request')}
                    className="min-h-[40px] rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                  >
                    Nouvelle demande
                  </button>
                )}
              </div>

              {profile.loanRequests.length === 0 ? (
                <div className={`p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE] ${cardClass}`}>
                  Vous n’avez encore soumis aucune demande de prêt.
                </div>
              ) : (
                <div className="space-y-4">
                  {profile.loanRequests.map((req) => (
                    <div key={req.id} className={`p-5 ${cardClass}`}>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="font-mono text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                              {req.id}
                            </span>
                            <RequestStatusDisplay status={req.status} />
                          </div>
                          <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                            Soumise le {formatShortDate(req.submittedAt)} · Motif :{' '}
                            <span className="font-medium text-[#152819] dark:text-[#ECF5EE]">
                              {req.purpose}
                            </span>
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-mono text-lg font-bold text-[#152819] dark:text-[#ECF5EE]">
                            {formatFcfa(req.requestedAmount)}
                          </p>
                          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                            {req.requestedDurationDays} jours
                          </p>
                        </div>
                      </div>

                      {req.decisionNote && (
                        <p className="mt-3 border-t border-[#C6D6CA] pt-3 text-xs text-[#4B604F] dark:border-[#224129] dark:text-[#A8C2AE]">
                          <strong className="text-[#152819] dark:text-[#ECF5EE]">
                            Note administration :
                          </strong>{' '}
                          {req.decisionNote}
                        </p>
                      )}

                      {req.finalOffer && (
                        <div className="mt-4 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                          <p className="text-xs font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                            Conditions définitives proposées
                          </p>
                          <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 tabular-nums">
                            <div>
                              <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                                Montant accordé
                              </span>
                              <p className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                                {formatFcfa(req.finalOffer.approvedAmount)}
                              </p>
                            </div>
                            <div>
                              <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                                Durée définitive
                              </span>
                              <p className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                                {req.finalOffer.approvedDurationDays} jours
                              </p>
                            </div>
                            <div>
                              <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                                Intérêts prévus
                              </span>
                              <p className="font-mono font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                                {formatFcfa(req.finalOffer.estimatedInterest)}
                              </p>
                            </div>
                            <div>
                              <span className="text-[#4B604F] dark:text-[#A8C2AE]">
                                Total à l’échéance
                              </span>
                              <p className="font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                                {formatFcfa(req.finalOffer.totalAtMaturity)}
                              </p>
                            </div>
                          </div>

                          {req.status === 'EN_ATTENTE_CONFIRMATION_CONDITIONS' && (
                            <div className="mt-4 flex flex-wrap gap-3">
                              <button
                                type="button"
                                onClick={() => handleAcceptFinalOffer(req.id)}
                                className="min-h-[40px] rounded-full bg-[#F5A600] px-5 py-2 text-xs font-bold text-[#152819] hover:bg-[#FFD11A] cursor-pointer"
                              >
                                Accepter ces conditions définitives
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancelRequest(req.id)}
                                className="min-h-[40px] rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-5 py-2 text-xs font-semibold text-[#4B604F] hover:text-[#152819] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE] cursor-pointer"
                              >
                                Annuler la demande
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {(req.status === 'EN_ATTENTE' ||
                        req.status === 'EN_ATTENTE_DECAISSEMENT') && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#C6D6CA] pt-3 dark:border-[#224129]">
                          <span className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                            {req.status === 'EN_ATTENTE_DECAISSEMENT'
                              ? 'En attente du transfert Mobile Money par l’administrateur.'
                              : 'Demande en attente d’étude par l’administrateur.'}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {req.status === 'EN_ATTENTE' && (
                              <button
                                type="button"
                                onClick={() => handleCancelRequest(req.id)}
                                className="min-h-[36px] rounded-full border border-[#C6D6CA] px-4 py-1.5 text-xs font-semibold text-[#4B604F] hover:text-[#B91C1C] dark:border-[#224129] dark:text-[#A8C2AE] dark:hover:text-[#F87171] cursor-pointer"
                              >
                                Annuler
                              </button>
                            )}
                            {allowSimulation && (
                              <button
                                type="button"
                                onClick={() => handleSimulateDisbursement(req)}
                                className="min-h-[36px] rounded-full border border-[#173F1E] bg-[#E2ECE4] px-4 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#173F1E] hover:text-white dark:border-[#8CE9A8] dark:bg-[#0A180D] dark:text-[#8CE9A8] dark:hover:bg-[#B5F4C8] dark:hover:text-[#071109] cursor-pointer"
                              >
                                Simuler octroi & décaissement (maquette)
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: LOANS */}
          {activeTab === 'loans' && (
            <ClientLoansView
              profile={profile}
              authToken={authToken}
              referenceDate={referenceDate}
              allowSimulation={allowSimulation}
              onDeclareRepayment={handleDeclareRepayment}
              onSimulateAdminConfirmPayment={handleSimulateAdminConfirmPayment}
              onSubmitPartialProposal={handleSubmitPartialProposal}
              onSubmitRenewalRequest={handleSubmitRenewalRequest}
              onGoToNewRequest={() => setActiveTab('new-request')}
            />
          )}

          {/* TAB: HISTORY */}
          {activeTab === 'history' && (
            <motion.div
              key="tab-history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Historique des paiements et opérations
                  </h1>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Seules les opérations confirmées par l’administration modifient votre solde
                  </p>
                </div>

                <div className="flex flex-wrap gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0F2114]">
                  {[
                    { id: 'ALL' as const, label: 'Tous' },
                    { id: 'CONFIRME' as const, label: 'Confirmés' },
                    { id: 'EN_ATTENTE_VERIFICATION' as const, label: 'En attente' },
                    { id: 'REJETE' as const, label: 'Rejetés' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHistoryFilter(tab.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                        historyFilter === tab.id
                          ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                          : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`overflow-hidden ${cardClass}`}>
                {filteredRepayments.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                    Aucune déclaration de paiement pour ce filtre.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#C6D6CA] bg-[#E2ECE4] text-xs font-semibold text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                          <th className="px-4 py-3">Date déclaration</th>
                          <th className="px-4 py-3">Prêt</th>
                          <th className="px-4 py-3">Opérateur & Réf.</th>
                          <th className="px-4 py-3 text-right">Montant</th>
                          <th className="px-4 py-3">Imputation</th>
                          <th className="px-4 py-3">Reçu</th>
                          <th className="px-4 py-3">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#C6D6CA] tabular-nums dark:divide-[#224129]">
                        {filteredRepayments.map((r) => (
                          <tr key={r.id}>
                            <td className="px-4 py-3 text-[#4B604F] dark:text-[#A8C2AE]">
                              {r.declaredAt}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              {r.loanId}
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-medium text-[#152819] dark:text-[#ECF5EE]">
                                {r.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'}
                              </span>
                              <span className="block font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                                {r.transactionRef}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-[#152819] dark:text-[#ECF5EE]">
                              {formatFcfa(r.amount)}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                              {r.allocation
                                ? `Pén. ${formatFcfa(r.allocation.penalty)} · Cap. ${formatFcfa(r.allocation.principal)} · Int. ${formatFcfa(r.allocation.interest)}`
                                : 'En attente'}
                            </td>
                            <td className="px-4 py-3">
                              {r.proofFileName || r.proofFileId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTarget({
                                      fileId: r.proofFileId,
                                      fileName: r.proofFileName || 'recu_paiement',
                                      title: `Justificatif · ${r.transactionRef}`,
                                      subtitle: `${formatFcfa(r.amount)} · ${r.declaredAt}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] px-2.5 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#8CE9A8] cursor-pointer"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Voir</span>
                                </button>
                              ) : (
                                <span className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <RepaymentStatusDisplay status={r.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB: NOTIFICATIONS */}
          {activeTab === 'notifications' && (
            <motion.div
              key="tab-notifications"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Centre de notifications
                  </h1>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Alertes internes sur vos vérifications, décisions, décaissements et échéances
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0F2114]">
                    <button
                      type="button"
                      onClick={() => setNotifFilter('ALL')}
                      className={`rounded-full px-3.5 py-1 text-xs font-semibold cursor-pointer ${
                        notifFilter === 'ALL'
                          ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                          : 'text-[#4B604F] dark:text-[#A8C2AE]'
                      }`}
                    >
                      Toutes
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifFilter('UNREAD')}
                      className={`rounded-full px-3.5 py-1 text-xs font-semibold cursor-pointer ${
                        notifFilter === 'UNREAD'
                          ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                          : 'text-[#4B604F] dark:text-[#A8C2AE]'
                      }`}
                    >
                      Non lues ({unreadCount})
                    </button>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProfile((prev) => ({
                          ...prev,
                          notifications: prev.notifications.map((n) => ({ ...n, read: true })),
                        }))
                      }
                      className="min-h-[34px] rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-4 py-1 text-xs font-semibold text-[#173F1E] hover:bg-[#E2ECE4] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#8CE9A8] dark:hover:bg-[#132919] cursor-pointer"
                    >
                      Tout marquer lu
                    </button>
                  )}
                </div>
              </div>

              <div className={`divide-y divide-[#C6D6CA] overflow-hidden dark:divide-[#224129] ${cardClass}`}>
                {profile.notifications
                  .filter((n) => (notifFilter === 'UNREAD' ? !n.read : true))
                  .map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() =>
                        onUpdateProfile((prev) => ({
                          ...prev,
                          notifications: prev.notifications.map((x) =>
                            x.id === notif.id ? { ...x, read: true } : x
                          ),
                        }))
                      }
                      className={`flex items-start justify-between gap-4 p-5 transition-colors cursor-pointer ${
                        notif.read
                          ? 'bg-[#EEF4EF] dark:bg-[#0F2114]'
                          : 'bg-[#E2ECE4] dark:bg-[#132919]'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                          {notif.category} <span aria-hidden="true">·</span> {notif.createdAt}
                        </p>
                        <p className="mt-1 font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                          {notif.title}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                          {notif.message}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                        {notif.read ? 'Lu' : 'Nouveau'}
                      </span>
                    </div>
                  ))}
              </div>
            </motion.div>
          )}

          {/* TAB: PROFILE & KYC */}
          {activeTab === 'profile' && (
            <motion.div
              key="tab-profile"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-6"
            >
              <div>
                <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Mon profil, vérification & confiance
                </h1>
                <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Les informations sensibles nécessitent une demande de modification vérifiée par
                  l’administration.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Personal Info */}
                <div className={`p-6 lg:col-span-7 space-y-4 ${cardClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                    <div className="flex items-center gap-3.5">
                      <ClientAvatar
                        key={profile.id}
                        firstName={profile.firstName}
                        lastName={profile.lastName}
                        avatarUrl={profile.avatarUrl}
                        avatarColor={profile.avatarColor}
                        size="lg"
                      />
                      <div>
                        <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                          Informations personnelles
                        </h2>
                        <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          {profile.firstName} {profile.lastName}
                        </p>
                      </div>
                    </div>
                    <VerificationStatusDisplay status={profile.verificationStatus} />
                  </div>

                  <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Nom complet</dt>
                      <dd className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                        {profile.firstName} {profile.lastName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Identifiant client
                      </dt>
                      <dd className="font-mono font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                        {profile.id}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Téléphone (OTP vérifié)
                      </dt>
                      <dd className="font-mono text-[#152819] dark:text-[#ECF5EE]">
                        {profile.phone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Adresse e-mail</dt>
                      <dd className="text-[#152819] dark:text-[#ECF5EE]">
                        {profile.email || 'Non renseignée'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">Résidence</dt>
                      <dd className="text-[#152819] dark:text-[#ECF5EE]">{profile.address}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Établissement / Activité
                      </dt>
                      <dd className="text-[#152819] dark:text-[#ECF5EE]">
                        {profile.institutionOrActivity}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Date d’inscription & CGU
                      </dt>
                      <dd className="text-xs text-[#152819] dark:text-[#ECF5EE]">
                        {formatShortDate(profile.registeredAt)} · {profile.termsVersion}
                      </dd>
                    </div>
                    {profile.sponsorId && (
                      <div>
                        <dt className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          Parrain déclaré
                        </dt>
                        <dd className="font-mono text-xs text-[#152819] dark:text-[#ECF5EE]">
                          {profile.sponsorId}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {/* Documents */}
                  <div className="border-t border-[#C6D6CA] pt-4 dark:border-[#224129]">
                    <h3 className="text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Pièces justificatives transmises
                    </h3>
                    <div className="mt-2.5 space-y-2">
                      {profile.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] px-4 py-2.5 text-xs dark:border-[#224129] dark:bg-[#0A180D]"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              {doc.type === 'CNI'
                                ? 'CNI'
                                : doc.type === 'CARTE_ETUDIANT'
                                  ? 'Carte d’étudiant'
                                  : 'Document officiel'}
                            </span>{' '}
                            <span className="font-mono text-[#4B604F] dark:text-[#A8C2AE]">
                              ({doc.documentNumber})
                            </span>
                            <span className="block truncate font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                              {doc.fileName}
                              {doc.sizeBytes
                                ? ` · ${Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko`
                                : ''}{' '}
                              · transmis le {formatShortDate(doc.uploadedAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewTarget({
                                  fileId: doc.fileId,
                                  fileName: doc.fileName,
                                  title: `${doc.type === 'CNI' ? 'CNI' : doc.type === 'CARTE_ETUDIANT' ? 'Carte d’étudiant' : 'Document officiel'} · ${doc.documentNumber}`,
                                  subtitle: `Transmis le ${formatShortDate(doc.uploadedAt)}`,
                                })
                              }
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Aperçu</span>
                            </button>
                            <VerificationStatusDisplay status={doc.status} />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add / Update KYC document */}
                    <div className="mt-4 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                      <p className="text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                        Ajouter ou mettre à jour une pièce (JPG, PNG ou PDF · max 5 Mo)
                      </p>
                      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <select
                          value={newDocType}
                          onChange={(e) =>
                            setNewDocType(e.target.value as IdentityDocument['type'])
                          }
                          aria-label="Type de pièce justificative"
                          className="rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                        >
                          <option value="CNI">CNI</option>
                          <option value="CARTE_ETUDIANT">Carte d’étudiant</option>
                          <option value="AUTRE">Autre pièce officielle</option>
                        </select>
                        <input
                          type="text"
                          value={newDocNumber}
                          onChange={(e) => setNewDocNumber(e.target.value)}
                          placeholder="N° de la pièce (ex : CE-998811)"
                          className="rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 font-mono text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                        />
                        <label className="inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#173F1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109]">
                          {newDocUploading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileUp className="h-3.5 w-3.5" />
                          )}
                          <span>{newDocUploading ? 'Envoi...' : 'Téléverser'}</span>
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.pdf"
                            disabled={newDocUploading}
                            className="hidden"
                            onChange={handleUploadNewKycDocument}
                          />
                        </label>
                      </div>
                      {newDocError && (
                        <p className="mt-2 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                          {newDocError}
                        </p>
                      )}
                      {newDocFeedback && (
                        <p className="mt-2 text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
                          {newDocFeedback}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Trust Progression & Sensitive Modification Request */}
                <div className="space-y-6 lg:col-span-5">
                  <div className={`p-6 ${cardClass}`}>
                    <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Niveau de confiance & plafond
                    </h2>
                    <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Prêts intégralement remboursés :{' '}
                      <strong className="font-mono text-[#152819] dark:text-[#ECF5EE]">
                        {profile.repaidLoansCount}
                      </strong>{' '}
                      · Plafond actuel :{' '}
                      <strong className="font-mono text-[#173F1E] dark:text-[#8CE9A8]">
                        {formatFcfa(profile.borrowingCeiling)}
                      </strong>
                    </p>

                    <div className="mt-4 space-y-2">
                      {TRUST_TIERS.map((tier) => {
                        const reached = profile.borrowingCeiling >= tier.ceilingFcfa;
                        return (
                          <div
                            key={tier.level}
                            className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs ${
                              reached
                                ? 'border-[#179A22]/40 bg-[#E2ECE4] text-[#152819] dark:border-[#6EE779]/40 dark:bg-[#132919] dark:text-[#ECF5EE]'
                                : 'border-[#C6D6CA] bg-[#E2ECE4] text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]'
                            }`}
                          >
                            <span className="flex items-center gap-2 font-medium">
                              <CheckCircle2
                                className={`h-3.5 w-3.5 ${
                                  reached
                                    ? 'text-[#179A22] dark:text-[#6EE779]'
                                    : 'text-[#A9BDAD] dark:text-[#224129]'
                                }`}
                              />
                              <span>{tier.label}</span>
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {formatFcfa(tier.ceilingFcfa)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className={`p-6 ${cardClass}`}>
                    <h2 className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Demander une modification sensible
                    </h2>
                    <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Le changement de numéro de téléphone ou de pièce d’identité est validé par
                      l’administration.
                    </p>
                    <form onSubmit={handleSensitiveChangeSubmit} className="mt-3 space-y-3">
                      <select
                        value={changeField}
                        onChange={(e) =>
                          setChangeField(e.target.value as 'TELEPHONE' | 'DOCUMENT_IDENTITE')
                        }
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                      >
                        <option value="TELEPHONE">Nouveau numéro de téléphone</option>
                        <option value="DOCUMENT_IDENTITE">Mise à jour pièce d’identité</option>
                      </select>
                      <input
                        type="text"
                        value={changeValue}
                        onChange={(e) => setChangeValue(e.target.value)}
                        placeholder={
                          changeField === 'TELEPHONE'
                            ? 'Nouveau numéro (+237 6XX XXX XXX)'
                            : 'Nouveau numéro de pièce'
                        }
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                      />
                      <input
                        type="text"
                        value={changeReason}
                        onChange={(e) => setChangeReason(e.target.value)}
                        placeholder="Motif de la modification"
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                      />
                      {changeFeedback && (
                        <p className="text-xs font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                          {changeFeedback}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="min-h-[42px] w-full rounded-full bg-[#173F1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        Envoyer la demande de modification
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </main>
      </div>

      <FilePreviewModal
        target={previewTarget}
        authToken={authToken}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
