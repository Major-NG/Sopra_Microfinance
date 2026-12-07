import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  Loader2,
  Lock,
  MessageSquareCode,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import type { ClientProfile, IdentityDocument } from '../types/sopra';
import { DEMO_SCENARIOS } from '../data/mockClientData';
import { getTodayIsoYaounde } from '../lib/financeEngine';
import {
  apiConfirmPasswordRecovery,
  apiDemoLogin,
  apiGoogleSync,
  apiLogin,
  apiRegisterClient,
  apiSendOtp,
  apiUploadRegistrationFile,
  apiVerifyOtp,
  type UploadedFileMeta,
} from '../lib/apiClient';
import { auth, googleAuthProvider } from '../lib/firebase';
import { SOPRA_LOGO_PATH } from './PublicSite';
import { ThemeToggle } from './ThemeToggle';
import { ClientAvatar, pickRandomAvatarColor } from './ClientAvatar';

interface AuthViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  initialMode: 'login' | 'register';
  onBackToSite: () => void;
  onClientLogin: (params: {
    token: string;
    profile: ClientProfile;
    isDemo?: boolean;
    scenarioId?: string;
  }) => void;
  onAdminLogin: (params: { token: string; displayName: string }) => void;
}

const KNOWN_SPONSORS = [
  { id: 'SOP-CL-2026-014', name: 'Ange Fomena (UY1)' },
  { id: 'SOP-CL-2026-041', name: 'Joel Noumbi (UY1)' },
  { id: 'SOP-CL-2026-003', name: 'Aymara Claudie (Polytechnique)' },
];

