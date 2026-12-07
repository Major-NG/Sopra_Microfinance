import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SOPRA_LOGO_PATH } from './PublicSite';
import { ThemeToggle } from './ThemeToggle';

export type LegalDocType = 'privacy' | 'cgu' | 'deletion' | 'legal';

interface LegalDocumentViewProps {
  docType: LegalDocType;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSelectDocType: (doc: LegalDocType) => void;
  onBackToPublicSite: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const DOC_META: Record<
  LegalDocType,
  {
    path: string;
    title: string;
    subtitle: string;
    icon: typeof Lock;
  }
> = {
  privacy: {
    path: '/confidentialite',
    title: 'Politique de confidentialité',
    subtitle: 'Protection des données personnelles, pièces KYC et échanges WhatsApp OTP — SOPRA',
    icon: Lock,
  },
  cgu: {
    path: '/conditions',
    title: 'Conditions générales d’utilisation et de prêt',
    subtitle: 'Règles d’éligibilité, formule de taux Option A, prorata strict et pénalités',
    icon: FileText,
  },
  deletion: {
    path: '/suppression-donnees',
    title: 'Instructions de suppression des données',
    subtitle: 'Procédure officielle d’effacement du compte SOPRA et des données associées',
    icon: Trash2,
  },
  legal: {
    path: '/mentions-legales',
    title: 'Mentions légales',
    subtitle: 'Identification de l’éditeur, cadre opérationnel pilote et conformité CEMAC / Cameroun',
    icon: ShieldCheck,
  },
};

export function getLegalPath(doc: LegalDocType): string {
  return DOC_META[doc].path;
}

export function LegalDocumentView({
  docType,
  theme,
  onToggleTheme,
  onSelectDocType,
  onBackToPublicSite,
  onOpenAuth,
}: LegalDocumentViewProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const meta = DOC_META[docType];
  const Icon = meta.icon;

  const fullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${meta.path}`
      : meta.path;

  const handleCopyUrl = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(fullUrl)
      .then(() => {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2500);
      })
      .catch(() => {});
  };

  return (
    <div className="min-h-screen bg-[#F6F9F6] text-[#152819] dark:bg-[#071109] dark:text-[#ECF5EE] transition-colors">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#D9E5DC] bg-[#F6F9F6]/90 backdrop-blur-md dark:border-[#1E3B25] dark:bg-[#071109]/90">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBackToPublicSite}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <img
              src={SOPRA_LOGO_PATH}
              alt="Logo SOPRA"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl object-cover border border-[#D9E5DC] dark:border-[#1E3B25]"
            />
            <div>
              <p className="font-sans text-sm font-extrabold tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
                SOPRA
              </p>
              <p className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                Documents juridiques & conformité
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="surface" />
            <button
              type="button"
              onClick={onBackToPublicSite}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#D9E5DC] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#152819] hover:bg-[#EAF1EC] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:bg-[#162E1D] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Retour au site</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
        {/* Document Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#D9E5DC] bg-[#EAF1EC] p-1.5 dark:border-[#1E3B25] dark:bg-[#0B190E]">
          {(['privacy', 'cgu', 'deletion', 'legal'] as LegalDocType[]).map((key) => {
            const active = key === docType;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDocType(key)}
                className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                    : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
                }`}
              >
                {DOC_META[key].title}
              </button>
            );
          })}
        </div>

        {/* Document Card */}
        <article className="rounded-3xl border border-[#D9E5DC] bg-white p-6 sm:p-10 shadow-xs dark:border-[#1E3B25] dark:bg-[#0F2114] space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#D9E5DC] pb-6 dark:border-[#1E3B25]">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF1EC] text-[#173F1E] dark:bg-[#142B1A] dark:text-[#B5F4C8]">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#173F1E] dark:text-[#ECF5EE]">
                  {meta.title}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#4B604F] dark:text-[#A8C2AE]">
                  {meta.subtitle}
                </p>
                <p className="mt-2 font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                  Dernière mise à jour : Décembre 2026 · URL publique : {meta.path}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#D9E5DC] bg-[#F6F9F6] px-3.5 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#EAF1EC] dark:border-[#224129] dark:bg-[#08150B] dark:text-[#B5F4C8] cursor-pointer whitespace-nowrap"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#179A22]" />
                  <span>Lien copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copier l’URL</span>
                </>
              )}
            </button>
          </div>

          {docType === 'privacy' && (
            <div className="space-y-5 text-sm leading-relaxed text-[#334A37] dark:text-[#C8DCD0]">
              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  1. Responsable du traitement
                </h2>
                <p>
                  Le service SOPRA Microfinance (« SOPRA », zone pilote : Yaoundé, Cameroun)
                  traite vos données personnelles dans le strict respect des exigences de
                  confidentialité applicables aux services financiers numériques. Contact :{' '}
                  <span className="font-mono text-xs">contact@sopra-cm.example</span>.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  2. Données collectées
                </h2>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Identité & coordonnées :</strong> nom, prénom, numéro de téléphone
                    WhatsApp, adresse de résidence, établissement universitaire ou activité.
                  </li>
                  <li>
                    <strong>Vérification KYC :</strong> numéro et copie de Carte Nationale
                    d’Identité (CNI) ou carte d’étudiant, stockés dans un espace privé chiffré en
                    transit et inaccessible sans authentification autorisée.
                  </li>
                  <li>
                    <strong>Opérations financières :</strong> historique des demandes de prêt,
                    échéances, déclarations Orange Money / MTN MoMo, preuves de transfert et
                    imputations comptables.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  3. Finalités et messagerie WhatsApp OTP
                </h2>
                <p>
                  Votre numéro de téléphone est utilisé pour l’envoi de codes de vérification à
                  usage unique (OTP) lors de la création du compte ou de la réinitialisation du mot
                  de passe via l’API officielle WhatsApp Business Cloud. Aucun message publicitaire
                  non sollicité n’est envoyé et aucune donnée n’est vendue ou cédée à des tiers.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  4. Sécurité, accès et conservation
                </h2>
                <p>
                  Les pièces justificatives ne sont jamais servies par URL publique : seul le
                  titulaire authentifié du dossier et les administrateurs habilités peuvent y
                  accéder. Vous pouvez demander la consultation, la rectification ou l’effacement de
                  vos données à tout moment via la procédure décrite sur la page{' '}
                  <button
                    type="button"
                    onClick={() => onSelectDocType('deletion')}
                    className="font-semibold text-[#173F1E] underline dark:text-[#8CE9A8] cursor-pointer"
                  >
                    Suppression des données
                  </button>
                  .
                </p>
              </section>
            </div>
          )}

          {docType === 'cgu' && (
            <div className="space-y-5 text-sm leading-relaxed text-[#334A37] dark:text-[#C8DCD0]">
              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  1. Ouverture de compte et validation KYC
                </h2>
                <p>
                  L’accès aux demandes de microcrédit SOPRA requiert l’inscription avec vérification
                  OTP WhatsApp du numéro de téléphone et validation manuelle des pièces d’identité
                  (CNI et/ou carte d’étudiant) par l’administration SOPRA.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  2. Règles d’octroi et plafond progressif
                </h2>
                <p>
                  Aucun prêt n’est octroyé automatiquement : toute demande est examinée, puis une
                  offre finale est proposée au client avant décaissement Orange Money ou MTN Mobile
                  Money. Un client ne peut détenir qu’un seul prêt actif à la fois. Les paliers de
                  confiance évoluent de 20 000 FCFA (palier initial) jusqu’à 75 000 FCFA après
                  remboursements tenus à date.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  3. Calcul d’intérêt (Option A — Prorata strict) et retards
                </h2>
                <p>
                  Taux de référence envisagé : 1 300 FCFA par tranche de 10 000 FCFA pour 30 jours,
                  calculé selon la formule I = (C / 10 000) × 1 300 × (D / 30). En cas de
                  remboursement partiel validé ou de solde anticipé, les intérêts cessent
                  immédiatement de courir sur le capital remboursé. Un délai de grâce de 3 jours
                  calendaires suit l’échéance, puis une pénalité forfaitaire de 500 FCFA par période
                  complète de 7 jours de retard est appliquée.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  4. Renouvellement et conformité CEMAC
                </h2>
                <p>
                  Un prêt actif peut faire l’objet d’une seule demande de renouvellement (sur le
                  principal restant uniquement, et après régularisation préalable en cas de retard).
                  Le déploiement commercial complet demeure soumis aux autorisations réglementaires
                  applicables au Cameroun et dans l’espace CEMAC.
                </p>
              </section>
            </div>
          )}

          {docType === 'deletion' && (
            <div className="space-y-5 text-sm leading-relaxed text-[#334A37] dark:text-[#C8DCD0]">
              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  1. Comment demander la suppression de vos données SOPRA
                </h2>
                <p>
                  Conformément aux politiques de confidentialité et aux exigences Meta / WhatsApp
                  Business, tout utilisateur disposant d’un compte SOPRA ou ayant reçu un code OTP
                  peut demander la suppression complète de ses données personnelles :
                </p>
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Assurez-vous qu’aucun prêt actif ou solde impayé n’est encore en cours sur votre
                    dossier client.
                  </li>
                  <li>
                    Envoyez une demande écrite à{' '}
                    <strong className="font-mono text-xs text-[#173F1E] dark:text-[#B5F4C8]">
                      contact@sopra-cm.example
                    </strong>{' '}
                    avec pour objet « Suppression de données SOPRA », en indiquant votre{' '}
                    <strong>nom complet</strong>, votre <strong>numéro de téléphone</strong> et votre{' '}
                    <strong>identifiant client (ex. SOP-CL-2026-XXX)</strong>.
                  </li>
                  <li>
                    Vous pouvez également déposer votre demande directement via le formulaire de
                    contact du site public SOPRA (Yaoundé, Cameroun).
                  </li>
                </ol>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  2. Données supprimées et délai d’exécution
                </h2>
                <p>
                  Après vérification de votre identité sur le numéro associé, SOPRA procède sous{' '}
                  <strong>48 heures ouvrées</strong> à l’effacement définitif de votre profil, de
                  vos identifiants d’accès, de vos journaux OTP WhatsApp et de vos documents KYC
                  téléversés (CNI, carte d’étudiant, reçus). Seules les écritures comptables
                  strictement requises par les obligations légales camerounaises et CEMAC peuvent
                  être archivées sous forme anonymisée.
                </p>
              </section>
            </div>
          )}

          {docType === 'legal' && (
            <div className="space-y-5 text-sm leading-relaxed text-[#334A37] dark:text-[#C8DCD0]">
              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  1. Éditeur du service
                </h2>
                <p>
                  <strong>SOPRA Microfinance</strong> — Plateforme de microcrédit à court terme pour
                  étudiants et actifs urbains. Zone pilote : Yaoundé, République du Cameroun.
                </p>
                <p>
                  Courriel de contact : <span className="font-mono text-xs">contact@sopra-cm.example</span>
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173F1E] dark:text-[#ECF5EE]">
                  2. Cadre réglementaire
                </h2>
                <p>
                  Les paramètres financiers de référence présentés sur la plateforme sont soumis à la
                  validation juridique et aux agréments réglementaires applicables aux
                  établissements et opérations de microfinance au Cameroun et en zone CEMAC.
                </p>
              </section>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D9E5DC] pt-6 dark:border-[#1E3B25]">
            <button
              type="button"
              onClick={onBackToPublicSite}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#D9E5DC] bg-[#F6F9F6] px-5 py-2 text-xs font-semibold text-[#173F1E] hover:bg-[#EAF1EC] dark:border-[#224129] dark:bg-[#08150B] dark:text-[#ECF5EE] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Revenir à l’accueil SOPRA</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="min-h-[40px] rounded-full bg-[#173F1E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
            >
              Accéder à mon espace client
            </button>
          </div>
        </article>
      </main>
    </div>
  );
}
