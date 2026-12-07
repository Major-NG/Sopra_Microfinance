import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  ClipboardList,
  CreditCard,
  Download,
  FileCheck2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditActionCategory,
  AuditLogEntry,
  ClientProfile,
} from '../../types/sopra';
import { downloadCsv } from '../../lib/csvExport';
import {
  computeLoanFinancials,
  formatFcfa,
  formatShortDate,
  getTodayIsoYaounde,
} from '../../lib/financeEngine';
import { SOPRA_LOGO_PATH } from '../PublicSite';
import { ThemeToggle } from '../ThemeToggle';
import {
  AdminClientsDirectoryView,
  AdminKycView,
  type AdminUpdateFn,
} from './AdminKycAndClientsView';
import {
  AdminRenewalsAndPartialsView,
  AdminRepaymentsView,
  AdminRequestsAndDisbursementsView,
} from './AdminLoanWorkflowsView';

type AdminTab =
  | 'overview'
  | 'kyc'
  | 'requests'
  | 'repayments'
  | 'renewals'
  | 'clients'
  | 'audit';

interface AdminPortalProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  authToken: string | null;
  profiles: ClientProfile[];
  auditLogs: AuditLogEntry[];
  onUpdateClient: AdminUpdateFn;
  onApplyServerResult?: (profile: ClientProfile, auditEntry?: AuditLogEntry) => void;
  onInspectClientPortal: (clientId: string) => void;
  onBackToPublicSite: () => void;
  onLogout: () => void;
}

const AUDIT_CATEGORY_LABELS: Record<AuditActionCategory, string> = {
  IDENTITE: 'Identité / KYC',
  DEMANDE_PRET: 'Demande de prêt',
  DECAISSEMENT: 'Décaissement',
  REMBOURSEMENT: 'Remboursement',
  RENOUVELLEMENT: 'Renouvellement',
  COMPTE_CLIENT: 'Compte client',
  MODIFICATION_PROFIL: 'Modification profil',
};

