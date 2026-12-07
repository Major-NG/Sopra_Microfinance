import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { MotionConfig } from 'motion/react';
import { AuthView } from './components/AuthView';
import { AdminAuthGate } from './components/admin/AdminAuthGate';
import { AdminPortal } from './components/admin/AdminPortal';
import { ClientPortal } from './components/client/ClientPortal';
import {
  getLegalPath,
  LegalDocumentView,
  type LegalDocType,
} from './components/LegalDocumentView';
import { PublicSite } from './components/PublicSite';
import { DEMO_SCENARIOS } from './data/mockClientData';
import {
  apiAdminSaveClient,
  apiDemoLogin,
  apiFetchAdminBootstrap,
  apiFetchClientSelfProfile,
  apiSaveClientSelfProfile,
} from './lib/apiClient';
import { auth } from './lib/firebase';
import type {
  AuditActionCategory,
  AuditLogEntry,
  ClientProfile,
} from './types/sopra';

type AppView = 'public' | 'auth' | 'client' | 'admin' | 'legal';
type ThemeMode = 'light' | 'dark';

function isStealthAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase();
  return (
    path === '/sopra-admin' ||
    path === '/admin' ||
    hash === '#/sopra-admin' ||
    hash === '#/admin'
  );
}

function getLegalDocFromLocation(): LegalDocType | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  if (path === '/confidentialite' || path === '/privacy') return 'privacy';
  if (path === '/conditions' || path === '/cgu') return 'cgu';
  if (path === '/suppression-donnees' || path === '/data-deletion') return 'deletion';
  if (path === '/mentions-legales') return 'legal';
  return null;
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('sopra_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [legalDoc, setLegalDoc] = useState<LegalDocType>(
    () => getLegalDocFromLocation() ?? 'privacy'
  );
  const [view, setView] = useState<AppView>(() => {
    if (isStealthAdminLocation()) return 'admin';
    if (getLegalDocFromLocation()) return 'legal';
    return 'public';
  });
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loanPrefill, setLoanPrefill] = useState<{ amount?: number; duration?: number } | undefined>(
    undefined
  );

  // Auth session held strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<'CLIENT' | 'ADMIN' | null>(null);
  const [isDemoSession, setIsDemoSession] = useState(false);

  // Client & Admin PostgreSQL-backed state
  const [activeScenarioId, setActiveScenarioId] = useState<string>(DEMO_SCENARIOS[0].id);
  const [activeClientProfile, setActiveClientProfile] = useState<ClientProfile | null>(null);
  const [adminProfiles, setAdminProfiles] = useState<ClientProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('sopra_theme', theme);
  }, [theme]);

  useEffect(() => {
    const syncFromUrl = () => {
      if (isStealthAdminLocation()) {
        setView('admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const legalFromUrl = getLegalDocFromLocation();
      if (legalFromUrl) {
        setLegalDoc(legalFromUrl);
        setView('legal');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (window.location.pathname === '/' || window.location.pathname === '') {
        setView((prev) => (prev === 'legal' ? 'public' : prev));
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setView((prev) => (prev === 'admin' ? 'public' : 'admin'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Load PostgreSQL admin portfolio & audit logs whenever authenticated as ADMIN
  useEffect(() => {
    if (view !== 'admin' || authRole !== 'ADMIN' || !authToken) return;
    let active = true;
    setAdminLoading(true);
    setSyncError(null);

    apiFetchAdminBootstrap(authToken)
      .then((res) => {
        if (!active) return;
        setAdminProfiles(res.profiles);
        setAuditLogs(res.auditLogs);
      })
      .catch((err) => {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : 'Erreur de chargement.');
      })
      .finally(() => {
        if (active) setAdminLoading(false);
      });

    return () => {
      active = false;
    };
  }, [view, authRole, authToken]);

  // Real-time background auto-sync for real client accounts (decisions, offers, disbursements, Option A confirmations)
  useEffect(() => {
    if (view !== 'client' || authRole !== 'CLIENT' || isDemoSession || !authToken) return;
    let active = true;

    const syncNow = () => {
      apiFetchClientSelfProfile(authToken)
        .then((res) => {
          if (active && res.profile) {
            setActiveClientProfile(res.profile);
          }
        })
        .catch(() => {});
    };

    const intervalId = window.setInterval(syncNow, 20000);
    const handleFocus = () => syncNow();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [view, authRole, isDemoSession, authToken]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const exitToPublicSite = () => {
    if (
      typeof window !== 'undefined' &&
      (isStealthAdminLocation() || getLegalDocFromLocation() !== null)
    ) {
      window.history.pushState(null, '', '/');
    }
    setView('public');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitAdminToPublic = exitToPublicSite;

  const handleOpenLegalPage = (doc: LegalDocType) => {
    setLegalDoc(doc);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', getLegalPath(doc));
    }
    setView('legal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFullLogout = () => {
    signOut(auth).catch(() => {});
    setAuthToken(null);
    setAuthRole(null);
    setIsDemoSession(false);
    setActiveClientProfile(null);
    setAdminProfiles([]);
    setAuditLogs([]);
    setSyncError(null);
    if (typeof window !== 'undefined' && isStealthAdminLocation()) {
      window.history.replaceState(null, '', '/');
    }
    setView('public');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAuth = (
    mode: 'login' | 'register',
    prefill?: { amount?: number; duration?: number }
  ) => {
    setAuthMode(mode);
    if (prefill) setLoanPrefill(prefill);
    setSyncError(null);
    setView('auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClientLoginSuccess = ({
    token,
    profile,
    isDemo = false,
    scenarioId,
  }: {
    token: string;
    profile: ClientProfile;
    isDemo?: boolean;
    scenarioId?: string;
  }) => {
    setAuthToken(token);
    setAuthRole('CLIENT');
    setIsDemoSession(isDemo);
    setActiveClientProfile(profile);
    if (scenarioId) setActiveScenarioId(scenarioId);
    setSyncError(null);
    setView('client');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdminLoginSuccess = ({ token }: { token: string; displayName: string }) => {
    setAuthToken(token);
    setAuthRole('ADMIN');
    setIsDemoSession(false);
    setSyncError(null);
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwitchDemoScenario = async (scenarioIdOrCode: string) => {
    if (authRole === 'ADMIN') {
      const target = adminProfiles.find((p) => p.id === scenarioIdOrCode);
      if (target) {
        setActiveClientProfile(target);
        setActiveScenarioId(target.id);
      }
      return;
    }

    if (!isDemoSession) return;
    try {
      const res = await apiDemoLogin(scenarioIdOrCode);
      if (res.profile) {
        setAuthToken(res.token);
        setActiveClientProfile(res.profile);
        setActiveScenarioId(scenarioIdOrCode);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Erreur de changement de profil.');
    }
  };

  const handleUpdateActiveProfile = (updater: (prev: ClientProfile) => ClientProfile) => {
    if (!activeClientProfile || !authToken) return;
    const nextProfile = updater(activeClientProfile);
    setActiveClientProfile(nextProfile);

    if (authRole === 'ADMIN') {
      setAdminProfiles((prev) => prev.map((p) => (p.id === nextProfile.id ? nextProfile : p)));
    }

    apiSaveClientSelfProfile(authToken, nextProfile)
      .then((res) => {
        if (res.profile) {
          setActiveClientProfile(res.profile);
          if (authRole === 'ADMIN') {
            setAdminProfiles((prev) =>
              prev.map((p) => (p.id === res.profile.id ? res.profile : p))
            );
          }
        }
      })
      .catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Échec de sauvegarde.');
      });
  };

  const handleReplaceActiveClientProfile = (nextProfile: ClientProfile) => {
    setActiveClientProfile(nextProfile);
    if (authRole === 'ADMIN') {
      setAdminProfiles((prev) => prev.map((p) => (p.id === nextProfile.id ? nextProfile : p)));
    }
  };

  const handleApplyAdminServerResult = (
    nextProfile: ClientProfile,
    auditEntry?: AuditLogEntry
  ) => {
    setAdminProfiles((prev) => prev.map((p) => (p.id === nextProfile.id ? nextProfile : p)));
    if (activeClientProfile?.id === nextProfile.id) {
      setActiveClientProfile(nextProfile);
    }
    if (auditEntry) {
      setAuditLogs((prev) => [auditEntry, ...prev]);
    }
  };

  const handleAdminUpdateClient = (
    clientId: string,
    updater: (prev: ClientProfile) => ClientProfile,
    audit?: {
      category: AuditActionCategory;
      targetId: string;
      summary: string;
      details: string;
    }
  ) => {
    if (!authToken || authRole !== 'ADMIN') return;
    const target = adminProfiles.find((p) => p.id === clientId);
    if (!target) return;

    const nextProfile = updater(target);
    setAdminProfiles((prev) => prev.map((p) => (p.id === clientId ? nextProfile : p)));

    apiAdminSaveClient(authToken, clientId, nextProfile, audit)
      .then((res) => {
        setAdminProfiles((prev) =>
          prev.map((p) => (p.id === res.profile.id ? res.profile : p))
        );
        if (res.auditEntry) {
          setAuditLogs((prev) => [res.auditEntry!, ...prev]);
        }
      })
      .catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Échec de sauvegarde administrateur.');
      });
  };

  const handleInspectClientPortal = (clientId: string) => {
    const target = adminProfiles.find((p) => p.id === clientId);
    if (target) {
      setActiveClientProfile(target);
      setActiveScenarioId(target.id);
      setView('client');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const clientPortalProfilesList =
    authRole === 'ADMIN'
      ? adminProfiles.map((p) => ({
          id: p.id,
          label: `${p.firstName} ${p.lastName} · ${p.id}`,
        }))
      : isDemoSession
        ? DEMO_SCENARIOS.map((s) => ({
            id: s.id,
            label: s.label,
          }))
        : activeClientProfile
          ? [
              {
                id: activeClientProfile.id,
                label: `${activeClientProfile.firstName} ${activeClientProfile.lastName}`,
              },
            ]
          : [];

  return (
    <MotionConfig reducedMotion="user">
      {syncError && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-[#B91C1C]/40 bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C] shadow-lg dark:border-[#F87171]/40 dark:bg-[#2B1215] dark:text-[#FCA5A5]"
        >
          <div className="flex items-start justify-between gap-3">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="font-bold hover:opacity-75 cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {view === 'admin' ? (
        authRole === 'ADMIN' && authToken ? (
          adminLoading && adminProfiles.length === 0 ? (
            <div className="flex min-h-screen items-center justify-center bg-[#DFE9E1] text-sm font-semibold text-[#173F1E] dark:bg-[#071109] dark:text-[#8CE9A8]">
              Chargement de la console SOPRA...
            </div>
          ) : (
            <AdminPortal
              theme={theme}
              onToggleTheme={toggleTheme}
              authToken={authToken}
              profiles={adminProfiles}
              auditLogs={auditLogs}
              onUpdateClient={handleAdminUpdateClient}
              onApplyServerResult={handleApplyAdminServerResult}
              onInspectClientPortal={handleInspectClientPortal}
              onBackToPublicSite={exitAdminToPublic}
              onLogout={handleFullLogout}
            />
          )
        ) : (
          <AdminAuthGate
            theme={theme}
            onToggleTheme={toggleTheme}
            onAuthenticated={(token, displayName) =>
              handleAdminLoginSuccess({ token, displayName })
            }
            onBackToSite={exitAdminToPublic}
          />
        )
      ) : view === 'auth' ? (
        <AuthView
          theme={theme}
          onToggleTheme={toggleTheme}
          initialMode={authMode}
          onBackToSite={() => setView('public')}
          onClientLogin={handleClientLoginSuccess}
          onAdminLogin={handleAdminLoginSuccess}
        />
      ) : view === 'client' && activeClientProfile && authToken ? (
        <ClientPortal
          theme={theme}
          onToggleTheme={toggleTheme}
          authToken={authToken}
          profile={activeClientProfile}
          allAvailableProfiles={clientPortalProfilesList}
          activeScenarioId={authRole === 'ADMIN' ? activeClientProfile.id : activeScenarioId}
          initialPrefill={loanPrefill}
          allowSimulation={isDemoSession || authRole === 'ADMIN'}
          onSwitchScenario={handleSwitchDemoScenario}
          onUpdateProfile={handleUpdateActiveProfile}
          onReplaceProfile={handleReplaceActiveClientProfile}
          onBackToPublicSite={() => setView('public')}
          onLogout={handleFullLogout}
          onReturnToAdmin={
            authRole === 'ADMIN'
              ? () => {
                  setView('admin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              : undefined
          }
        />
      ) : view === 'legal' ? (
        <LegalDocumentView
          docType={legalDoc}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSelectDocType={handleOpenLegalPage}
          onBackToPublicSite={exitToPublicSite}
          onOpenAuth={(mode) => handleOpenAuth(mode)}
        />
      ) : (
        <PublicSite
          theme={theme}
          onToggleTheme={toggleTheme}
          isLoggedIn={Boolean(authToken && activeClientProfile && authRole === 'CLIENT')}
          onOpenAuth={(mode, prefill) => handleOpenAuth(mode, prefill)}
          onEnterClientPortal={() => setView('client')}
          onOpenLegalPage={handleOpenLegalPage}
        />
      )}
    </MotionConfig>
  );
}
