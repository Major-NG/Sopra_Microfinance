import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type {
  AccountStatus,
  LoanRequestStatus,
  LoanStatus,
  RepaymentDeclarationStatus,
  VerificationStatus,
} from '../types/sopra';

interface StatusDisplayProps {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  icon?: 'check' | 'clock' | 'alert' | 'x' | 'lock' | 'refresh' | 'search';
}

export function StatusText({ label, tone, icon = 'clock' }: StatusDisplayProps) {
  const toneClasses: Record<StatusDisplayProps['tone'], string> = {
    success: 'text-[#137A16] dark:text-[#6EE779]',
    warning: 'text-[#B45309] dark:text-[#FBBF24]',
    danger: 'text-[#B91C1C] dark:text-[#F87171]',
    info: 'text-[#173F1E] dark:text-[#8CE9A8]',
    neutral: 'text-[#4B604F] dark:text-[#A8C2AE]',
  };

  const IconMap = {
    check: CheckCircle2,
    clock: Clock,
    alert: AlertTriangle,
    x: XCircle,
    lock: Lock,
    refresh: RefreshCw,
    search: FileSearch,
  };

  const Icon = IconMap[icon];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${toneClasses[tone]}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function VerificationStatusDisplay({ status }: { status: VerificationStatus }) {
  switch (status) {
    case 'VERIFIE':
      return <StatusText label="Identité vérifiée" tone="success" icon="check" />;
    case 'EN_COURS':
      return <StatusText label="Vérification en cours" tone="info" icon="search" />;
    case 'DOCUMENTS_COMPLEMENTAIRES':
      return <StatusText label="Documents complémentaires requis" tone="warning" icon="alert" />;
    case 'REFUSE':
      return <StatusText label="Vérification refusée" tone="danger" icon="x" />;
    default:
      return <StatusText label="En attente de validation" tone="warning" icon="clock" />;
  }
}

export function LoanStatusDisplay({ status }: { status: LoanStatus }) {
  switch (status) {
    case 'ACTIF':
      return <StatusText label="Actif · En cours" tone="success" icon="check" />;
    case 'EN_RETARD':
      return <StatusText label="En retard" tone="danger" icon="alert" />;
    case 'RENOUVELE':
      return <StatusText label="Renouvelé · Actif" tone="info" icon="refresh" />;
    case 'REMBOURSE':
      return <StatusText label="Entièrement remboursé" tone="neutral" icon="check" />;
    case 'EN_ATTENTE_DECAISSEMENT':
      return <StatusText label="En attente de décaissement" tone="warning" icon="clock" />;
  }
}

export function RequestStatusDisplay({ status }: { status: LoanRequestStatus }) {
  switch (status) {
    case 'ACCEPTEE':
      return <StatusText label="Acceptée & décaissée" tone="success" icon="check" />;
    case 'EN_ATTENTE_CONFIRMATION_CONDITIONS':
      return <StatusText label="Conditions à confirmer" tone="warning" icon="alert" />;
    case 'EN_ATTENTE_DECAISSEMENT':
      return <StatusText label="En attente de décaissement" tone="info" icon="clock" />;
    case 'EN_COURS_EXAMEN':
      return <StatusText label="En cours d'examen" tone="info" icon="search" />;
    case 'INFOS_COMPLEMENTAIRES':
      return <StatusText label="Infos complémentaires demandées" tone="warning" icon="alert" />;
    case 'REFUSEE':
      return <StatusText label="Refusée" tone="danger" icon="x" />;
    case 'ANNULEE':
      return <StatusText label="Annulée" tone="neutral" icon="x" />;
    default:
      return <StatusText label="En attente de traitement" tone="warning" icon="clock" />;
  }
}

export function RepaymentStatusDisplay({ status }: { status: RepaymentDeclarationStatus }) {
  switch (status) {
    case 'CONFIRME':
      return <StatusText label="Confirmé" tone="success" icon="check" />;
    case 'REJETE':
      return <StatusText label="Rejeté" tone="danger" icon="x" />;
    default:
      return <StatusText label="En attente de vérification" tone="warning" icon="clock" />;
  }
}

export function AccountStatusDisplay({ status }: { status: AccountStatus }) {
  switch (status) {
    case 'ACTIF':
      return <StatusText label="Compte actif" tone="success" icon="check" />;
    case 'SUSPENDU_RETARD':
      return <StatusText label="Suspendu (retard)" tone="danger" icon="lock" />;
    case 'BLOQUE':
      return <StatusText label="Compte bloqué" tone="danger" icon="x" />;
  }
}