export function AdminPortal({
  theme,
  onToggleTheme,
  authToken,
  profiles,
  auditLogs,
  onUpdateClient,
  onApplyServerResult,
  onInspectClientPortal,
  onBackToPublicSite,
  onLogout,
}: AdminPortalProps) {
  const todayYaounde = getTodayIsoYaounde();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [referenceDate, setReferenceDate] = useState(todayYaounde);
  const [inspectClientId, setInspectClientId] = useState<string>(profiles[0]?.id ?? '');

  // Audit filter states
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<'ALL' | AuditActionCategory>('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  const metrics = useMemo(() => {
    let activeLoansCount = 0;
    let overdueLoansCount = 0;
    let totalPrincipalOut = 0;
    let totalInterestDue = 0;
    let totalPenaltiesDue = 0;
    let totalRecovered = 0;

    let pendingKycCount = 0;
    let pendingSensitiveCount = 0;
    let pendingRequestsCount = 0;
    let pendingDisbursementCount = 0;
    let pendingRepaymentsCount = 0;
    let pendingRenewalsCount = 0;
    let pendingPartialsCount = 0;

    for (const p of profiles) {
      if (
        p.verificationStatus !== 'VERIFIE' ||
        p.documents.some((d) => d.status !== 'VERIFIE')
      ) {
        pendingKycCount += 1;
      }
      pendingSensitiveCount += p.sensitiveChangeRequests.filter(
        (r) => r.status === 'EN_ATTENTE'
      ).length;

      for (const req of p.loanRequests) {
        if (
          req.status === 'EN_ATTENTE' ||
          req.status === 'EN_COURS_EXAMEN' ||
          req.status === 'INFOS_COMPLEMENTAIRES'
        ) {
          pendingRequestsCount += 1;
        }
        if (req.status === 'EN_ATTENTE_DECAISSEMENT') {
          pendingDisbursementCount += 1;
        }
      }

      for (const loan of p.loans) {
        if (loan.status === 'REMBOURSE') {
          totalRecovered += loan.principalInitial + loan.interestPaid + loan.penaltyPaid;
        } else {
          activeLoansCount += 1;
          const fin = computeLoanFinancials(loan, referenceDate);
          if (fin.isOverdue) overdueLoansCount += 1;
          totalPrincipalOut += fin.principalRemaining;
          totalInterestDue += fin.interestRemaining;
          totalPenaltiesDue += fin.penaltyRemaining;
          totalRecovered += fin.totalAlreadyPaid;
        }

        pendingRepaymentsCount += loan.repayments.filter(
          (r) => r.status === 'EN_ATTENTE_VERIFICATION'
        ).length;
        pendingRenewalsCount += loan.renewalRequests.filter(
          (r) => r.status === 'EN_ATTENTE'
        ).length;
        pendingPartialsCount += loan.partialProposals.filter(
          (r) => r.status === 'EN_ATTENTE'
        ).length;
      }
    }

    return {
      activeLoansCount,
      overdueLoansCount,
      totalPrincipalOut,
      totalInterestDue,
      totalPenaltiesDue,
      totalRecovered,
      pendingKycTotal: pendingKycCount + pendingSensitiveCount,
      pendingRequestsTotal: pendingRequestsCount + pendingDisbursementCount,
      pendingRequestsCount,
      pendingDisbursementCount,
      pendingRepaymentsCount,
      pendingRenewalsTotal: pendingRenewalsCount + pendingPartialsCount,
      totalPendingActions:
        pendingKycCount +
        pendingSensitiveCount +
        pendingRequestsCount +
        pendingDisbursementCount +
        pendingRepaymentsCount +
        pendingRenewalsCount +
        pendingPartialsCount,
      verifiedClientsCount: profiles.filter((p) => p.verificationStatus === 'VERIFIE').length,
    };
  }, [profiles, referenceDate]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditCategoryFilter !== 'ALL' && entry.category !== auditCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.clientName.toLowerCase().includes(q) ||
        entry.clientId.toLowerCase().includes(q) ||
        entry.targetId.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditCategoryFilter, auditSearch]);

  const navItems: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'Vue d’ensemble', icon: LayoutDashboard },
    {
      id: 'kyc',
      label: 'Identités (KYC)',
      icon: FileCheck2,
      badge: metrics.pendingKycTotal || undefined,
    },
    {
      id: 'requests',
      label: 'Demandes & Décais.',
      icon: ClipboardList,
      badge: metrics.pendingRequestsTotal || undefined,
    },
    {
      id: 'repayments',
      label: 'Paiements MoMo',
      icon: CreditCard,
      badge: metrics.pendingRepaymentsCount || undefined,
    },
    {
      id: 'renewals',
      label: 'Renouvellements',
      icon: RefreshCw,
      badge: metrics.pendingRenewalsTotal || undefined,
    },
    {
      id: 'clients',
      label: 'Clients & Prêts',
      icon: Users,
      badge: profiles.length,
    },
    {
      id: 'audit',
      label: 'Journal d’audit',
      icon: ScrollText,
    },
  ];

  const currentTabTitle =
    navItems.find((n) => n.id === activeTab)?.label ?? 'Administration';

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="flex min-h-screen bg-[#DFE9E1] text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors">
      {/* Desktop Deep Forest Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#224A29] lg:bg-[#123017] lg:text-[#E5F2E8] dark:lg:border-[#1E3B25] dark:lg:bg-[#0B190E]">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#224A29] px-5 dark:border-[#1E3B25]">
          <img
            src={SOPRA_LOGO_PATH}
            alt="Logo SOPRA"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-xl object-cover border border-white/20"
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-extrabold tracking-tight text-white dark:text-[#B5F4C8]">
              SOPRA Admin
            </p>
            <p className="truncate text-[11px] text-[#9CC2A5] dark:text-[#A8C2AE]">
              Direction & Trésorerie
            </p>
          </div>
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
                className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#B5F4C8] text-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109]'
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
            <span>Quitter l’administration</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#C6D6CA] bg-[#EAF1EC]/95 backdrop-blur-md dark:border-[#1E3B25] dark:bg-[#0C1B10]/95">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Ouvrir la navigation administrateur"
                className="inline-flex lg:hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Console Administrateur <span aria-hidden="true">/</span>{' '}
                  <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    {currentTabTitle}
                  </span>
                </p>
                <p className="truncate font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                  Administrateur Principal · {metrics.totalPendingActions} action(s) en attente
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="surface" />
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3.5 py-1.5 text-xs font-semibold text-[#152819] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:bg-[#162E1D] cursor-pointer whitespace-nowrap shrink-0"
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span>Audit ({auditLogs.length})</span>
              </button>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#173F1E] font-display text-xs font-bold text-[#FFD11A] ring-2 ring-[#C6D6CA] dark:ring-[#224129]">
                AD
              </span>
            </div>
          </div>

          {/* Prototype Sync Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#C6D6CA] bg-[#D6E2D9] px-4 py-2 text-xs sm:px-6 dark:border-[#1E3B25] dark:bg-[#08150B]">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="admin-client-inspect"
                className="font-semibold text-[#173F1E] dark:text-[#8CE9A8]"
              >
                Synchronisation client :
              </label>
              <select
                id="admin-client-inspect"
                value={inspectClientId}
                onChange={(e) => setInspectClientId(e.target.value)}
                className="rounded-lg border border-[#BCCDC0] bg-[#F5F8F6] px-2.5 py-1 text-xs font-medium text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.firstName} {p.lastName} ({p.id})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onInspectClientPortal(inspectClientId || profiles[0]?.id)}
                className="inline-flex min-h-[28px] items-center rounded-full bg-[#173F1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
              >
                Basculer vers Espace Client
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="admin-ref-date" className="font-medium text-[#3C5140] dark:text-[#A8C2AE]">
                Date de calcul :
              </label>
              <input
                id="admin-ref-date"
                type="date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value || todayYaounde)}
                className="rounded-lg border border-[#BCCDC0] bg-[#F5F8F6] px-2 py-1 font-mono text-xs text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
              />
              {referenceDate !== todayYaounde && (
                <button
                  type="button"
                  onClick={() => setReferenceDate(todayYaounde)}
                  className="text-[11px] font-semibold text-[#173F1E] underline dark:text-[#8CE9A8] cursor-pointer"
                >
                  Aujourd’hui
                </button>
              )}
            </div>
          </div>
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
                  SOPRA Admin
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1.5 text-[#C2DEC8] dark:text-[#A8C2AE]"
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
                      className={`flex min-h-[42px] w-full items-center justify-between rounded-2xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                        isActive
                          ? 'bg-[#B5F4C8] text-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109]'
                          : 'text-[#C2DEC8] dark:text-[#A8C2AE]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="font-mono">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="border-t border-[#224A29] p-3 space-y-1 dark:border-[#1E3B25]">
                <button
                  type="button"
                  onClick={onBackToPublicSite}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[#C2DEC8]"
                >
                  <Home className="h-4 w-4" /> Site public SOPRA
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[#FCA5A5]"
                >
                  <LogOut className="h-4 w-4" /> Quitter
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="space-y-6"
            >
              <div>
                <h1 className="font-display text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Pilotage opérationnel & financier SOPRA
                </h1>
                <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Situation calculée au {formatShortDate(referenceDate)} · Toutes les actions admin mettent à jour les comptes clients en temps réel.
                </p>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
                <div className={`p-5 ${cardClass}`}>
                  <p className="text-xs font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                    Capital actif engagé
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                    {formatFcfa(metrics.totalPrincipalOut)}
                  </p>
                  <p className="mt-1 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                    {metrics.activeLoansCount} prêt(s) en cours · {metrics.overdueLoansCount} en retard
                  </p>
                </div>

                <div className={`p-5 ${cardClass}`}>
                  <p className="text-xs font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                    Intérêts & pénalités dus
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    {formatFcfa(metrics.totalInterestDue + metrics.totalPenaltiesDue)}
                  </p>
                  <p className="mt-1 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                    Dont {formatFcfa(metrics.totalPenaltiesDue)} de pénalités de retard
                  </p>
                </div>

                <div className={`p-5 ${cardClass}`}>
                  <p className="text-xs font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                    Actions en attente
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#B45309] dark:text-[#FFD11A]">
                    {metrics.totalPendingActions}
                  </p>
                  <p className="mt-1 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                    KYC, demandes, transferts et paiements MoMo
                  </p>
                </div>

                <div className={`p-5 ${cardClass}`}>
                  <p className="text-xs font-semibold text-[#4B604F] dark:text-[#A8C2AE]">
                    Clients vérifiés
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    {metrics.verifiedClientsCount} / {profiles.length}
                  </p>
                  <p className="mt-1 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                    Cumul encaissé : {formatFcfa(metrics.totalRecovered)}
                  </p>
                </div>
              </div>

              {/* Priority Work Queues */}
              <div className={`p-6 space-y-4 ${cardClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                    File d’actions prioritaires
                  </h2>
                  <span className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Cliquez sur un pôle pour traiter les dossiers
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      tab: 'kyc' as AdminTab,
                      title: 'Validation identités (KYC)',
                      count: metrics.pendingKycTotal,
                      desc: 'Dossiers CNI / cartes d’étudiant & modifications sensibles.',
                      icon: ShieldCheck,
                    },
                    {
                      tab: 'requests' as AdminTab,
                      title: 'Demandes & Offres de prêt',
                      count: metrics.pendingRequestsCount,
                      desc: 'Étudier les demandes, ajuster le montant ou refuser.',
                      icon: ClipboardList,
                    },
                    {
                      tab: 'requests' as AdminTab,
                      title: 'Décaissements Mobile Money',
                      count: metrics.pendingDisbursementCount,
                      desc: 'Offres acceptées par le client prêtes au transfert.',
                      icon: Banknote,
                    },
                    {
                      tab: 'repayments' as AdminTab,
                      title: 'Paiements à confirmer',
                      count: metrics.pendingRepaymentsCount,
                      desc: 'Déclarations Orange Money / MTN MoMo (Option A).',
                      icon: CreditCard,
                    },
                    {
                      tab: 'renewals' as AdminTab,
                      title: 'Renouvellements & Partiels',
                      count: metrics.pendingRenewalsTotal,
                      desc: 'Propositions partielles et demandes de renouvellement.',
                      icon: RefreshCw,
                    },
                    {
                      tab: 'clients' as AdminTab,
                      title: 'Suivi retards & comptes',
                      count: metrics.overdueLoansCount,
                      desc: 'Prêts en dépassement d’échéance et suspensions.',
                      icon: AlertTriangle,
                    },
                  ].map((q) => {
                    const QIcon = q.icon;
                    return (
                      <button
                        key={q.title}
                        type="button"
                        onClick={() => setActiveTab(q.tab)}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 text-left transition-colors hover:border-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0A180D] dark:hover:border-[#8CE9A8] dark:hover:bg-[#132919] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                            <QIcon className="h-4 w-4 text-[#173F1E] dark:text-[#8CE9A8]" />
                            <span>{q.title}</span>
                          </span>
                          <span className="font-mono text-sm font-bold tabular-nums text-[#173F1E] dark:text-[#FFD11A]">
                            {q.count}
                          </span>
                        </div>
                        <div className="flex items-end justify-between gap-2">
                          <p className="text-[11px] leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                            {q.desc}
                          </p>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#4B604F] dark:text-[#A8C2AE]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent Audit Entries */}
              <div className={`overflow-hidden ${cardClass}`}>
                <div className="flex items-center justify-between border-b border-[#C6D6CA] bg-[#E2ECE4] px-5 py-3.5 dark:border-[#224129] dark:bg-[#0A180D]">
                  <h2 className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Dernières opérations tracées au journal d’audit
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="text-xs font-semibold text-[#173F1E] hover:underline dark:text-[#8CE9A8] cursor-pointer"
                  >
                    Voir tout le journal
                  </button>
                </div>
                <div className="divide-y divide-[#C6D6CA] dark:divide-[#224129]">
                  {auditLogs.slice(0, 5).map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-start justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                          {entry.summary}{' '}
                          <span className="font-normal text-[#4B604F] dark:text-[#A8C2AE]">
                            · {entry.clientName} ({entry.targetId})
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                          {entry.details}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#4B604F] dark:text-[#A8C2AE]">
                        {entry.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* KYC */}
          {activeTab === 'kyc' && (
            <AdminKycView
              profiles={profiles}
              authToken={authToken}
              referenceDate={referenceDate}
              onUpdateClient={onUpdateClient}
            />
          )}

          {/* REQUESTS & DISBURSEMENTS */}
          {activeTab === 'requests' && (
            <AdminRequestsAndDisbursementsView
              profiles={profiles}
              authToken={authToken}
              referenceDate={referenceDate}
              onUpdateClient={onUpdateClient}
              onApplyServerResult={onApplyServerResult}
            />
          )}

          {/* REPAYMENTS */}
          {activeTab === 'repayments' && (
            <AdminRepaymentsView
              profiles={profiles}
              authToken={authToken}
              referenceDate={referenceDate}
              onUpdateClient={onUpdateClient}
              onApplyServerResult={onApplyServerResult}
            />
          )}

          {/* RENEWALS & PARTIALS */}
          {activeTab === 'renewals' && (
            <AdminRenewalsAndPartialsView
              profiles={profiles}
              authToken={authToken}
              referenceDate={referenceDate}
              onUpdateClient={onUpdateClient}
              onApplyServerResult={onApplyServerResult}
            />
          )}

          {/* CLIENTS DIRECTORY */}
          {activeTab === 'clients' && (
            <AdminClientsDirectoryView
              profiles={profiles}
              authToken={authToken}
              referenceDate={referenceDate}
              onUpdateClient={onUpdateClient}
              onInspectInClientPortal={onInspectClientPortal}
            />
          )}

          {/* AUDIT LOG */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Journal d’audit & traçabilité administrative
                  </h1>
                  <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    Historique inaltérable de toutes les décisions KYC, ajustements d’offres, décaissements et imputations.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B604F] dark:text-[#A8C2AE]" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Client, ID prêt ou opération..."
                      className="w-full rounded-full border border-[#BCCDC0] bg-[#F5F8F6] py-2 pl-9 pr-4 text-xs text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `sopra_audit_${todayYaounde}.csv`,
                        [
                          'ID Audit',
                          'Horodatage',
                          'Catégorie',
                          'Acteur',
                          'ID Client',
                          'Nom Client',
                          'Cible',
                          'Résumé',
                          'Détails',
                        ],
                        filteredAuditLogs.map((e) => [
                          e.id,
                          e.timestamp,
                          AUDIT_CATEGORY_LABELS[e.category],
                          e.actor,
                          e.clientId,
                          e.clientName,
                          e.targetId,
                          e.summary,
                          e.details,
                        ])
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3.5 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#8CE9A8] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Exporter CSV</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 w-fit dark:border-[#224129] dark:bg-[#0A180D]">
                <button
                  type="button"
                  onClick={() => setAuditCategoryFilter('ALL')}
                  className={`min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    auditCategoryFilter === 'ALL'
                      ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                      : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE]'
                  }`}
                >
                  Toutes ({auditLogs.length})
                </button>
                {(Object.keys(AUDIT_CATEGORY_LABELS) as AuditActionCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAuditCategoryFilter(cat)}
                    className={`min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      auditCategoryFilter === cat
                        ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                        : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE]'
                    }`}
                  >
                    {AUDIT_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className={`overflow-hidden ${cardClass}`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#C6D6CA] bg-[#E2ECE4] font-semibold text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                        <th className="px-4 py-3">Horodatage</th>
                        <th className="px-4 py-3">Catégorie & Acteur</th>
                        <th className="px-4 py-3">Client / Réf.</th>
                        <th className="px-4 py-3">Opération & Détails</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C6D6CA] tabular-nums dark:divide-[#224129]">
                      {filteredAuditLogs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE] whitespace-nowrap">
                            {entry.timestamp}
                            <span className="block text-[10px]">{entry.id}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-[#173F1E] dark:text-[#8CE9A8]">
                              {AUDIT_CATEGORY_LABELS[entry.category]}
                            </span>
                            <span className="block text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                              {entry.actor}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              {entry.clientName}
                            </span>
                            <span className="block font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                              {entry.clientId} · {entry.targetId}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              {entry.summary}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                              {entry.details}
                            </p>
                          </td>
                        </tr>
                      ))}
                      {filteredAuditLogs.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-8 text-center text-xs text-[#4B604F] dark:text-[#A8C2AE]"
                          >
                            Aucune entrée d’audit ne correspond à votre recherche.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
