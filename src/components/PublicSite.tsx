import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  addCalendarDays,
  calculateInterest,
  formatFcfa,
  formatShortDate,
  getTodayIsoYaounde,
  SOPRA_FINANCE_PARAMS,
  TRUST_TIERS,
} from '../lib/financeEngine';
import type { LegalDocType } from './LegalDocumentView';
import { ThemeToggle } from './ThemeToggle';
import coinsLedgerImg from '../assets/images/service_coins_ledger_1796581809900.jpg';
import calculatorImg from '../assets/images/service_real_calculator_1796581810456.jpg';
import studentYaoundeImg from '../assets/images/lifestyle_student_yaounde_1796581811597.jpg';
import ascendingBlocksImg from '../assets/images/trust_ascending_blocks_1796581811127.jpg';
import heroStudentsImg from '../assets/images/hero_sopra_students_1796578858309.jpg';
import mobileTrustImg from '../assets/images/sopra_mobile_trust_1796578859046.jpg';

export const SOPRA_LOGO_PATH = '/assets/aistudio/WhatsApp_Image_2026-12-06_at_17.53.51_cf165d0f.jpeg';

const REAL_ASSETS = {
  coinsLedger: coinsLedgerImg,
  calculator: calculatorImg,
  studentYaounde: studentYaoundeImg,
  ascendingBlocks: ascendingBlocksImg,
};

const HERO_SLIDES = [
  {
    id: 'coins',
    src: coinsLedgerImg,
    alt: 'Pièces de monnaie et registre financier SOPRA',
    label: 'Clarté financière au franc près',
    objectPosition: 'center center',
  },
  {
    id: 'students',
    src: heroStudentsImg,
    alt: 'Étudiants à Yaoundé collaborant sur leur parcours financier',
    label: 'Pensé pour la vie étudiante',
    objectPosition: 'center 30%',
  },
  {
    id: 'mobile',
    src: mobileTrustImg,
    alt: 'Étudiante consultant son suivi SOPRA depuis son smartphone',
    label: 'Suivi fluide depuis votre téléphone',
    objectPosition: 'center 25%',
  },
] as const;

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

interface PublicSiteProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  isLoggedIn: boolean;
  onOpenAuth: (mode: 'login' | 'register', prefill?: { amount?: number; duration?: number }) => void;
  onEnterClientPortal: () => void;
  onOpenLegalPage?: (doc: LegalDocType) => void;
}

const OFFICIAL_EXAMPLES = [
  { capital: 10000, days: 15 },
  { capital: 10000, days: 30 },
  { capital: 50000, days: 30 },
  { capital: 50000, days: 60 },
];

const CLIENT_VOICES = [
  {
    id: 'ange',
    name: 'Ange Fomena',
    context: 'Licence 3 Informatique · Université de Yaoundé I',
    quote:
      '« J’ai soldé mon prêt 10 jours en avance par Orange Money. Les intérêts ont cessé de courir dès la confirmation : chaque franc économisé était visible dans mon tableau de bord. »',
  },
  {
    id: 'joel',
    name: 'Joel Noumbi',
    context: 'Master 1 Économie · Bonas, Yaoundé',
    quote:
      '« Avant même d’accepter, j’ai vu le montant exact à rembourser et la date d’échéance. Aucune surprise ni frais cachés, tout est calculé avec précision. »',
  },
  {
    id: 'aymara',
    name: 'Aymara Claudie',
    context: 'Élève Ingénieure · Polytechnique Yaoundé',
    quote:
      '« Le palier progressif m’a permis de démarrer à 20 000 FCFA pour mes frais de stage, puis d’accéder à 50 000 FCFA après cinq remboursements tenus à date. »',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Comment créer un compte SOPRA ?',
    a: 'Cliquez sur « Créer un compte », renseignez vos informations personnelles, importez votre CNI ou carte d’étudiant, acceptez les conditions générales puis validez votre numéro via le code OTP reçu sur WhatsApp.',
  },
  {
    q: 'Quels documents faut-il fournir ?',
    a: 'Une pièce d’identité officielle en cours de validité (Carte Nationale d’Identité) et, pour les étudiants de Yaoundé I et des établissements supérieurs, votre carte d’étudiant ou attestation d’inscription.',
  },
  {
    q: 'Comment est calculé l’intérêt ?',
    a: 'Le taux de référence est de 1 300 FCFA par tranche de 10 000 FCFA pour 30 jours, calculé proportionnellement au capital et à la durée réelle d’utilisation : I = (C / 10 000) × 1 300 × (D / 30), arrondi à l’entier FCFA le plus proche.',
  },
  {
    q: 'Peut-on rembourser par anticipation ou partiellement ?',
    a: 'Oui. SOPRA applique le prorata strict : dès qu’un remboursement partiel (après accord préalable) ou total est confirmé par l’administrateur, les intérêts cessent immédiatement de courir sur la part de capital remboursée.',
  },
  {
    q: 'Peut-on renouveler un prêt ?',
    a: 'Oui, un prêt actif peut être renouvelé une seule fois sur demande, après validation de l’administrateur et paiement des intérêts exigibles (plus pénalités éventuelles). Les nouveaux intérêts portent uniquement sur le principal restant dû.',
  },
  {
    q: 'Que se passe-t-il en cas de retard ?',
    a: 'Vous bénéficiez d’un délai de grâce de 3 jours calendaires après l’échéance. Au-delà, une pénalité forfaitaire de 500 FCFA est appliquée par période complète de 7 jours de retard, et toute nouvelle demande est suspendue jusqu’à régularisation.',
  },
];

type LegalModalType = 'cgu' | 'privacy' | 'deletion' | 'legal' | null;

