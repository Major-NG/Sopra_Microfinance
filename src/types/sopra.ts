export type VerificationStatus =
  | 'EN_ATTENTE'
  | 'EN_COURS'
  | 'VERIFIE'
  | 'REFUSE'
  | 'DOCUMENTS_COMPLEMENTAIRES';

export type AccountStatus = 'ACTIF' | 'SUSPENDU_RETARD' | 'BLOQUE';

export type LoanRequestStatus =
  | 'EN_ATTENTE'
  | 'EN_COURS_EXAMEN'
  | 'INFOS_COMPLEMENTAIRES'
  | 'EN_ATTENTE_CONFIRMATION_CONDITIONS'
  | 'EN_ATTENTE_DECAISSEMENT'
  | 'ACCEPTEE'
  | 'REFUSEE'
  | 'ANNULEE';

export type LoanStatus =
  | 'EN_ATTENTE_DECAISSEMENT'
  | 'ACTIF'
  | 'EN_RETARD'
  | 'RENOUVELE'
  | 'REMBOURSE';

export type PaymentOperator = 'ORANGE_MONEY' | 'MTN_MOMO';

export type RepaymentDeclarationStatus =
  | 'EN_ATTENTE_VERIFICATION'
  | 'CONFIRME'
  | 'REJETE';

export type PartialProposalStatus =
  | 'EN_ATTENTE'
  | 'ACCEPTEE'
  | 'REFUSEE';

export type RenewalRequestStatus =
  | 'EN_ATTENTE'
  | 'ACCEPTEE'
  | 'REFUSEE';

export interface IdentityDocument {
  id: string;
  type: 'CNI' | 'CARTE_ETUDIANT' | 'AUTRE';
  documentNumber: string;
  fileName: string;
  fileId?: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedAt: string;
  status: VerificationStatus;
}

export interface InterestPeriod {
  id: string;
  startDate: string; // ISO date YYYY-MM-DD
  endDate: string | null; // null if currently active period
  capitalUsed: number;
  daysUsed: number;
  interestAccrued: number;
  label: string;
}

export interface RepaymentDeclaration {
  id: string;
  loanId: string;
  amount: number;
  operator: PaymentOperator;
  senderPhone: string;
  transactionRef: string;
  transferDateTime: string;
  proofFileName?: string;
  proofFileId?: string;
  comment?: string;
  declaredAt: string;
  confirmedAt?: string;
  status: RepaymentDeclarationStatus;
  rejectionReason?: string;
  allocation?: {
    penalty: number;
    principal: number;
    interest: number;
  };
}

export interface PartialRepaymentProposal {
  id: string;
  loanId: string;
  proposedAmount: number;
  reason: string;
  submittedAt: string;
  status: PartialProposalStatus;
  adminNote?: string;
}

export interface RenewalRequest {
  id: string;
  loanId: string;
  principalBasis: number;
  durationDays: number;
  interestsDueToPay: number;
  penaltiesDueToPay: number;
  submittedAt: string;
  status: RenewalRequestStatus;
  adminNote?: string;
}

export interface Loan {
  id: string;
  requestId: string;
  principalInitial: number;
  principalRemaining: number;
  interestRatePer10k30d: number; // 1300 FCFA default
  interestEstimatedAtStart: number;
  interestPaid: number;
  penaltyPaid: number;
  disbursedAt: string; // ISO YYYY-MM-DD
  dueDate: string; // ISO YYYY-MM-DD
  durationDays: number;
  renewalsCount: number;
  maxRenewals: number; // 1 in V1
  status: LoanStatus;
  closedAt?: string;
  interestPeriods: InterestPeriod[];
  repayments: RepaymentDeclaration[];
  partialProposals: PartialRepaymentProposal[];
  renewalRequests: RenewalRequest[];
}

export interface LoanRequest {
  id: string;
  submittedAt: string;
  requestedAmount: number;
  requestedDurationDays: number;
  purpose: string;
  detailedNeed: string;
  repaymentSource: string;
  repaymentPlan: string;
  desiredDisbursementDate?: string;
  status: LoanRequestStatus;
  decisionDate?: string;
  decisionNote?: string;
  finalOffer?: {
    approvedAmount: number;
    approvedDurationDays: number;
    estimatedInterest: number;
    totalAtMaturity: number;
    estimatedDueDate: string;
    ratePer10k30d: number;
  };
}

export interface ClientNotification {
  id: string;
  title: string;
  message: string;
  category:
    | 'IDENTITE'
    | 'DEMANDE'
    | 'DECAISSEMENT'
    | 'ECHEANCE'
    | 'RETARD'
    | 'PAIEMENT'
    | 'RENOUVELLEMENT'
    | 'PLAFOND';
  createdAt: string;
  read: boolean;
}

export interface SensitiveChangeRequest {
  id: string;
  field: 'TELEPHONE' | 'DOCUMENT_IDENTITE';
  requestedValue: string;
  reason: string;
  submittedAt: string;
  status: 'EN_ATTENTE' | 'APPROUVEE' | 'REFUSEE';
}

export interface ClientProfile {
  id: string; // e.g. SOP-CL-2026-014
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  avatarColor?: string;
  phone: string;
  email?: string;
  birthDate?: string;
  address: string;
  institutionOrActivity: string;
  sponsorId?: string;
  registeredAt: string;
  termsAcceptedAt: string;
  termsVersion: string;
  verificationStatus: VerificationStatus;
  verificationNote?: string;
  accountStatus: AccountStatus;
  repaidLoansCount: number;
  trustLevelLabel: string;
  borrowingCeiling: number;
  documents: IdentityDocument[];
  loans: Loan[];
  loanRequests: LoanRequest[];
  notifications: ClientNotification[];
  sensitiveChangeRequests: SensitiveChangeRequest[];
}

export type AuditActionCategory =
  | 'IDENTITE'
  | 'DEMANDE_PRET'
  | 'DECAISSEMENT'
  | 'REMBOURSEMENT'
  | 'RENOUVELLEMENT'
  | 'COMPTE_CLIENT'
  | 'MODIFICATION_PROFIL';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  category: AuditActionCategory;
  clientId: string;
  clientName: string;
  targetId: string;
  summary: string;
  details: string;
}