export function AuthView({
  theme,
  onToggleTheme,
  initialMode,
  onBackToSite,
  onClientLogin,
  onAdminLogin,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'recovery'>(initialMode);

  // Login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [demoLoadingId, setDemoLoadingId] = useState<string | null>(null);

  // Recovery state
  const [recoveryPhone, setRecoveryPhone] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'PHONE' | 'CODE' | 'DONE'>('PHONE');
  const [recoveryChallengeId, setRecoveryChallengeId] = useState<string | null>(null);
  const [recoveryDeliveryMode, setRecoveryDeliveryMode] = useState<'WHATSAPP_CLOUD' | 'SIMULATION'>('SIMULATION');
  const [recoveryDevCode, setRecoveryDevCode] = useState<string | null>(null);
  const [recoveryOtpInput, setRecoveryOtpInput] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoverySecondsLeft, setRecoverySecondsLeft] = useState(300);
  const [recoveryResendCooldown, setRecoveryResendCooldown] = useState(0);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  // Register multi-step state (1: Personal info, 2: KYC + Sponsor + CGU, 3: WhatsApp OTP verification)
  const [regStep, setRegStep] = useState<1 | 2 | 3>(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarColor] = useState<string>(() => pickRandomAvatarColor());
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [docType, setDocType] = useState<IdentityDocument['type']>('CNI');
  const [docNumber, setDocNumber] = useState('');
  const [address, setAddress] = useState('');
  const [institution, setInstitution] = useState('');
  const [password, setPassword] = useState('');

  // Step 2 KYC & Sponsor
  const [primaryUpload, setPrimaryUpload] = useState<UploadedFileMeta | null>(null);
  const [studentUpload, setStudentUpload] = useState<UploadedFileMeta | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<'primary' | 'student' | null>(null);
  const [sponsorSearch, setSponsorSearch] = useState('');
  const [selectedSponsorId, setSelectedSponsorId] = useState('');
  const [acceptCgu, setAcceptCgu] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [confirmTruth, setConfirmTruth] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Step 3 Server-backed OTP
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'WHATSAPP_CLOUD' | 'SIMULATION'>('SIMULATION');
  const [otpDevCode, setOtpDevCode] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [otpAttemptsLeft, setOtpAttemptsLeft] = useState(3);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpError, setOtpError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'register' || regStep !== 3) return;
    const timer = window.setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, regStep]);

  useEffect(() => {
    if (mode !== 'recovery' || recoveryStep !== 'CODE') return;
    const timer = window.setInterval(() => {
      setRecoverySecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setRecoveryResendCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, recoveryStep]);

  const dispatchRegistrationOtp = async (): Promise<boolean> => {
    setOtpSending(true);
    setOtpError(null);
    setRegError(null);
    try {
      const res = await apiSendOtp(phone.trim(), 'REGISTER');
      setOtpChallengeId(res.challengeId);
      setOtpDeliveryMode(res.deliveryMode);
      setOtpDevCode(res.devCode ?? null);
      setOtpAttemptsLeft(3);
      setOtpSecondsLeft(res.expiresInSeconds || 300);
      setResendCooldown(30);
      setOtpInput('');
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible d’envoyer le code de vérification WhatsApp.';
      setRegError(msg);
      setOtpError(msg);
      return false;
    } finally {
      setOtpSending(false);
    }
  };

  const handleRecoverySendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setRecoveryError(null);
    if (!recoveryPhone.trim()) {
      setRecoveryError('Veuillez saisir votre numéro de téléphone enregistré.');
      return;
    }

    setRecoverySubmitting(true);
    try {
      const res = await apiSendOtp(recoveryPhone.trim(), 'PASSWORD_RESET');
      setRecoveryChallengeId(res.challengeId);
      setRecoveryDeliveryMode(res.deliveryMode);
      setRecoveryDevCode(res.devCode ?? null);
      setRecoverySecondsLeft(res.expiresInSeconds || 300);
      setRecoveryResendCooldown(30);
      setRecoveryOtpInput('');
      setRecoveryStep('CODE');
    } catch (err) {
      setRecoveryError(
        err instanceof Error
          ? err.message
          : 'Impossible d’envoyer le code de récupération pour ce numéro.'
      );
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handleRecoveryConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    if (!recoveryChallengeId) {
      setRecoveryError('Session de récupération expirée. Demandez un nouveau code.');
      return;
    }
    if (!/^\d{6}$/.test(recoveryOtpInput.trim())) {
      setRecoveryError('Veuillez saisir le code OTP à 6 chiffres.');
      return;
    }
    if (recoveryNewPassword.length < 6) {
      setRecoveryError('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setRecoverySubmitting(true);
    try {
      const verified = await apiVerifyOtp(recoveryChallengeId, recoveryOtpInput.trim());
      const confirmed = await apiConfirmPasswordRecovery({
        challengeId: recoveryChallengeId,
        verifiedToken: verified.verifiedToken,
        newPassword: recoveryNewPassword,
      });
      setLoginPhone(confirmed.phone || recoveryPhone.trim());
      setRecoveryNewPassword('');
      setRecoveryOtpInput('');
      setRecoveryStep('DONE');
    } catch (err) {
      setRecoveryError(
        err instanceof Error ? err.message : 'Échec de la réinitialisation du mot de passe.'
      );
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!loginPhone.trim() || !loginPassword.trim()) {
      setLoginError('Veuillez saisir votre numéro de téléphone et votre mot de passe.');
      return;
    }

    setLoginSubmitting(true);
    try {
      const res = await apiLogin(loginPhone.trim(), loginPassword);
      if (res.role === 'ADMIN') {
        onAdminLogin({ token: res.token, displayName: res.displayName });
        return;
      }
      if (res.profile) {
        onClientLogin({ token: res.token, profile: res.profile, isDemo: false });
      }
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Numéro de téléphone ou mot de passe incorrect.'
      );
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoginError(null);
    setLoginSubmitting(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const synced = await apiGoogleSync(idToken);
      if (synced.role === 'ADMIN') {
        onAdminLogin({ token: idToken, displayName: synced.displayName });
        return;
      }
      if (synced.profile) {
        onClientLogin({ token: idToken, profile: synced.profile, isDemo: false });
      }
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Impossible de finaliser la connexion Google pour le moment.'
      );
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleDemoScenarioClick = async (scenarioId: string) => {
    setLoginError(null);
    setDemoLoadingId(scenarioId);
    try {
      const res = await apiDemoLogin(scenarioId);
      if (res.profile) {
        onClientLogin({
          token: res.token,
          profile: res.profile,
          isDemo: true,
          scenarioId,
        });
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Impossible de charger ce profil.');
    } finally {
      setDemoLoadingId(null);
    }
  };

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !phone.trim() ||
      !docNumber.trim() ||
      !address.trim() ||
      !institution.trim() ||
      password.length < 6
    ) {
      setRegError(
        'Veuillez compléter tous les champs obligatoires (mot de passe de 6 caractères minimum).'
      );
      return;
    }
    setRegStep(2);
  };

  const handleStep2Next = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    if (uploadingDoc !== null) {
      setRegError('Veuillez patienter pendant la fin du téléversement du fichier.');
      return;
    }
    if (!primaryUpload) {
      setRegError('Veuillez téléverser votre pièce d’identité principale (JPG, PNG ou PDF).');
      return;
    }
    if (!acceptCgu || !acceptPrivacy || !confirmTruth) {
      setRegError(
        'Vous devez accepter les CGU, la politique de confidentialité et certifier l’exactitude de vos informations.'
      );
      return;
    }
    const ok = await dispatchRegistrationOtp();
    if (ok) {
      setRegStep(3);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError(null);

    if (otpSecondsLeft <= 0) {
      setOtpError('Ce code OTP a expiré. Demandez un nouveau code.');
      return;
    }
    if (otpAttemptsLeft <= 0) {
      setOtpError('Nombre maximal de tentatives atteint. Demandez un nouveau code.');
      return;
    }
    if (!otpChallengeId) {
      setOtpError('Session OTP introuvable. Veuillez demander un nouveau code.');
      return;
    }
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setOtpError('Veuillez saisir le code OTP à 6 chiffres.');
      return;
    }

    if (!primaryUpload) {
      setOtpError('Pièce d’identité principale manquante. Revenez à l’étape précédente.');
      return;
    }

    const todayIso = getTodayIsoYaounde();
    const newId = `SOP-CL-${todayIso.slice(0, 4)}-${Math.floor(100 + Math.random() * 899)}`;
    const docs: IdentityDocument[] = [
      {
        id: `DOC-${Date.now()}-1`,
        type: docType,
        documentNumber: docNumber.trim(),
        fileName: primaryUpload.originalName,
        fileId: primaryUpload.fileId,
        mimeType: primaryUpload.mimeType,
        sizeBytes: primaryUpload.sizeBytes,
        uploadedAt: todayIso,
        status: 'EN_ATTENTE',
      },
    ];
    if (studentUpload) {
      docs.push({
        id: `DOC-${Date.now()}-2`,
        type: 'CARTE_ETUDIANT',
        documentNumber: 'JUSTIF-COMP',
        fileName: studentUpload.originalName,
        fileId: studentUpload.fileId,
        mimeType: studentUpload.mimeType,
        sizeBytes: studentUpload.sizeBytes,
        uploadedAt: todayIso,
        status: 'EN_ATTENTE',
      });
    }

    const profile: ClientProfile = {
      id: newId,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      avatarUrl: avatarUrl || undefined,
      avatarColor,
      phone: phone.trim(),
      email: email.trim() || undefined,
      birthDate: birthDate || undefined,
      address: address.trim(),
      institutionOrActivity: institution.trim(),
      sponsorId: selectedSponsorId || undefined,
      registeredAt: todayIso,
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: 'CGU v1.0',
      verificationStatus: 'EN_ATTENTE',
      verificationNote:
        'Compte créé et numéro WhatsApp validé. Votre dossier d’identité est en file d’attente de vérification.',
      accountStatus: 'ACTIF',
      repaidLoansCount: 0,
      trustLevelLabel: 'Palier Initial',
      borrowingCeiling: 20000,
      documents: docs,
      loans: [],
      loanRequests: [],
      notifications: [
        {
          id: `NOTIF-${Date.now()}`,
          title: 'Bienvenue sur SOPRA',
          message:
            'Votre numéro a été vérifié par code OTP. Votre dossier est désormais en attente de validation d’identité par l’administration.',
          category: 'IDENTITE',
          createdAt: `${todayIso} 10:00`,
          read: false,
        },
      ],
      sensitiveChangeRequests: [],
    };

    const pendingUploads: { fileId: string; uploadToken: string }[] = [];
    if (primaryUpload.uploadToken) {
      pendingUploads.push({ fileId: primaryUpload.fileId, uploadToken: primaryUpload.uploadToken });
    }
    if (studentUpload?.uploadToken) {
      pendingUploads.push({ fileId: studentUpload.fileId, uploadToken: studentUpload.uploadToken });
    }

    setRegSubmitting(true);
    try {
      const verified = await apiVerifyOtp(otpChallengeId, otpInput.trim());
      const res = await apiRegisterClient(profile, password, pendingUploads, {
        challengeId: otpChallengeId,
        verifiedToken: verified.verifiedToken,
      });
      if (res.profile) {
        onClientLogin({ token: res.token, profile: res.profile, isDemo: false });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur lors de la création de votre compte.';
      const remainingMatch = message.match(/reste (\d+) tentative/i);
      if (remainingMatch) {
        setOtpAttemptsLeft(Number(remainingMatch[1]));
      } else if (message.toLowerCase().includes('bloqué')) {
        setOtpAttemptsLeft(0);
      }
      setOtpError(message);
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleRegistrationFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'primary' | 'student'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRegError(null);
    setUploadingDoc(kind);
    try {
      const uploaded = await apiUploadRegistrationFile(file);
      if (kind === 'primary') {
        setPrimaryUpload(uploaded);
      } else {
        setStudentUpload(uploaded);
      }
    } catch (err) {
      setRegError(
        err instanceof Error ? err.message : 'Erreur lors du téléversement du fichier.'
      );
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setRegError('Photo de profil : utilisez uniquement JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setRegError('La photo de profil dépasse la limite autorisée de 5 Mo.');
      return;
    }
    setRegError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const filteredSponsors = KNOWN_SPONSORS.filter(
    (s) =>
      s.id.toLowerCase().includes(sponsorSearch.toLowerCase()) ||
      s.name.toLowerCase().includes(sponsorSearch.toLowerCase())
  );

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 text-sm text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:placeholder:text-[#A8C2AE]/50 dark:focus:border-[#8CE9A8]';

  const compactInputClass =
    'mt-1 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-sm text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:placeholder:text-[#A8C2AE]/50 dark:focus:border-[#8CE9A8]';

  return (
    <div className="min-h-screen bg-[#DFE9E1] text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors">
      {/* Simple top return bar */}
      <header className="sticky top-0 z-20 border-b border-[#C6D6CA] bg-[#EAF1EC]/95 backdrop-blur-md dark:border-[#1E3B25] dark:bg-[#0C1B10]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full px-3 text-sm font-semibold text-[#4B604F] hover:bg-[#DFE9E1] hover:text-[#173F1E] dark:text-[#A8C2AE] dark:hover:bg-[#132919] dark:hover:text-[#ECF5EE] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Retour au site public</span>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="surface" />
            <div className="flex items-center gap-2">
              <img
                src={SOPRA_LOGO_PATH}
                alt="Logo SOPRA"
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-xl object-cover border border-[#C6D6CA] dark:border-[#224129]"
              />
              <span className="font-display text-base font-extrabold text-[#173F1E] dark:text-[#B5F4C8]">
                SOPRA
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 gap-8 lg:grid-cols-12"
        >
          {/* Left column: Auth Card */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-6 sm:p-8 shadow-sm dark:border-[#224129] dark:bg-[#0F2114]">
              {/* Mode switcher */}
              {mode !== 'recovery' && (
                <div className="grid grid-cols-2 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0A180D]">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className={`min-h-[40px] rounded-full text-sm font-semibold transition-all cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[#173F1E] text-white shadow-xs dark:bg-[#173F1E] dark:text-white'
                        : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                    }`}
                  >
                    Se connecter
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className={`min-h-[40px] rounded-full text-sm font-semibold transition-all cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[#173F1E] text-white shadow-xs dark:bg-[#173F1E] dark:text-white'
                        : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                    }`}
                  >
                    Créer un compte
                  </button>
                </div>
              )}

              {/* LOGIN FORM */}
              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                      Accès à votre espace client
                    </h1>
                    <p className="mt-1 text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                      Connectez-vous avec votre numéro de téléphone enregistré.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="login-phone"
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Numéro de téléphone
                    </label>
                    <input
                      id="login-phone"
                      type="tel"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="+237 6XX XXX XXX"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="login-pwd"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Mot de passe
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryPhone(loginPhone);
                          setRecoveryStep('PHONE');
                          setRecoveryChallengeId(null);
                          setRecoveryDevCode(null);
                          setRecoveryOtpInput('');
                          setRecoveryNewPassword('');
                          setRecoveryError(null);
                          setMode('recovery');
                        }}
                        className="text-xs font-semibold text-[#173F1E] hover:underline dark:text-[#8CE9A8] cursor-pointer"
                      >
                        Accès oublié ?
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        id="login-pwd"
                        type={showPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3.5 py-2.5 pr-10 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label="Afficher ou masquer le mot de passe"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {loginError && (
                    <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                      {loginError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loginSubmitting}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#173F1E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] dark:hover:bg-[#9BE9B3] cursor-pointer"
                  >
                    {loginSubmitting ? 'Connexion en cours...' : 'Se connecter à mon espace'}
                  </button>

                  <div className="relative py-2">
                    <div className="absolute inset-0 flex items-center" aria-hidden="true">
                      <div className="w-full border-t border-[#C6D6CA] dark:border-[#224129]" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-[#EEF4EF] px-2.5 text-[#4B604F] dark:bg-[#0F2114] dark:text-[#A8C2AE]">
                        ou
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={loginSubmitting}
                    onClick={handleGoogleSignIn}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#C6D6CA] bg-[#F5F8F6] px-5 py-2 text-sm font-semibold text-[#152819] transition-colors hover:bg-[#E2ECE4] disabled:opacity-60 dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
                  >
                    <span>Continuer avec Google</span>
                  </button>
                </form>
              )}

              {/* RECOVERY VIEW */}
              {mode === 'recovery' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#173F1E] hover:underline dark:text-[#8CE9A8] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Retour à la connexion
                  </button>
                  <h1 className="font-display text-2xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Récupération de votre accès
                  </h1>
                  <p className="text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                    Un code à usage unique est généré et vérifié par le serveur SOPRA via WhatsApp
                    avant la mise à jour de votre mot de passe.
                  </p>

                  {recoveryStep === 'PHONE' && (
                    <form onSubmit={handleRecoverySendOtp} className="space-y-3">
                      <div>
                        <label
                          htmlFor="rec-phone"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Numéro de téléphone client *
                        </label>
                        <input
                          id="rec-phone"
                          type="tel"
                          value={recoveryPhone}
                          onChange={(e) => setRecoveryPhone(e.target.value)}
                          placeholder="+237 6XX XXX XXX"
                          className={inputClass}
                        />
                      </div>
                      {recoveryError && (
                        <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                          {recoveryError}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={recoverySubmitting}
                        className="min-h-[46px] w-full rounded-full bg-[#173F1E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        {recoverySubmitting
                          ? 'Envoi du code en cours...'
                          : 'Envoyer un code de récupération'}
                      </button>
                    </form>
                  )}

                  {recoveryStep === 'CODE' && (
                    <form onSubmit={handleRecoveryConfirm} className="space-y-4">
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                        <div className="flex items-start gap-3">
                          <MessageSquareCode className="mt-0.5 h-5 w-5 shrink-0 text-[#173F1E] dark:text-[#8CE9A8]" />
                          <div className="text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                            {recoveryDeliveryMode === 'WHATSAPP_CLOUD' ? (
                              <>
                                <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                  Code de récupération envoyé par WhatsApp
                                </p>
                                <p className="mt-1">
                                  Consultez vos messages WhatsApp sur le{' '}
                                  <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                    {recoveryPhone}
                                  </span>
                                  .
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                  Mode vérification serveur (WhatsApp Cloud non activé)
                                </p>
                                <p className="mt-1">
                                  Un code temporaire a été généré côté serveur pour le{' '}
                                  <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                    {recoveryPhone}
                                  </span>
                                  {recoveryDevCode ? (
                                    <>
                                      {' '}
                                      :{' '}
                                      <span className="font-mono text-sm font-bold text-[#173F1E] dark:text-[#FFD11A]">
                                        {recoveryDevCode}
                                      </span>
                                    </>
                                  ) : (
                                    '.'
                                  )}
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="rec-otp"
                            className="font-semibold text-[#152819] dark:text-[#ECF5EE]"
                          >
                            Code OTP à 6 chiffres *
                          </label>
                          <span className="font-mono tabular-nums text-[#4B604F] dark:text-[#A8C2AE]">
                            Validité : {Math.floor(recoverySecondsLeft / 60)}:
                            {String(recoverySecondsLeft % 60).padStart(2, '0')}
                          </span>
                        </div>
                        <input
                          id="rec-otp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={recoveryOtpInput}
                          onChange={(e) => setRecoveryOtpInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="000000"
                          className="mt-1.5 w-full rounded-2xl border border-[#BCCDC0] bg-[#F5F8F6] px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="rec-new-pwd"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Nouveau mot de passe (min. 6 caractères) *
                        </label>
                        <input
                          id="rec-new-pwd"
                          type="password"
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className={inputClass}
                        />
                      </div>

                      {recoveryError && (
                        <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                          {recoveryError}
                        </p>
                      )}

                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <button
                          type="button"
                          disabled={recoveryResendCooldown > 0 || recoverySubmitting}
                          onClick={() => handleRecoverySendOtp()}
                          className="min-h-[46px] rounded-full border border-[#C6D6CA] px-5 py-2 text-xs font-semibold text-[#152819] disabled:opacity-50 hover:bg-[#E2ECE4] dark:border-[#224129] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
                        >
                          {recoveryResendCooldown > 0
                            ? `Renvoyer (${recoveryResendCooldown}s)`
                            : 'Renvoyer un code'}
                        </button>
                        <button
                          type="submit"
                          disabled={recoverySubmitting}
                          className="flex min-h-[46px] flex-1 items-center justify-center rounded-full bg-[#173F1E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                        >
                          {recoverySubmitting
                            ? 'Validation en cours...'
                            : 'Enregistrer le nouveau mot de passe'}
                        </button>
                      </div>
                    </form>
                  )}

                  {recoveryStep === 'DONE' && (
                    <div className="space-y-4 rounded-2xl border border-[#179A22]/30 bg-[#E2ECE4] p-5 dark:border-[#6EE779]/30 dark:bg-[#0A180D]">
                      <p className="font-display text-base font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                        Mot de passe mis à jour avec succès
                      </p>
                      <p className="text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                        Vous pouvez maintenant vous connecter à votre espace SOPRA avec votre
                        nouveau mot de passe.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setLoginPassword('');
                          setLoginError(null);
                          setMode('login');
                        }}
                        className="min-h-[44px] w-full rounded-full bg-[#173F1E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        Me connecter maintenant
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* REGISTER MULTI-STEP */}
              {mode === 'register' && (
                <div className="mt-6">
                  <div className="flex items-center justify-between border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                    <div>
                      <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
                        Inscription client SOPRA
                      </h1>
                      <p className="mt-0.5 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                        Étape {regStep} sur 3 —{' '}
                        {regStep === 1
                          ? 'Informations personnelles'
                          : regStep === 2
                            ? 'Pièces justificatives & conditions'
                            : 'Vérification OTP WhatsApp'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                      {[1, 2, 3].map((s) => (
                        <span
                          key={s}
                          className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                            regStep === s
                              ? 'border-[#173F1E] bg-[#173F1E] text-white dark:border-[#B5F4C8] dark:bg-[#B5F4C8] dark:text-[#071109]'
                              : regStep > s
                                ? 'border-[#179A22] bg-[#E2ECE4] text-[#179A22] dark:border-[#6EE779] dark:bg-[#132919] dark:text-[#6EE779]'
                                : 'border-[#C6D6CA] bg-[#F5F8F6] text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]'
                          }`}
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Step 1: Personal Info */}
                  {regStep === 1 && (
                    <form onSubmit={handleStep1Next} className="mt-5 space-y-3.5">
                      {/* Optional Profile Photo with Live Initials Fallback Preview */}
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-3.5 dark:border-[#224129] dark:bg-[#0A180D]">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <ClientAvatar
                            firstName={firstName || 'A'}
                            lastName={lastName || 'C'}
                            avatarUrl={avatarUrl || undefined}
                            avatarColor={avatarColor}
                            size="lg"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              Photo de profil (facultative)
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#4B604F] dark:text-[#A8C2AE]">
                              Sans photo, vos initiales (1er prénom + nom) s’afficheront automatiquement.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8]">
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{avatarUrl ? 'Changer' : 'Ajouter'}</span>
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp"
                              className="hidden"
                              onChange={handleAvatarUpload}
                            />
                          </label>
                          {avatarUrl && (
                            <button
                              type="button"
                              onClick={() => setAvatarUrl('')}
                              aria-label="Retirer la photo de profil"
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#B91C1C]/30 bg-[#F9E8E8] px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/30 dark:bg-[#260D10] dark:text-[#F87171] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Retirer</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="r-first" className="block text-xs font-semibold">
                            Prénom(s) *
                          </label>
                          <input
                            id="r-first"
                            type="text"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            placeholder="Ex : Aymara Claudie"
                            className={compactInputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="r-last" className="block text-xs font-semibold">
                            Nom *
                          </label>
                          <input
                            id="r-last"
                            type="text"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            placeholder="Ex : Fomena"
                            className={compactInputClass}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="r-phone" className="block text-xs font-semibold">
                            Numéro WhatsApp / Mobile *
                          </label>
                          <input
                            id="r-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+237 6XX XXX XXX"
                            className={compactInputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="r-email" className="block text-xs font-semibold">
                            Adresse e-mail (facultative)
                          </label>
                          <input
                            id="r-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="aymara@uy1.cm"
                            className={compactInputClass}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label htmlFor="r-birth" className="block text-xs font-semibold">
                            Date de naissance
                          </label>
                          <input
                            id="r-birth"
                            type="date"
                            value={birthDate}
                            onChange={(e) => setBirthDate(e.target.value)}
                            className={compactInputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="r-doctype" className="block text-xs font-semibold">
                            Type de pièce *
                          </label>
                          <select
                            id="r-doctype"
                            value={docType}
                            onChange={(e) =>
                              setDocType(e.target.value as IdentityDocument['type'])
                            }
                            className={compactInputClass}
                          >
                            <option value="CNI">CNI</option>
                            <option value="CARTE_ETUDIANT">Carte d’étudiant</option>
                            <option value="AUTRE">Autre document officiel</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="r-docnum" className="block text-xs font-semibold">
                            N° de la pièce *
                          </label>
                          <input
                            id="r-docnum"
                            type="text"
                            value={docNumber}
                            onChange={(e) => setDocNumber(e.target.value)}
                            placeholder="CE-112233445"
                            className={compactInputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="r-addr" className="block text-xs font-semibold">
                          Adresse / Quartier de résidence *
                        </label>
                        <input
                          id="r-addr"
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Ex : Ngoa-Ekellé, Yaoundé"
                          className={compactInputClass}
                        />
                      </div>

                      <div>
                        <label htmlFor="r-inst" className="block text-xs font-semibold">
                          Établissement scolaire ou activité *
                        </label>
                        <input
                          id="r-inst"
                          type="text"
                          value={institution}
                          onChange={(e) => setInstitution(e.target.value)}
                          placeholder="Ex : Université de Yaoundé I — Licence 3"
                          className={compactInputClass}
                        />
                      </div>

                      <div>
                        <label htmlFor="r-pwd" className="block text-xs font-semibold">
                          Mot de passe (min. 6 caractères) *
                        </label>
                        <input
                          id="r-pwd"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className={compactInputClass}
                        />
                      </div>

                      {regError && (
                        <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                          {regError}
                        </p>
                      )}

                      <button
                        type="submit"
                        className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#173F1E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                      >
                        Continuer vers les pièces justificatives
                      </button>
                    </form>
                  )}

                  {/* Step 2: Documents, Sponsor, CGU */}
                  {regStep === 2 && (
                    <form onSubmit={handleStep2Next} className="mt-5 space-y-4">
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 space-y-3 dark:border-[#224129] dark:bg-[#0A180D]">
                        <p className="text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]">
                          Pièces justificatives (JPG, PNG ou PDF · max 5 Mo)
                        </p>
                        <div>
                          <label className="block text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                            Pièce d’identité principale ({docType}) *
                          </label>
                          <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 dark:border-[#224129] dark:bg-[#0F2114]">
                            <span className="truncate font-mono text-xs text-[#152819] dark:text-[#ECF5EE]">
                              {uploadingDoc === 'primary'
                                ? 'Téléversement en cours...'
                                : primaryUpload
                                  ? `${primaryUpload.originalName} (${Math.max(1, Math.round(primaryUpload.sizeBytes / 1024))} Ko)`
                                  : 'Aucun fichier sélectionné'}
                            </span>
                            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#E2ECE4] px-3 py-1 text-xs font-semibold text-[#173F1E] border border-[#C6D6CA] hover:bg-[#E9EFEA] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8]">
                              {uploadingDoc === 'primary' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileUp className="h-3.5 w-3.5" />
                              )}
                              <span>{primaryUpload ? 'Remplacer' : 'Choisir'}</span>
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,.pdf"
                                disabled={uploadingDoc !== null}
                                className="hidden"
                                onChange={(e) => handleRegistrationFileUpload(e, 'primary')}
                              />
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                            Carte d’étudiant / justificatif complémentaire (facultatif)
                          </label>
                          <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 dark:border-[#224129] dark:bg-[#0F2114]">
                            <span className="truncate font-mono text-xs text-[#152819] dark:text-[#ECF5EE]">
                              {uploadingDoc === 'student'
                                ? 'Téléversement en cours...'
                                : studentUpload
                                  ? `${studentUpload.originalName} (${Math.max(1, Math.round(studentUpload.sizeBytes / 1024))} Ko)`
                                  : 'Aucun fichier'}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {studentUpload && (
                                <button
                                  type="button"
                                  onClick={() => setStudentUpload(null)}
                                  aria-label="Retirer le justificatif complémentaire"
                                  className="inline-flex items-center rounded-full border border-[#B91C1C]/30 bg-[#F9E8E8] p-1 text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/30 dark:bg-[#260D10] dark:text-[#F87171] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#E2ECE4] px-3 py-1 text-xs font-semibold text-[#173F1E] border border-[#C6D6CA] hover:bg-[#E9EFEA] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8]">
                                {uploadingDoc === 'student' ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <FileUp className="h-3.5 w-3.5" />
                                )}
                                <span>{studentUpload ? 'Remplacer' : 'Choisir'}</span>
                                <input
                                  type="file"
                                  accept=".jpg,.jpeg,.png,.pdf"
                                  disabled={uploadingDoc !== null}
                                  className="hidden"
                                  onChange={(e) => handleRegistrationFileUpload(e, 'student')}
                                />
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Sponsor search */}
                      <div className="rounded-2xl border border-[#C6D6CA] p-4 dark:border-[#224129]">
                        <label
                          htmlFor="r-sponsor"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Parrain ou référence SOPRA (facultatif)
                        </label>
                        <p className="mt-0.5 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                          Référence uniquement informative. N’accorde aucune commission ni hausse
                          automatique de plafond.
                        </p>
                        <input
                          id="r-sponsor"
                          type="text"
                          value={sponsorSearch}
                          onChange={(e) => setSponsorSearch(e.target.value)}
                          placeholder="Rechercher par ID client (ex : SOP-CL-2026-014) ou nom"
                          className={compactInputClass}
                        />
                        {sponsorSearch.trim().length > 0 && (
                          <div className="mt-2 divide-y divide-[#C6D6CA] rounded-xl border border-[#C6D6CA] overflow-hidden dark:divide-[#224129] dark:border-[#224129]">
                            {filteredSponsors.length === 0 ? (
                              <p className="px-3 py-2 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                                Aucun parrain trouvé pour cette recherche.
                              </p>
                            ) : (
                              filteredSponsors.map((sp) => (
                                <button
                                  key={sp.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSponsorId(sp.id);
                                    setSponsorSearch(`${sp.id} — ${sp.name}`);
                                  }}
                                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#E2ECE4] dark:hover:bg-[#132919] cursor-pointer"
                                >
                                  <span className="font-medium text-[#152819] dark:text-[#ECF5EE]">
                                    {sp.name}
                                  </span>
                                  <span className="font-mono text-[#173F1E] dark:text-[#8CE9A8]">
                                    {sp.id}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                        {selectedSponsorId && (
                          <p className="mt-1.5 text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
                            Parrain sélectionné : {selectedSponsorId}
                          </p>
                        )}
                      </div>

                      {/* Consents */}
                      <div className="space-y-2.5 text-xs text-[#152819] dark:text-[#ECF5EE]">
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={acceptCgu}
                            onChange={(e) => setAcceptCgu(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#173F1E] dark:accent-[#B5F4C8]"
                          />
                          <span>
                            J’ai lu et j’accepte les Conditions Générales d’Utilisation et de Prêt
                            (CGU v1.0).
                          </span>
                        </label>
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={acceptPrivacy}
                            onChange={(e) => setAcceptPrivacy(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#173F1E] dark:accent-[#B5F4C8]"
                          />
                          <span>
                            J’accepte la Politique de confidentialité et le traitement sécurisé de mes
                            documents d’identité.
                          </span>
                        </label>
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmTruth}
                            onChange={(e) => setConfirmTruth(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#173F1E] dark:accent-[#B5F4C8]"
                          />
                          <span>Je certifie l’exactitude des informations personnelles fournies.</span>
                        </label>
                      </div>

                      {regError && (
                        <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                          {regError}
                        </p>
                      )}

                      <div className="flex gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setRegStep(1)}
                          className="min-h-[46px] rounded-full border border-[#C6D6CA] px-5 py-2 text-sm font-semibold text-[#152819] hover:bg-[#E2ECE4] dark:border-[#224129] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
                        >
                          Retour
                        </button>
                        <button
                          type="submit"
                          disabled={otpSending}
                          className="flex min-h-[46px] flex-1 items-center justify-center rounded-full bg-[#173F1E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0E2B13] disabled:opacity-60 dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                        >
                          {otpSending ? 'Envoi du code...' : 'Envoyer le code OTP WhatsApp'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Step 3: Server-backed WhatsApp OTP */}
                  {regStep === 3 && (
                    <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                      <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]">
                        <div className="flex items-start gap-3">
                          <MessageSquareCode className="mt-0.5 h-5 w-5 shrink-0 text-[#173F1E] dark:text-[#8CE9A8]" />
                          <div className="text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                            {otpDeliveryMode === 'WHATSAPP_CLOUD' ? (
                              <>
                                <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                  Code de vérification envoyé sur WhatsApp
                                </p>
                                <p className="mt-1">
                                  Un code OTP à 6 chiffres vient d’être transmis sur le numéro{' '}
                                  <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                    {phone}
                                  </span>
                                  . Saisissez-le ci-dessous dans les 5 minutes.
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                  Vérification WhatsApp OTP (mode démonstration serveur)
                                </p>
                                <p className="mt-1">
                                  Ce code est généré et validé de façon sécurisée côté serveur pour
                                  le{' '}
                                  <span className="font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                                    {phone}
                                  </span>
                                  {otpDevCode ? (
                                    <>
                                      . Utilisez le code temporaire :{' '}
                                      <span className="font-mono text-sm font-bold text-[#173F1E] dark:text-[#FFD11A]">
                                        {otpDevCode}
                                      </span>
                                    </>
                                  ) : (
                                    '.'
                                  )}
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="otp-code"
                            className="font-semibold text-[#152819] dark:text-[#ECF5EE]"
                          >
                            Code de vérification à 6 chiffres
                          </label>
                          <span className="font-mono tabular-nums text-[#4B604F] dark:text-[#A8C2AE]">
                            Validité : {Math.floor(otpSecondsLeft / 60)}:
                            {String(otpSecondsLeft % 60).padStart(2, '0')} · {otpAttemptsLeft} essai(s)
                          </span>
                        </div>
                        <input
                          id="otp-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="000000"
                          className="mt-1.5 w-full rounded-2xl border border-[#BCCDC0] bg-[#F5F8F6] px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE] dark:focus:border-[#8CE9A8]"
                        />
                      </div>

                      {otpError && (
                        <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                          {otpError}
                        </p>
                      )}

                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <button
                          type="button"
                          disabled={resendCooldown > 0 || otpSending}
                          onClick={dispatchRegistrationOtp}
                          className="min-h-[46px] rounded-full border border-[#C6D6CA] px-5 py-2 text-xs font-semibold text-[#152819] disabled:opacity-50 hover:bg-[#E2ECE4] dark:border-[#224129] dark:text-[#ECF5EE] dark:hover:bg-[#132919] cursor-pointer"
                        >
                          {otpSending
                            ? 'Envoi...'
                            : resendCooldown > 0
                              ? `Renvoyer (${resendCooldown}s)`
                              : 'Renvoyer un nouveau code'}
                        </button>
                        <button
                          type="submit"
                          disabled={regSubmitting}
                          className="flex min-h-[46px] flex-1 items-center justify-center rounded-full bg-[#F5A600] px-5 py-2 text-sm font-bold text-[#152819] hover:bg-[#FFD11A] disabled:opacity-60 cursor-pointer"
                        >
                          {regSubmitting
                            ? 'Création du compte...'
                            : 'Valider et créer mon compte'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Prototype Quick Scenarios & Security Guarantees */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] p-6 dark:border-[#224129] dark:bg-[#0F2114]">
              <div className="flex items-center gap-2 text-sm font-bold text-[#173F1E] dark:text-[#8CE9A8]">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>Accès rapide aux profils de maquette</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Pour tester immédiatement toutes les situations prévues au cahier des charges,
                sélectionnez un profil client type :
              </p>

              <div className="mt-4 space-y-2.5">
                {DEMO_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={demoLoadingId !== null}
                    onClick={() => handleDemoScenarioClick(sc.id)}
                    className="w-full rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-3.5 text-left transition-all hover:border-[#173F1E] hover:bg-[#F5F8F6] disabled:opacity-60 dark:border-[#224129] dark:bg-[#0A180D] dark:hover:border-[#8CE9A8] dark:hover:bg-[#132919] cursor-pointer"
                  >
                    <p className="font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                      {sc.label}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                      {sc.shortDesc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-[#173F1E] bg-[#173F1E] p-6 text-white dark:border-[#224129] dark:bg-[#0E2B13]">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Lock className="h-4 w-4 text-[#FFD11A]" aria-hidden="true" />
                <span>Sécurité & confidentialité client</span>
              </div>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-white/85">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFD11A]" />
                  <span>Un client n’accède jamais aux comptes ni aux dossiers d’autres clients.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFD11A]" />
                  <span>
                    Les codes OTP sont à usage unique, limités en durée et ne sont jamais conservés
                    en clair dans les journaux.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