function PhotoFrame({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#DCFBE6] to-[#B5F4C8] dark:from-[#122A18] dark:to-[#173F1E] p-6 text-center ${className}`}
      >
        <div>
          <ShieldCheck className="mx-auto h-8 w-8 text-[#173F1E] dark:text-[#B5F4C8]" />
          <p className="mt-2 text-xs font-semibold text-[#173F1E] dark:text-[#B5F4C8]">{alt}</p>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${className}`}
    />
  );
}

export function PublicSite({
  theme,
  onToggleTheme,
  isLoggedIn,
  onOpenAuth,
  onEnterClientPortal,
  onOpenLegalPage,
}: PublicSiteProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [simAmount, setSimAmount] = useState(20000);
  const [simDays, setSimDays] = useState<number>(30);
  const [selectedVoiceId, setSelectedVoiceId] = useState(CLIENT_VOICES[0].id);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, []);

  const activeHeroSlide = HERO_SLIDES[heroSlideIdx] ?? HERO_SLIDES[0];

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactCaptcha, setContactCaptcha] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSent, setContactSent] = useState(false);

  const simInterest = calculateInterest(simAmount, simDays);
  const simTotal = simAmount + simInterest;
  const simDueDate = addCalendarDays(getTodayIsoYaounde(), simDays);

  const activeVoice =
    CLIENT_VOICES.find((v) => v.id === selectedVoiceId) ?? CLIENT_VOICES[0];

  const handlePrimaryCta = () => {
    if (isLoggedIn) {
      onEnterClientPortal();
    } else {
      onOpenAuth('register', { amount: simAmount, duration: simDays });
    }
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    if (!contactName.trim() || !contactPhone.trim() || !contactSubject.trim() || !contactMessage.trim()) {
      setContactError('Merci de renseigner votre nom, téléphone, objet et message.');
      return;
    }
    if (contactCaptcha.trim() !== '7') {
      setContactError('Vérification anti-abus incorrecte : 3 + 4 font 7.');
      return;
    }
    setContactSent(true);
  };

  return (
    <div className="min-h-screen bg-white text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors duration-200">
      {/* Top Navigation — Strict 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-[#173F1E]/10 bg-[#B5F4C8]/90 backdrop-blur-md dark:border-white/10 dark:bg-[#0B2210]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand wordmark */}
          <a
            href="#accueil"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F1E] dark:focus-visible:outline-[#B5F4C8]"
          >
            <img
              src={SOPRA_LOGO_PATH}
              alt="Logo SOPRA"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl object-cover border border-[#173F1E]/20 dark:border-white/20 shadow-xs"
            />
            <span className="font-sans text-base font-extrabold tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
              SOPRA
            </span>
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#173F1E]/85 dark:text-[#CFE5D4]">
            <a href="#services" className="whitespace-nowrap shrink-0 hover:text-[#173F1E] dark:hover:text-white hover:underline underline-offset-4 transition-colors">
              Services
            </a>
            <a href="#simulateur" className="whitespace-nowrap shrink-0 hover:text-[#173F1E] dark:hover:text-white hover:underline underline-offset-4 transition-colors">
              Simulateur
            </a>
            <a href="#fonctionnement" className="whitespace-nowrap shrink-0 hover:text-[#173F1E] dark:hover:text-white hover:underline underline-offset-4 transition-colors">
              Fonctionnement
            </a>
            <a href="#faq" className="whitespace-nowrap shrink-0 hover:text-[#173F1E] dark:hover:text-white hover:underline underline-offset-4 transition-colors">
              FAQ
            </a>
            <a href="#contact" className="whitespace-nowrap shrink-0 hover:text-[#173F1E] dark:hover:text-white hover:underline underline-offset-4 transition-colors">
              Contact
            </a>
          </nav>

          {/* Zone 3: Theme Toggle + 1 Primary CTA */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="mint" />
            <button
              type="button"
              onClick={() => (isLoggedIn ? onEnterClientPortal() : onOpenAuth('login'))}
              className="hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 shadow-sm transition-all hover:bg-[#0E2B13] hover:shadow-md dark:bg-[#F5A600] dark:text-[#0E2012] dark:hover:bg-[#FFD11A] cursor-pointer"
            >
              {isLoggedIn ? 'Mon espace client' : 'Connexion'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Ouvrir le menu"
              className="inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#173F1E]/20 text-[#173F1E] dark:border-white/20 dark:text-[#ECF5EE] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#173F1E]/15 bg-[#DCFBE6] px-4 py-4 md:hidden dark:border-white/10 dark:bg-[#0F2714]">
            <nav className="flex flex-col gap-1 text-sm font-medium text-[#173F1E] dark:text-[#ECF5EE]">
              {[
                { href: '#services', label: 'Services & Tarifs' },
                { href: '#simulateur', label: 'Simulateur & Plafonds' },
                { href: '#fonctionnement', label: 'Comment ça marche' },
                { href: '#faq', label: 'Questions fréquentes' },
                { href: '#contact', label: 'Contact' },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-xl px-3 hover:bg-white/60 dark:hover:bg-white/10"
                >
                  {item.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (isLoggedIn) {
                    onEnterClientPortal();
                  } else {
                    onOpenAuth('login');
                  }
                }}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#173F1E] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F5A600] dark:text-[#0E2012]"
              >
                {isLoggedIn ? 'Mon espace client' : 'Connexion'}
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* 1. HERO SECTION — Dynamic Full-Bleed Photographic Background + Directional Forest Scrim */}
      <section
        id="accueil"
        className="relative flex min-h-[640px] w-full items-center overflow-hidden bg-[#081D0D] pt-8 pb-24 sm:min-h-[720px] sm:pt-10 sm:pb-28 lg:min-h-[820px]"
      >
        {/* Dynamic crossfading + Ken Burns motion background photography */}
        <AnimatePresence mode="sync">
          <motion.img
            key={activeHeroSlide.id}
            src={activeHeroSlide.src}
            alt={activeHeroSlide.alt}
            referrerPolicy="no-referrer"
            initial={{ opacity: 0, scale: 1.1, x: '0%' }}
            animate={{ opacity: 1, scale: 1.02, x: '-1.2%' }}
            exit={{ opacity: 0 }}
            transition={{
              opacity: { duration: 1.05, ease: 'easeInOut' },
              scale: { duration: 6.5, ease: 'easeOut' },
              x: { duration: 6.5, ease: 'easeOut' },
            }}
            style={{ objectPosition: activeHeroSlide.objectPosition }}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover will-change-transform"
          />
        </AnimatePresence>

        {/* Calibrated multi-stop forest scrim so text never clashes with background photo colors */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#071B0C]/92 via-[#0C2612]/76 to-[#0C2612]/35"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071B0C]/80 via-transparent to-[#071B0C]/50"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6">
          {/* Sub-hero location line */}
          <div className="mb-10">
            <p className="text-xs font-semibold tracking-wide text-[#B5F4C8]">
              Yaoundé, Cameroun <span aria-hidden="true">·</span> Microfinance étudiante & jeunes actifs
            </p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="max-w-2xl"
          >
            <h1
              className="font-display font-medium tracking-tight text-white drop-shadow-sm"
              style={{ fontSize: 'clamp(2.5rem, 4.8vw, 4.1rem)', lineHeight: 1.05, textWrap: 'balance' }}
            >
              Bâtissez votre allure avec une clarté financière totale.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#E4F2E7]">
              Des financements à court terme rapides et encadrés. Simulez votre besoin au franc
              près, suivez vos échéances en ligne et ne payez que pour les jours réellement utilisés.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#F5A600] px-7 py-3 text-sm font-bold text-[#0E2012] shadow-lg transition-all hover:-translate-y-0.5 hover:bg-[#FFD11A] hover:shadow-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Faire une demande de prêt</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#simulateur"
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/35 bg-[#091F0E]/60 px-6 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all hover:-translate-y-0.5 hover:bg-white/15 whitespace-nowrap shrink-0"
              >
                Simuler un montant
              </a>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-[#B5F4C8]/90">
                Aucune approbation automatique <span aria-hidden="true">·</span> Taux transparent de 1 300 FCFA / 10 000 FCFA sur 30 jours
              </p>
            </div>
          </motion.div>

          {/* Subtle interactive slide controls at bottom right */}
          <div className="mt-10 flex items-center justify-between gap-4 border-t border-white/15 pt-5 sm:mt-14">
            <span className="text-xs font-medium text-[#B5F4C8]">
              {activeHeroSlide.label}
            </span>
            <div className="flex items-center gap-2" role="tablist" aria-label="Ambiances visuelles SOPRA">
              {HERO_SLIDES.map((slide, idx) => {
                const isActive = idx === heroSlideIdx;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={slide.label}
                    onClick={() => setHeroSlideIdx(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      isActive
                        ? 'w-10 bg-[#FFD11A]'
                        : 'w-5 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. EDITORIAL STATEMENT + 3 ORGANIC STAGGERED FEATURE CARDS WITH REAL PHOTOS */}
      <section id="services" className="py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="mx-auto max-w-2xl text-center"
          >
            <p className="text-xs font-semibold tracking-wide text-[#179A22] dark:text-[#6EE779]">
              Services SOPRA
            </p>
            <h2
              className="mt-3 font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Laissez-nous structurer vos échéances, pour que vous puissiez avancer sereinement.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
              Une gestion saine repose sur des règles connues d’avance : un seul prêt actif à la
              fois, aucun frais caché et une validation rigoureuse de chaque opération.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#173F1E] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#0E2012] dark:hover:bg-white cursor-pointer"
              >
                Ouvrir un compte SOPRA
              </button>
            </div>
          </motion.div>

          {/* 3 Staggered Organic Rounded Feature Cards */}
          <div className="mt-16 space-y-8">
            {/* Block 1 — Left aligned with Real Ascending Blocks */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              whileHover={{ y: -4 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="group flex flex-col justify-between gap-7 rounded-[30px] border border-[#173F1E]/10 bg-[#DCFBE6] p-6 sm:flex-row sm:items-center sm:p-8 lg:w-[86%] dark:border-white/10 dark:bg-[#102615]"
            >
              <div className="w-full overflow-hidden rounded-2xl sm:w-64 sm:shrink-0 aspect-[4/3]">
                <PhotoFrame
                  src={REAL_ASSETS.ascendingBlocks}
                  alt="Paliers progressifs en pierre émeraude et or SOPRA"
                  className="h-full w-full"
                />
              </div>
              <div className="max-w-lg">
                <p className="text-xs font-medium text-[#173F1E]/75 dark:text-[#8CE9A8]">
                  Plafonds progressifs <span aria-hidden="true">·</span> 5 000 à 75 000 FCFA
                </p>
                <h3 className="mt-2 font-display text-2xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                  Prêts à court terme encadrés
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#173F1E]/85 dark:text-[#B8D0BE]">
                  Démarrez avec un premier plafond de 20 000 FCFA. À chaque prêt intégralement
                  remboursé, votre niveau de confiance évolue progressivement jusqu’à 75 000 FCFA sur
                  7 à 60 jours.
                </p>
              </div>
            </motion.div>

            {/* Block 2 — Right aligned with Real Desktop Calculator */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              whileHover={{ y: -4 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="group flex flex-col-reverse justify-between gap-7 rounded-[30px] border border-[#173F1E]/10 bg-[#DCFBE6] p-6 sm:flex-row sm:items-center sm:p-8 lg:ml-auto lg:w-[86%] dark:border-white/10 dark:bg-[#102615]"
            >
              <div className="max-w-lg">
                <p className="text-xs font-medium text-[#173F1E]/75 dark:text-[#8CE9A8]">
                  Option A <span aria-hidden="true">·</span> Prorata strict par période
                </p>
                <h3 className="mt-2 font-display text-2xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                  Remboursement anticipé & partiel juste
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#173F1E]/85 dark:text-[#B8D0BE]">
                  Dès qu’un remboursement partiel est confirmé par l’administrateur, les intérêts
                  cessent de courir sur le capital remboursé. Vous ne payez plus que sur le principal
                  restant dû.
                </p>
              </div>
              <div className="w-full overflow-hidden rounded-2xl sm:w-64 sm:shrink-0 aspect-[4/3]">
                <PhotoFrame
                  src={REAL_ASSETS.calculator}
                  alt="Calculatrice financière moderne sur pierre claire"
                  className="h-full w-full"
                />
              </div>
            </motion.div>

            {/* Block 3 — Left aligned with Real Coins & Ledger */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              whileHover={{ y: -4 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="group flex flex-col justify-between gap-7 rounded-[30px] border border-[#173F1E]/10 bg-[#DCFBE6] p-6 sm:flex-row sm:items-center sm:p-8 lg:w-[86%] dark:border-white/10 dark:bg-[#102615]"
            >
              <div className="w-full overflow-hidden rounded-2xl sm:w-64 sm:shrink-0 aspect-[4/3]">
                <PhotoFrame
                  src={REAL_ASSETS.coinsLedger}
                  alt="Pièces de monnaie et carnet de suivi comptable"
                  className="h-full w-full"
                />
              </div>
              <div className="max-w-lg">
                <p className="text-xs font-medium text-[#173F1E]/75 dark:text-[#8CE9A8]">
                  Orange Money & MTN MoMo <span aria-hidden="true">·</span> Suivi complet
                </p>
                <h3 className="mt-2 font-display text-2xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                  Traçabilité et renouvellement maîtrisé
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#173F1E]/85 dark:text-[#B8D0BE]">
                  Principal, intérêts et pénalités éventuelles (après 3 jours de grâce) sont toujours
                  affichés séparément, avec possibilité de renouveler une fois sur le capital restant.
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 3. CLIENT VOICES (Ange Fomena, Joel Noumbi, Aymara Claudie) */}
      <section className="border-y border-[#D9E5DC] bg-[#F6F9F6] py-16 sm:py-24 dark:border-[#1E3B25] dark:bg-[#0B190E]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-center font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
            Des parcours transparents à Yaoundé
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Selector stack */}
            <div className="space-y-3 lg:col-span-5">
              {CLIENT_VOICES.map((voice) => {
                const isSelected = voice.id === activeVoice.id;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => setSelectedVoiceId(voice.id)}
                    className={`w-full rounded-2xl p-4 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#173F1E] text-white shadow-md dark:bg-[#B5F4C8] dark:text-[#0E2012]'
                        : 'border border-[#D9E5DC] bg-white text-[#152819] hover:border-[#173F1E] dark:border-[#1E3B25] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:border-[#8CE9A8]'
                    }`}
                  >
                    <p className="font-sans text-sm font-bold">{voice.name}</p>
                    <p
                      className={`mt-0.5 text-xs ${
                        isSelected
                          ? 'text-white/80 dark:text-[#0E2012]/75'
                          : 'text-[#4B604F] dark:text-[#A8C2AE]'
                      }`}
                    >
                      {voice.context}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Animated Quote Panel */}
            <div className="flex flex-col justify-between rounded-3xl border border-[#D9E5DC] bg-white p-7 sm:p-9 lg:col-span-7 dark:border-[#1E3B25] dark:bg-[#0F2114]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeVoice.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25, ease: EASE_OUT }}
                  className="flex h-full flex-col justify-between"
                >
                  <p className="font-display text-xl leading-relaxed text-[#173F1E] dark:text-[#ECF5EE] sm:text-2xl">
                    {activeVoice.quote}
                  </p>
                  <div className="mt-6 border-t border-[#D9E5DC] pt-4 text-xs text-[#4B604F] dark:border-[#1E3B25] dark:text-[#A8C2AE]">
                    <span className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                      {activeVoice.name}
                    </span>{' '}
                    <span aria-hidden="true">·</span> {activeVoice.context}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* 4. REAL LIFESTYLE BANNER + SMART FINANCE FOR EVERYONE */}
      <section className="pb-16 sm:pb-24">
        {/* Full-bleed Unframed Wide Lifestyle Banner */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: EASE_OUT }}
          className="group relative w-full overflow-hidden"
        >
          <div className="relative h-[480px] w-full overflow-hidden sm:h-[620px] lg:h-[740px]">
            <PhotoFrame
              src={REAL_ASSETS.studentYaounde}
              alt="Étudiante à Yaoundé consultant son suivi financier sur smartphone"
              className="h-full w-full object-center"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B2210]/85 via-[#0B2210]/30 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute inset-x-0 bottom-8 sm:bottom-12">
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="max-w-2xl text-white">
                  <p className="text-xs font-semibold text-[#B5F4C8]">
                    Conçu pour le quotidien étudiant
                  </p>
                  <p className="mt-2 font-display text-2xl font-medium leading-snug sm:text-3xl lg:text-4xl">
                    Une gestion claire depuis votre téléphone, entre deux cours ou au bureau.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <div className="mx-auto mt-14 max-w-6xl px-4 sm:mt-20 sm:px-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-6">
              <h2 className="font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE] sm:text-4xl">
                Une finance simple pour chaque profil
              </h2>
            </div>
            <div className="lg:col-span-6">
              <p className="text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Conçue d’abord pour les étudiants de l’Université de Yaoundé I et des grandes écoles,
                la plateforme accompagne aussi les jeunes travailleurs sur leurs besoins ponctuels de
                trésorerie.
              </p>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-1 divide-y divide-[#D9E5DC] border-y border-[#D9E5DC] md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-[#1E3B25] dark:border-[#1E3B25]">
            <div className="py-6 md:pr-8">
              <h3 className="font-display text-lg font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                Pour les étudiants
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Transport, frais académiques, impression de mémoire ou besoins alimentaires : des
                montants accessibles dès 5 000 FCFA avec carte d’étudiant ou CNI.
              </p>
            </div>
            <div className="py-6 md:px-8">
              <h3 className="font-display text-lg font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                Pour les imprévus ponctuels
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Un traitement structuré des demandes, une décision motivée et des fonds transférés
                directement sur votre numéro Orange Money ou MTN Mobile Money.
              </p>
            </div>
            <div className="py-6 md:pl-8">
              <h3 className="font-display text-lg font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                Pour bâtir votre historique
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Chaque prêt soldé à temps augmente votre crédibilité et relève progressivement votre
                plafond jusqu’à 75 000 FCFA.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. SIMULATOR + TRUST TIERS SPLIT */}
      <section id="simulateur" className="pb-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Dark Forest Card: Interactive Simulator */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="flex flex-col justify-between rounded-[30px] bg-[#173F1E] p-7 text-white shadow-lg sm:p-9 lg:col-span-6 dark:border dark:border-white/10 dark:bg-[#0E2613]"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B5F4C8]">
                  <Sparkles className="h-3.5 w-3.5 text-[#FFD11A]" aria-hidden="true" />
                  <span>Simulation indicative · Sans engagement</span>
                </p>
                <h2 className="mt-2 font-display text-2xl font-medium sm:text-3xl">
                  Un prêt calculé devant vous, avant de demander.
                </h2>

                <div className="mt-6">
                  <div className="flex items-baseline justify-between">
                    <label htmlFor="pub-sim-amount" className="text-xs text-white/80">
                      Montant souhaité
                    </label>
                    <span className="font-mono text-xl font-semibold tabular-nums text-[#FFD11A]">
                      {formatFcfa(simAmount)}
                    </span>
                  </div>
                  <input
                    id="pub-sim-amount"
                    type="range"
                    min={SOPRA_FINANCE_PARAMS.minLoanAmount}
                    max={SOPRA_FINANCE_PARAMS.maxLoanCeilingV1}
                    step={5000}
                    value={simAmount}
                    onChange={(e) => setSimAmount(Number(e.target.value))}
                    className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-lg bg-white/20 accent-[#F5A600]"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[11px] tabular-nums text-white/65">
                    <span>5 000 FCFA</span>
                    <span>1er prêt : 20 000</span>
                    <span>Max : 75 000</span>
                  </div>
                </div>

                <div className="mt-5">
                  <span className="block text-xs text-white/80">Durée (jours calendaires)</span>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {SOPRA_FINANCE_PARAMS.availableDurations.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSimDays(d)}
                        className={`min-h-[38px] rounded-full px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                          simDays === d
                            ? 'bg-[#F5A600] text-[#152819]'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {d} jours
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-6 space-y-2 border-t border-white/15 pt-4 text-sm tabular-nums">
                  <div className="flex justify-between text-white/80">
                    <span>Intérêts estimés ({simDays} j)</span>
                    <span className="font-mono text-white">{formatFcfa(simInterest)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Total estimé à l’échéance ({formatShortDate(simDueDate)})</span>
                    <span className="font-mono text-lg text-[#FFD11A]">{formatFcfa(simTotal)}</span>
                  </div>
                </div>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-bold text-[#173F1E] transition-all hover:-translate-y-0.5 hover:bg-[#DCFBE6] cursor-pointer"
                >
                  <span>Soumettre ce besoin</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>

            {/* Mint Card: Trust Tiers + Real Emerald/Gold Stepped Blocks Photo */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, delay: 0.08, ease: EASE_OUT }}
              className="group flex flex-col justify-between rounded-[30px] bg-[#B5F4C8] p-7 text-[#173F1E] sm:p-9 lg:col-span-6 dark:border dark:border-[#1E3B25] dark:bg-[#112A17] dark:text-[#ECF5EE]"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-medium text-[#173F1E]/75 dark:text-[#8CE9A8]">
                    Évolution du plafond <span aria-hidden="true">·</span> Version 1
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-medium">
                    Vos paliers de confiance
                  </h2>
                </div>
                <div className="w-full overflow-hidden rounded-2xl sm:w-44 sm:shrink-0 aspect-[4/3]">
                  <PhotoFrame
                    src={REAL_ASSETS.ascendingBlocks}
                    alt="Paliers de confiance SOPRA"
                    className="h-full w-full"
                  />
                </div>
              </div>

              <div className="mt-5 divide-y divide-[#173F1E]/15 border-t border-[#173F1E]/15 text-xs sm:text-sm tabular-nums dark:divide-white/10 dark:border-white/10">
                {TRUST_TIERS.map((tier) => (
                  <div key={tier.level} className="flex items-center justify-between py-2.5">
                    <div>
                      <span className="font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                        {tier.label}
                      </span>
                      <span className="ml-2 text-xs text-[#173F1E]/75 dark:text-[#A8C2AE]">
                        {tier.minRepaid === 0
                          ? '(1er prêt)'
                          : tier.maxRepaid === null
                            ? '(> 5 prêts soldés)'
                            : tier.minRepaid === tier.maxRepaid
                              ? `(${tier.minRepaid} prêts soldés)`
                              : `(${tier.minRepaid} à ${tier.maxRepaid} prêts)`}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#173F1E] dark:text-[#FFD11A]">
                      {formatFcfa(tier.ceilingFcfa)}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>

          {/* Official Cost Examples Clean Rounded Table */}
          <div className="mt-8 overflow-hidden rounded-3xl border border-[#D9E5DC] bg-white dark:border-[#1E3B25] dark:bg-[#0F2114]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9E5DC] bg-[#F6F9F6] px-6 py-4 dark:border-[#1E3B25] dark:bg-[#132918]">
              <h3 className="font-display text-lg font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                Barème officiel — Exemples transparents
              </h3>
              <span className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                I = (C / 10 000) × 1 300 × (D / 30)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-[#D9E5DC] text-xs font-semibold text-[#4B604F] dark:border-[#1E3B25] dark:text-[#A8C2AE]">
                    <th className="px-6 py-3">Capital emprunté</th>
                    <th className="px-6 py-3">Durée</th>
                    <th className="px-6 py-3 text-right">Intérêts</th>
                    <th className="px-6 py-3 text-right">Total à rembourser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9E5DC] dark:divide-[#1E3B25]">
                  {OFFICIAL_EXAMPLES.map((ex) => {
                    const interest = calculateInterest(ex.capital, ex.days);
                    return (
                      <tr
                        key={`${ex.capital}-${ex.days}`}
                        className="hover:bg-[#F6F9F6] dark:hover:bg-[#142B1A]"
                      >
                        <td className="px-6 py-3 font-medium">{formatFcfa(ex.capital)}</td>
                        <td className="px-6 py-3 text-[#4B604F] dark:text-[#A8C2AE]">
                          {ex.days} jours
                        </td>
                        <td className="px-6 py-3 text-right font-mono text-[#179A22] dark:text-[#6EE779]">
                          {formatFcfa(interest)}
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                          {formatFcfa(ex.capital + interest)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 6. A SIMPLE ONBOARDING: Big 1 / 2 / 3 + Real Photos + Stacked Mint Commitment Bars */}
      <section
        id="fonctionnement"
        className="border-t border-[#D9E5DC] bg-[#F6F9F6] py-20 dark:border-[#1E3B25] dark:bg-[#0B190E]"
      >
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="max-w-xl">
            <p className="text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
              Comment ça marche
            </p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE] sm:text-4xl">
              Un parcours simple en trois temps
            </h2>
          </div>

          <div className="mt-12 divide-y divide-[#D9E5DC] border-y border-[#D9E5DC] dark:divide-[#1E3B25] dark:border-[#1E3B25]">
            {[
              {
                num: '1',
                title: 'Créez votre compte et vérifiez votre identité',
                desc: 'Renseignez vos coordonnées, validez votre numéro par code OTP WhatsApp et transmettez votre CNI ou carte d’étudiant. L’administration examine et valide votre profil.',
                img: REAL_ASSETS.studentYaounde,
                alt: 'Étudiante vérifiant son profil SOPRA',
              },
              {
                num: '2',
                title: 'Soumettez votre demande et confirmez les conditions',
                desc: 'Indiquez le montant, la durée, le motif et votre source de remboursement. En cas d’accord, vous consultez et acceptez les conditions définitives avant le transfert Orange Money ou MTN Mobile Money.',
                img: REAL_ASSETS.coinsLedger,
                alt: 'Pièces de monnaie et dossier de demande',
              },
              {
                num: '3',
                title: 'Suivez et remboursez au prorata réel',
                desc: 'Déclarez vos remboursements avec la référence de transaction. Chaque paiement confirmé arrête immédiatement les intérêts sur la part remboursée (Option A) et prépare l’augmentation de votre plafond.',
                img: REAL_ASSETS.calculator,
                alt: 'Calculatrice financière illustrant le calcul exact',
              },
            ].map((step) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.4, ease: EASE_OUT }}
                className="group grid grid-cols-1 items-center gap-6 py-8 md:grid-cols-12"
              >
                <div className="font-display text-5xl font-normal text-[#173F1E]/70 dark:text-[#B5F4C8]/80 md:col-span-2">
                  {step.num}
                </div>
                <div className="md:col-span-6">
                  <h3 className="font-display text-xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                    {step.desc}
                  </p>
                </div>
                <div className="flex justify-start md:col-span-4 md:justify-end">
                  <div className="w-full max-w-[230px] overflow-hidden rounded-2xl border border-[#D9E5DC] bg-white p-1.5 shadow-xs dark:border-[#1E3B25] dark:bg-[#0F2114]">
                    <div className="overflow-hidden rounded-xl aspect-[4/3]">
                      <PhotoFrame src={step.img} alt={step.alt} className="h-full w-full" />
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Stacked Mint Commitment Bars */}
          <div className="mt-16 text-center">
            <h3 className="font-display text-2xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
              Nos engagements
            </h3>
            <div className="mx-auto mt-8 max-w-3xl space-y-3">
              <div className="rounded-2xl bg-[#DCFBE6] px-6 py-4 text-sm text-[#173F1E] dark:bg-[#112A17] dark:text-[#ECF5EE]">
                Aucun prêt accordé automatiquement : chaque dossier est évalué humainement avec
                responsabilité.
              </div>
              <div className="rounded-2xl bg-[#B5F4C8] px-6 py-4 text-sm text-[#173F1E] dark:bg-[#173F1E] dark:text-[#ECF5EE]">
                Délai de grâce de 3 jours calendaires après l’échéance, puis 500 FCFA par semaine
                complète de retard uniquement.
              </div>
              <div className="rounded-2xl bg-[#DCFBE6] px-6 py-4 text-sm text-[#173F1E] dark:bg-[#112A17] dark:text-[#ECF5EE]">
                Confidentialité stricte : vos pièces d’identité et données financières restent privées
                et protégées.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FAQ + CONTACT */}
      <section id="faq" className="py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
                Questions fréquentes
              </p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
                Tout comprendre avant d’emprunter
              </h2>
              <div className="mt-6 divide-y divide-[#D9E5DC] border-y border-[#D9E5DC] dark:divide-[#1E3B25] dark:border-[#1E3B25]">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="flex min-h-[54px] w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-[#152819] hover:text-[#173F1E] dark:text-[#ECF5EE] dark:hover:text-[#B5F4C8] cursor-pointer"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#4B604F] dark:text-[#A8C2AE] transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && (
                        <p className="pb-4 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div id="contact" className="lg:col-span-5">
              <div className="rounded-3xl border border-[#D9E5DC] bg-[#F6F9F6] p-6 sm:p-8 dark:border-[#1E3B25] dark:bg-[#0F2114]">
                <p className="text-xs font-semibold text-[#179A22] dark:text-[#6EE779]">
                  Assistance SOPRA
                </p>
                <h2 className="mt-1 font-display text-2xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                  Contacter l’administration
                </h2>
                <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                  Une question sur votre dossier ou nos modalités ? Écrivez-nous directement.
                </p>

                {contactSent ? (
                  <div className="mt-6 rounded-2xl border border-[#179A22]/30 bg-white p-5 dark:bg-[#0B190E]">
                    <p className="font-display text-base font-medium text-[#173F1E] dark:text-[#B5F4C8]">
                      Message transmis avec succès
                    </p>
                    <p className="mt-1 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Merci {contactName}. Votre message a été enregistré pour l’équipe SOPRA à Yaoundé.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setContactSent(false);
                        setContactSubject('');
                        setContactMessage('');
                        setContactCaptcha('');
                      }}
                      className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-full border border-[#D9E5DC] px-4 py-2 text-xs font-semibold text-[#152819] hover:bg-[#F6F9F6] dark:border-[#224129] dark:text-[#ECF5EE] dark:hover:bg-[#142B1A] cursor-pointer"
                    >
                      Envoyer un autre message
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleContactSubmit} className="mt-5 space-y-3.5">
                    <div>
                      <label
                        htmlFor="c-name"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Nom et prénom *
                      </label>
                      <input
                        id="c-name"
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Ex : Aymara Claudie"
                        className="mt-1 w-full rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="c-phone"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          Téléphone *
                        </label>
                        <input
                          id="c-phone"
                          type="tel"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="+237 6XX XXX XXX"
                          className="mt-1 w-full rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="c-email"
                          className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                        >
                          E-mail (facultatif)
                        </label>
                        <input
                          id="c-email"
                          type="email"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="nom@exemple.cm"
                          className="mt-1 w-full rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="c-subject"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Objet *
                      </label>
                      <input
                        id="c-subject"
                        type="text"
                        value={contactSubject}
                        onChange={(e) => setContactSubject(e.target.value)}
                        placeholder="Vérification de dossier, renseignement..."
                        className="mt-1 w-full rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="c-msg"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Message *
                      </label>
                      <textarea
                        id="c-msg"
                        rows={3}
                        value={contactMessage}
                        onChange={(e) => setContactMessage(e.target.value)}
                        placeholder="Précisez votre demande..."
                        className="mt-1 w-full rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2.5 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="c-cap"
                        className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                      >
                        Vérification anti-abus : 3 + 4 = ? *
                      </label>
                      <input
                        id="c-cap"
                        type="text"
                        value={contactCaptcha}
                        onChange={(e) => setContactCaptcha(e.target.value)}
                        placeholder="Réponse"
                        className="mt-1 w-28 rounded-xl border border-[#D9E5DC] bg-white px-3.5 py-2 text-sm text-[#152819] focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] dark:focus:border-[#B5F4C8]"
                      />
                    </div>

                    {contactError && (
                      <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]" role="alert">
                        {contactError}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#173F1E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0E2B13] dark:bg-[#F5A600] dark:text-[#0E2012] dark:hover:bg-[#FFD11A] cursor-pointer"
                    >
                      Envoyer le message
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pre-Footer Conversion Band with Real Calculator Photo */}
      <section className="border-t border-[#D9E5DC] bg-white py-16 dark:border-[#1E3B25] dark:bg-[#071109]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="group grid grid-cols-1 items-center gap-8 rounded-[32px] border border-[#D9E5DC] bg-[#F6F9F6] p-7 sm:grid-cols-12 sm:p-10 dark:border-[#1E3B25] dark:bg-[#0F2114]">
            <div className="sm:col-span-7">
              <h2 className="font-display text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
                Dites adieu aux démarches floues.
              </h2>
              <p className="mt-3 text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                Créez votre compte en quelques minutes et suivez chaque opération depuis votre
                téléphone.
              </p>
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#173F1E] px-6 py-2.5 text-xs font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#0E2012] dark:hover:bg-white cursor-pointer"
              >
                <span>Créer mon compte SOPRA</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl bg-[#B5F4C8] p-2 sm:col-span-5 dark:bg-[#173F1E]">
              <div className="overflow-hidden rounded-xl aspect-[4/3]">
                <PhotoFrame
                  src={REAL_ASSETS.calculator}
                  alt="Calculatrice SOPRA pour la transparence financière"
                  className="h-full w-full"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Deep Forest Footer */}
      <footer className="bg-[#173F1E] py-12 text-white dark:bg-[#040B05] dark:border-t dark:border-white/10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
            <div className="flex items-center gap-3">
              <img
                src={SOPRA_LOGO_PATH}
                alt="Logo SOPRA"
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-xl object-cover border border-white/20"
              />
              <div>
                <p className="font-sans text-base font-extrabold tracking-tight text-white">SOPRA</p>
                <p className="text-xs text-white/75">Bâtissez votre allure · Yaoundé, Cameroun</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-white/80">
              <a href="#services" className="hover:text-white">Services</a>
              <a href="#simulateur" className="hover:text-white">Simulateur</a>
              <button
                type="button"
                onClick={() => setLegalModal('cgu')}
                className="hover:text-white hover:underline cursor-pointer"
              >
                CGU & Prêts
              </button>
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="hover:text-white hover:underline cursor-pointer"
              >
                Confidentialité
              </button>
              <button
                type="button"
                onClick={() => setLegalModal('deletion')}
                className="hover:text-white hover:underline cursor-pointer"
              >
                Suppression des données
              </button>
              <button
                type="button"
                onClick={() => setLegalModal('legal')}
                className="hover:text-white hover:underline cursor-pointer"
              >
                Mentions légales
              </button>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-white/15 pt-6 text-xs text-white/65 sm:flex-row sm:items-center">
            <p>© 2026 SOPRA Microfinance. Tous droits réservés.</p>
            <p>Yaoundé, Cameroun · contact@sopra-cm.example</p>
          </div>
        </div>
      </footer>

      {/* Legal Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#D9E5DC] bg-white p-6 dark:border-[#1E3B25] dark:bg-[#0F2114]">
            <div className="flex items-start justify-between gap-4 border-b border-[#D9E5DC] pb-4 dark:border-[#1E3B25]">
              <h3 className="font-display text-xl font-medium text-[#173F1E] dark:text-[#ECF5EE]">
                {legalModal === 'cgu'
                  ? 'Conditions générales d’utilisation et de prêt'
                  : legalModal === 'privacy'
                    ? 'Politique de confidentialité'
                    : legalModal === 'deletion'
                      ? 'Suppression des données'
                      : 'Mentions légales — SOPRA'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-lg p-1.5 text-[#4B604F] hover:bg-[#F6F9F6] dark:text-[#A8C2AE] dark:hover:bg-[#142B1A] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
              {legalModal === 'cgu' && (
                <>
                  <p>
                    1. L’accès aux prêts SOPRA est conditionné à la création d’un compte personnel, à
                    la vérification du numéro de téléphone par code OTP WhatsApp et à la validation des
                    pièces d’identité par l’administration.
                  </p>
                  <p>
                    2. Aucun prêt n’est accordé automatiquement. Un client ne peut détenir qu’un seul
                    prêt actif à la fois. Les remboursements déclarés par Mobile Money (Orange Money /
                    MTN MoMo) ne prennent effet qu’après vérification effective des fonds.
                  </p>
                  <p>
                    3. Taux de référence envisagé : 1 300 FCFA par tranche de 10 000 FCFA pour 30 jours,
                    calculé au prorata strict des périodes réelles d’utilisation (Option A), sous réserve
                    de la validation juridique définitive au Cameroun et en zone CEMAC.
                  </p>
                </>
              )}
              {legalModal === 'privacy' && (
                <>
                  <p>
                    Les données personnelles et documents d’identité (CNI, carte d’étudiant) collectés
                    par SOPRA sont exclusivement destinés à la vérification d’identité, à l’étude des
                    demandes de prêt et au suivi comptable des remboursements.
                  </p>
                  <p>
                    Les pièces justificatives ne sont jamais accessibles publiquement et sont protégées
                    par des contrôles d’accès stricts. Aucune donnée personnelle n’est vendue à des
                    tiers.
                  </p>
                </>
              )}
              {legalModal === 'deletion' && (
                <>
                  <p>
                    Vous pouvez demander la suppression complète de votre compte SOPRA, de vos journaux
                    OTP WhatsApp et de vos documents d’identité après solde de tout prêt actif.
                  </p>
                  <p>
                    Adressez votre demande à{' '}
                    <strong className="font-mono text-xs text-[#173F1E] dark:text-[#B5F4C8]">
                      contact@sopra-cm.example
                    </strong>{' '}
                    en précisant votre nom complet et votre identifiant SOPRA (traitement sous 48h ouvrées).
                  </p>
                </>
              )}
              {legalModal === 'legal' && (
                <>
                  <p>
                    Éditeur du service : Projet SOPRA — Plateforme de gestion de microfinance à court
                    terme (zone pilote : Yaoundé, Cameroun).
                  </p>
                  <p>
                    Le lancement commercial effectif est soumis aux vérifications réglementaires et
                    autorisations applicables au Cameroun et dans la zone CEMAC.
                  </p>
                </>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              {onOpenLegalPage ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = legalModal;
                    setLegalModal(null);
                    onOpenLegalPage(target);
                  }}
                  className="text-xs font-semibold text-[#173F1E] underline hover:opacity-80 dark:text-[#8CE9A8] cursor-pointer"
                >
                  Ouvrir en page dédiée
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="min-h-[40px] rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white dark:bg-[#B5F4C8] dark:text-[#0E2012] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
