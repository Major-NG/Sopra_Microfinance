import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiGetAdminStatus, apiLogin, apiSetupFirstAdmin } from '../../lib/apiClient';
import { SOPRA_LOGO_PATH } from '../PublicSite';
import { ThemeToggle } from '../ThemeToggle';

interface AdminAuthGateProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (token: string, displayName: string) => void;
  onBackToSite: () => void;
}

export function AdminAuthGate({
  theme,
  onToggleTheme,
  onAuthenticated,
  onBackToSite,
}: AdminAuthGateProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [adminConfigured, setAdminConfigured] = useState(true);

  const [displayName, setDisplayName] = useState('Administrateur Principal');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGetAdminStatus()
      .then((res) => {
        if (active) {
          setAdminConfigured(res.adminConfigured);
          setLoadingStatus(false);
        }
      })
      .catch(() => {
        if (active) {
          setAdminConfigured(true);
          setLoadingStatus(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!phone.trim() || !password) {
      setErrorMsg('Veuillez renseigner votre numéro/code téléphonique et votre mot de passe.');
      return;
    }

    if (!adminConfigured) {
      if (password.length < 8) {
        setErrorMsg('Le mot de passe administrateur doit contenir au moins 8 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('La confirmation du mot de passe ne correspond pas.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (!adminConfigured) {
        const res = await apiSetupFirstAdmin({
          phone: phone.trim(),
          password,
          displayName: displayName.trim() || 'Administrateur Principal',
        });
        onAuthenticated(res.token, res.displayName);
      } else {
        const res = await apiLogin(phone.trim(), password);
        if (res.role !== 'ADMIN') {
          setErrorMsg('Numéro de téléphone ou mot de passe incorrect.');
          return;
        }
        onAuthenticated(res.token, res.displayName);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Échec de l’authentification administrateur.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#DFE9E1] text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors">
      <header className="border-b border-[#C6D6CA] bg-[#EAF1EC]/95 backdrop-blur-md dark:border-[#1E3B25] dark:bg-[#0B190E]/90">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#173F1E] hover:underline dark:text-[#8CE9A8] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour au site</span>
          </button>

          <div className="flex items-center gap-2.5">
            <img
              src={SOPRA_LOGO_PATH}
              alt="SOPRA"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full object-cover border border-[#C6D6CA] dark:border-[#224129]"
            />
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="surface" />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-14 sm:px-6">
        <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-6 shadow-sm sm:p-8 dark:border-[#224129] dark:bg-[#0F2114]">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#173F1E] dark:text-[#8CE9A8]">
            {adminConfigured ? <Lock className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
            <span>{adminConfigured ? 'Accès restreint' : 'Initialisation unique'}</span>
          </div>

          <h1 className="mt-2 font-display text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            {adminConfigured
              ? 'Console interne SOPRA'
              : 'Configurer le premier compte administrateur'}
          </h1>

          <p className="mt-1.5 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
            {adminConfigured
              ? 'Saisissez votre identifiant téléphonique administrateur et votre mot de passe.'
              : 'Définissez votre numéro ou code téléphonique dédié (ex. +237 6... ou *99*6...) et votre mot de passe. Vous pourrez ensuite l’utiliser directement depuis l’écran Connexion habituel.'}
          </p>

          {loadingStatus ? (
            <div className="mt-6 py-8 text-center text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              Vérification de la configuration...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {!adminConfigured && (
                <div>
                  <label
                    htmlFor="admin-name"
                    className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                  >
                    Nom de l’administrateur
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex. Rony · Direction SOPRA"
                    className="mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-phone"
                  className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                >
                  Numéro ou code téléphonique administrateur
                </label>
                <input
                  id="admin-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+237 6XX XXX XXX ou *99*6XXXXXXXX"
                  className="mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-pwd"
                  className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                >
                  Mot de passe {adminConfigured ? '' : '(8 caractères minimum)'}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-pwd"
                    type={showPwd ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 pr-10 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label="Afficher ou masquer le mot de passe"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE] cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {!adminConfigured && (
                <div>
                  <label
                    htmlFor="admin-pwd-confirm"
                    className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                  >
                    Confirmer le mot de passe
                  </label>
                  <input
                    id="admin-pwd-confirm"
                    type={showPwd ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                  />
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#173F1E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
              >
                {submitting
                  ? 'Validation en cours...'
                  : adminConfigured
                    ? 'Accéder à la console'
                    : 'Créer le compte administrateur'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
