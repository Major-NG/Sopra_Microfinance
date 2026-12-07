import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { auditLogs, clientProfiles, otpChallenges, uploadedFiles, users } from './schema.ts';
import {
  DEMO_SCENARIOS,
  INITIAL_AUDIT_LOGS,
  PROTOTYPE_TODAY,
} from '../data/mockClientData.ts';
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
} from '../lib/financeEngine.ts';
import type {
  AccountStatus,
  AuditActionCategory,
  AuditLogEntry,
  ClientProfile,
  Loan,
  LoanRequest,
  PaymentOperator,
  RepaymentDeclaration,
  VerificationStatus,
} from '../types/sopra.ts';

export function normalizePhoneInput(raw: string): string {
  // Preserves digits, +, *, # (so dedicated phone numbers and USSD-like admin codes work with type="tel")
  return raw.replace(/[^0-9+*#]/g, '');
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const DEMO_CLIENT_CODES = new Set(DEMO_SCENARIOS.map((s) => s.profile.id));

function resolveDefaultReferenceDate(clientCode: string, supplied?: string): string {
  const clean = supplied?.trim();
  if (clean && /^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  return DEMO_CLIENT_CODES.has(clientCode) ? PROTOTYPE_TODAY : getTodayIsoYaounde();
}

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const existing = await db
          .select({ clientCode: clientProfiles.clientCode })
          .from(clientProfiles)
          .limit(1);

        if (existing.length > 0) {
          return;
        }

        for (const scenario of DEMO_SCENARIOS) {
          const p = scenario.profile;
          const uid = `sopra-demo-${scenario.id}`;
          const phoneNorm = normalizePhoneInput(p.phone);

          const upsertedUsers = await db
            .insert(users)
            .values({
              uid,
              email: p.email ?? '',
              phone: p.phone,
              phoneNormalized: phoneNorm,
              passwordHash: null,
              role: 'CLIENT',
              displayName: `${p.firstName} ${p.lastName}`,
              clientCode: p.id,
            })
            .onConflictDoUpdate({
              target: users.uid,
              set: {
                email: p.email ?? '',
                displayName: `${p.firstName} ${p.lastName}`,
                clientCode: p.id,
              },
            })
            .returning();

          const userRow = upsertedUsers[0];
          if (!userRow) continue;

          await db
            .insert(clientProfiles)
            .values({
              clientCode: p.id,
              userId: userRow.id,
              firstName: p.firstName,
              lastName: p.lastName,
              phone: p.phone,
              email: p.email ?? '',
              birthDate: p.birthDate ?? '',
              address: p.address,
              institution: p.institutionOrActivity,
              avatarUrl: p.avatarUrl ?? null,
              avatarColor: p.avatarColor ?? 'bg-[#173F1E]',
              sponsorId: p.sponsorId ?? null,
              sponsorName: null,
              verificationStatus: p.verificationStatus,
              verificationNote: p.verificationNote ?? null,
              accountStatus: p.accountStatus,
              trustTier: p.trustLevelLabel,
              borrowingCeiling: p.borrowingCeiling,
              completedLoansCount: p.repaidLoansCount,
              joinedAt: p.registeredAt,
              termsAcceptedAt: p.termsAcceptedAt,
              termsVersion: p.termsVersion,
              documentsJson: p.documents,
              loanRequestsJson: p.loanRequests,
              loansJson: p.loans,
              notificationsJson: p.notifications,
              sensitiveChangesJson: p.sensitiveChangeRequests,
            })
            .onConflictDoNothing();
        }

        for (const log of INITIAL_AUDIT_LOGS) {
          await db
            .insert(auditLogs)
            .values({
              logId: log.id,
              timestampLabel: log.timestamp,
              actor: log.actor,
              category: log.category,
              clientId: log.clientId,
              clientName: log.clientName,
              targetId: log.targetId,
              summary: log.summary,
              details: log.details,
            })
            .onConflictDoNothing();
        }
      } catch (error) {
        seedPromise = null;
        console.error('Database seed failed:', error);
        throw new Error('Impossible d’initialiser les données de la plateforme.', { cause: error });
      }
    })();
  }
  return seedPromise;
}

function rowToClientProfile(row: typeof clientProfiles.$inferSelect): ClientProfile {
  return {
    id: row.clientCode,
    firstName: row.firstName,
    lastName: row.lastName,
    avatarUrl: row.avatarUrl ?? undefined,
    avatarColor: row.avatarColor,
    phone: row.phone,
    email: row.email || undefined,
    birthDate: row.birthDate || undefined,
    address: row.address,
    institutionOrActivity: row.institution,
    sponsorId: row.sponsorId ?? undefined,
    registeredAt: row.joinedAt,
    termsAcceptedAt: row.termsAcceptedAt || row.joinedAt,
    termsVersion: row.termsVersion || 'CGU v1.0',
    verificationStatus: row.verificationStatus as VerificationStatus,
    verificationNote: row.verificationNote ?? undefined,
    accountStatus: row.accountStatus as AccountStatus,
    repaidLoansCount: row.completedLoansCount,
    trustLevelLabel: row.trustTier,
    borrowingCeiling: row.borrowingCeiling,
    documents: row.documentsJson ?? [],
    loans: row.loansJson ?? [],
    loanRequests: row.loanRequestsJson ?? [],
    notifications: row.notificationsJson ?? [],
    sensitiveChangeRequests: row.sensitiveChangesJson ?? [],
  };
}

function rowToAuditLog(row: typeof auditLogs.$inferSelect): AuditLogEntry {
  return {
    id: row.logId,
    timestamp: row.timestampLabel,
    actor: row.actor,
    category: row.category as AuditActionCategory,
    clientId: row.clientId,
    clientName: row.clientName,
    targetId: row.targetId,
    summary: row.summary,
    details: row.details,
  };
}

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Client SOPRA',
        role: 'CLIENT',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database getOrCreateUser failed:', error);
    throw new Error('Erreur lors de la synchronisation du compte utilisateur.', { cause: error });
  }
}

export async function findUserByPhoneNormalized(phoneNormalized: string) {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.phoneNormalized, phoneNormalized))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database findUserByPhoneNormalized failed:', error);
    throw new Error('Erreur lors de la vérification des identifiants.', { cause: error });
  }
}

export async function findUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database findUserByUid failed:', error);
    throw new Error('Erreur lors de la lecture du compte utilisateur.', { cause: error });
  }
}

export async function hasConfiguredAdminInDb(): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'ADMIN'))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    console.error('Database hasConfiguredAdminInDb failed:', error);
    throw new Error('Erreur lors de la vérification du statut administrateur.', { cause: error });
  }
}

export function hasEnvAdminConfigured(): boolean {
  const envPhone = (process.env.SOPRA_ADMIN_PHONE ?? '').trim();
  const envPass = (process.env.SOPRA_ADMIN_PASSCODE ?? '').trim();
  return envPhone.length > 0 && envPass.length > 0;
}

export async function createFirstAdminAccount(params: {
  phone: string;
  password: string;
  displayName: string;
}) {
  try {
    await ensureSeeded();
    const alreadyExists = await hasConfiguredAdminInDb();
    if (alreadyExists || hasEnvAdminConfigured()) {
      throw new Error('ADMIN_ALREADY_CONFIGURED');
    }

    const phoneNorm = normalizePhoneInput(params.phone);
    if (phoneNorm.length < 4) {
      throw new Error('INVALID_ADMIN_PHONE');
    }

    const existingWithPhone = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phoneNormalized, phoneNorm))
      .limit(1);

    if (existingWithPhone.length > 0) {
      throw new Error('PHONE_ALREADY_USED');
    }

    const passwordHash = hashPasswordScrypt(params.password);
    const uid = `sopra-admin-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: '',
        phone: params.phone.trim(),
        phoneNormalized: phoneNorm,
        passwordHash,
        role: 'ADMIN',
        displayName: params.displayName.trim() || 'Administrateur SOPRA',
      })
      .returning();

    const adminRow = inserted[0];
    await appendAuditLogEntry({
      category: 'COMPTE_CLIENT',
      clientId: adminRow.uid,
      clientName: adminRow.displayName,
      targetId: adminRow.uid,
      summary: 'Compte administrateur principal initialisé',
      details: 'Identifiant téléphonique administrateur enregistré de manière sécurisée.',
      actor: adminRow.displayName,
    });

    return adminRow;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'ADMIN_ALREADY_CONFIGURED' ||
        error.message === 'INVALID_ADMIN_PHONE' ||
        error.message === 'PHONE_ALREADY_USED')
    ) {
      throw error;
    }
    console.error('Database createFirstAdminAccount failed:', error);
    throw new Error('Impossible d’initialiser le compte administrateur.', { cause: error });
  }
}

async function syncOverdueStatusForRealProfile(
  row: typeof clientProfiles.$inferSelect
): Promise<ClientProfile> {
  const profile = rowToClientProfile(row);
  if (DEMO_CLIENT_CODES.has(profile.id)) {
    return profile;
  }

  const todayIso = getTodayIsoYaounde();
  let changed = false;
  const overdueLoanIds: string[] = [];

  const nextLoans = profile.loans.map((loan) => {
    if (loan.status === 'REMBOURSE') return loan;
    const fin = computeLoanFinancials(loan, todayIso);
    if (fin.isOverdue && loan.status !== 'EN_RETARD') {
      changed = true;
      overdueLoanIds.push(loan.id);
      return { ...loan, status: 'EN_RETARD' as const };
    }
    return loan;
  });

  const hasOverdueLoan = nextLoans.some((l) => l.status === 'EN_RETARD');
  let nextAccountStatus = profile.accountStatus;
  let nextNotifications = profile.notifications;

  if (hasOverdueLoan && profile.accountStatus === 'ACTIF') {
    changed = true;
    nextAccountStatus = 'SUSPENDU_RETARD';
    const label =
      overdueLoanIds[0] || nextLoans.find((l) => l.status === 'EN_RETARD')?.id || '';
    nextNotifications = [
      {
        id: `NOTIF-RETARD-${Date.now()}`,
        title: `Échéance dépassée (${label})`,
        message:
          'Votre prêt a dépassé sa date d’échéance. Un délai de grâce de 3 jours calendaires s’applique avant pénalités. Votre compte est suspendu pour toute nouvelle demande jusqu’à régularisation.',
        category: 'RETARD',
        createdAt: `${todayIso} 08:00`,
        read: false,
      },
      ...profile.notifications,
    ];
  }

  if (!changed) {
    return profile;
  }

  const updated = await db
    .update(clientProfiles)
    .set({
      accountStatus: nextAccountStatus,
      loansJson: nextLoans,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, profile.id))
    .returning();

  for (const loanId of overdueLoanIds) {
    await appendAuditLogEntry({
      actor: 'Automate Échéances · SOPRA',
      category: 'COMPTE_CLIENT',
      clientId: profile.id,
      clientName: `${profile.firstName} ${profile.lastName}`,
      targetId: loanId,
      summary: `Passage automatique en retard (${loanId})`,
      details: `Échéance dépassée au ${formatShortDate(todayIso)}. Compte basculé au statut SUSPENDU_RETARD.`,
    });
  }

  return updated[0] ? rowToClientProfile(updated[0]) : profile;
}

export async function getClientProfileByCode(clientCode: string): Promise<ClientProfile | null> {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(clientProfiles)
      .where(eq(clientProfiles.clientCode, clientCode))
      .limit(1);
    return rows[0] ? await syncOverdueStatusForRealProfile(rows[0]) : null;
  } catch (error) {
    console.error('Database getClientProfileByCode failed:', error);
    throw new Error('Impossible de charger le dossier client.', { cause: error });
  }
}

export async function ensureClientProfileForGoogleUser(
  userRow: typeof users.$inferSelect
): Promise<ClientProfile> {
  try {
    await ensureSeeded();
    if (userRow.clientCode) {
      const existing = await getClientProfileByCode(userRow.clientCode);
      if (existing) return existing;
    }

    if (userRow.email) {
      const byEmail = await db
        .select()
        .from(clientProfiles)
        .where(eq(clientProfiles.email, userRow.email))
        .limit(1);
      if (byEmail[0]) {
        await db
          .update(users)
          .set({ clientCode: byEmail[0].clientCode, updatedAt: new Date() })
          .where(eq(users.id, userRow.id));
        return rowToClientProfile(byEmail[0]);
      }
    }

    const parts = (userRow.displayName || 'Client SOPRA').trim().split(/\s+/);
    const firstName = parts[0] || 'Client';
    const lastName = parts.slice(1).join(' ') || 'SOPRA';
    const clientCode = `SOP-CL-2026-${Math.floor(100 + Math.random() * 899)}`;

    const todayIso = getTodayIsoYaounde();
    const inserted = await db
      .insert(clientProfiles)
      .values({
        clientCode,
        userId: userRow.id,
        firstName,
        lastName,
        phone: userRow.phone ?? '+237 6 00 00 00 00',
        email: userRow.email || '',
        birthDate: '',
        address: 'Yaoundé, Cameroun',
        institution: 'À compléter dans votre profil',
        avatarColor: 'bg-[#173F1E]',
        joinedAt: todayIso,
        termsAcceptedAt: new Date().toISOString(),
        termsVersion: 'CGU v1.0',
        verificationStatus: 'EN_ATTENTE',
        verificationNote:
          'Compte créé via Google. Veuillez compléter vos pièces d’identité dans Profil & KYC.',
        accountStatus: 'ACTIF',
        completedLoansCount: 0,
        trustTier: 'Palier Initial',
        borrowingCeiling: 20000,
        documentsJson: [],
        loanRequestsJson: [],
        loansJson: [],
        notificationsJson: [
          {
            id: `NOTIF-${Date.now()}`,
            title: 'Bienvenue sur SOPRA',
            message:
              'Complétez votre profil et vos pièces d’identité dans Profil & KYC pour activer vos demandes de prêt.',
            category: 'IDENTITE',
            createdAt: `${todayIso} 12:00`,
            read: false,
          },
        ],
        sensitiveChangesJson: [],
      })
      .returning();

    await db
      .update(users)
      .set({ clientCode, updatedAt: new Date() })
      .where(eq(users.id, userRow.id));

    return rowToClientProfile(inserted[0]);
  } catch (error) {
    console.error('Database ensureClientProfileForGoogleUser failed:', error);
    throw new Error('Impossible de créer le profil client associé.', { cause: error });
  }
}

export async function registerClientAccount(input: {
  profile: ClientProfile;
  password: string;
}) {
  try {
    await ensureSeeded();
    const p = input.profile;
    const phoneNorm = normalizePhoneInput(p.phone);
    if (phoneNorm.length < 6) {
      throw new Error('INVALID_PHONE');
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phoneNormalized, phoneNorm))
      .limit(1);

    if (existing.length > 0) {
      throw new Error('PHONE_ALREADY_USED');
    }

    const uid = `sopra-tel-${crypto.randomUUID()}`;
    const passwordHash = hashPasswordScrypt(input.password);

    const insertedUser = await db
      .insert(users)
      .values({
        uid,
        email: p.email ?? '',
        phone: p.phone,
        phoneNormalized: phoneNorm,
        passwordHash,
        role: 'CLIENT',
        displayName: `${p.firstName} ${p.lastName}`,
        clientCode: p.id,
      })
      .returning();

    const userRow = insertedUser[0];

    const insertedProfile = await db
      .insert(clientProfiles)
      .values({
        clientCode: p.id,
        userId: userRow.id,
        firstName: p.firstName,
        lastName: p.lastName,
        phone: p.phone,
        email: p.email ?? '',
        birthDate: p.birthDate ?? '',
        address: p.address,
        institution: p.institutionOrActivity,
        avatarUrl: p.avatarUrl ?? null,
        avatarColor: p.avatarColor ?? 'bg-[#173F1E]',
        sponsorId: p.sponsorId ?? null,
        joinedAt: p.registeredAt,
        termsAcceptedAt: p.termsAcceptedAt,
        termsVersion: p.termsVersion,
        verificationStatus: 'EN_ATTENTE',
        verificationNote: p.verificationNote ?? null,
        accountStatus: 'ACTIF',
        completedLoansCount: 0,
        trustTier: 'Palier Initial',
        borrowingCeiling: 20000,
        documentsJson: p.documents,
        loanRequestsJson: p.loanRequests,
        loansJson: p.loans,
        notificationsJson: p.notifications,
        sensitiveChangesJson: p.sensitiveChangeRequests,
      })
      .returning();

    await appendAuditLogEntry({
      actor: 'Système OTP WhatsApp',
      category: 'IDENTITE',
      clientId: p.id,
      clientName: `${p.firstName} ${p.lastName}`,
      targetId: p.documents[0]?.id ?? p.id,
      summary: 'Nouveau compte client inscrit (OTP validé)',
      details: `Dossier enregistré en file d’attente KYC pour ${p.firstName} ${p.lastName} (${p.phone}).`,
    });

    return {
      user: userRow,
      profile: rowToClientProfile(insertedProfile[0]),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INVALID_PHONE' || error.message === 'PHONE_ALREADY_USED')
    ) {
      throw error;
    }
    console.error('Database registerClientAccount failed:', error);
    throw new Error('Impossible de finaliser l’inscription en base de données.', { cause: error });
  }
}

export async function saveClientSelfProfileUpdate(
  clientCode: string,
  incoming: ClientProfile,
  options?: { allowDemoMutations?: boolean }
): Promise<ClientProfile | null> {
  try {
    await ensureSeeded();
    const existingRow = await db
      .select()
      .from(clientProfiles)
      .where(eq(clientProfiles.clientCode, clientCode))
      .limit(1);

    const existing = existingRow[0];
    if (!existing) return null;

    const allowDemo = Boolean(options?.allowDemoMutations);
    const existingLoans = existing.loansJson ?? [];
    const existingRequests = existing.loanRequestsJson ?? [];

    // Enforce server authority on real client accounts:
    // clients cannot self-approve KYC, unfreeze accounts, raise borrowing ceiling, alter loan balances, or modify approved offers.
    const safeLoans = allowDemo
      ? incoming.loans
      : existingLoans.map((serverLoan) => {
          const clientLoan = incoming.loans.find((l) => l.id === serverLoan.id);
          if (!clientLoan) return serverLoan;

          const existingRepIds = new Set(serverLoan.repayments.map((r) => r.id));
          const newRepayments = clientLoan.repayments.filter(
            (r) => !existingRepIds.has(r.id) && r.status === 'EN_ATTENTE_VERIFICATION'
          );

          const existingPropIds = new Set(serverLoan.partialProposals.map((p) => p.id));
          const newProps = clientLoan.partialProposals.filter(
            (p) => !existingPropIds.has(p.id) && p.status === 'EN_ATTENTE'
          );

          const existingRenIds = new Set(serverLoan.renewalRequests.map((r) => r.id));
          const newRenewals = clientLoan.renewalRequests.filter(
            (r) => !existingRenIds.has(r.id) && r.status === 'EN_ATTENTE'
          );

          return {
            ...serverLoan,
            repayments: [...newRepayments, ...serverLoan.repayments],
            partialProposals: [...newProps, ...serverLoan.partialProposals],
            renewalRequests: [...newRenewals, ...serverLoan.renewalRequests],
          };
        });

    const existingReqIds = new Set(existingRequests.map((r) => r.id));
    const safeRequests = allowDemo
      ? incoming.loanRequests
      : [
          ...incoming.loanRequests.filter(
            (r) => !existingReqIds.has(r.id) && r.status === 'EN_ATTENTE'
          ),
          ...existingRequests.map((serverReq) => {
            const clientReq = incoming.loanRequests.find((r) => r.id === serverReq.id);
            if (!clientReq) return serverReq;
            if (
              serverReq.status === 'EN_ATTENTE_CONFIRMATION_CONDITIONS' &&
              clientReq.status === 'EN_ATTENTE_DECAISSEMENT'
            ) {
              return { ...serverReq, status: 'EN_ATTENTE_DECAISSEMENT' as const };
            }
            if (
              (serverReq.status === 'EN_ATTENTE' ||
                serverReq.status === 'EN_ATTENTE_CONFIRMATION_CONDITIONS') &&
              clientReq.status === 'ANNULEE'
            ) {
              return { ...serverReq, status: 'ANNULEE' as const };
            }
            return serverReq;
          }),
        ];

    const updated = await db
      .update(clientProfiles)
      .set({
        address: incoming.address,
        institution: incoming.institutionOrActivity,
        avatarUrl: incoming.avatarUrl ?? null,
        avatarColor: incoming.avatarColor ?? existing.avatarColor,
        documentsJson: incoming.documents,
        loanRequestsJson: safeRequests,
        loansJson: safeLoans,
        notificationsJson: incoming.notifications,
        sensitiveChangesJson: incoming.sensitiveChangeRequests,
        updatedAt: new Date(),
      })
      .where(eq(clientProfiles.clientCode, clientCode))
      .returning();

    return updated[0] ? rowToClientProfile(updated[0]) : null;
  } catch (error) {
    console.error('Database saveClientSelfProfileUpdate failed:', error);
    throw new Error('Impossible de sauvegarder les modifications du profil.', { cause: error });
  }
}

export async function listAllClientProfiles(): Promise<ClientProfile[]> {
  try {
    await ensureSeeded();
    const rows = await db.select().from(clientProfiles).orderBy(clientProfiles.createdAt);
    return Promise.all(rows.map((row) => syncOverdueStatusForRealProfile(row)));
  } catch (error) {
    console.error('Database listAllClientProfiles failed:', error);
    throw new Error('Impossible de charger la liste des clients.', { cause: error });
  }
}

export async function listAuditLogs(): Promise<AuditLogEntry[]> {
  try {
    await ensureSeeded();
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id));
    return rows.map(rowToAuditLog);
  } catch (error) {
    console.error('Database listAuditLogs failed:', error);
    throw new Error('Impossible de charger le journal d’audit.', { cause: error });
  }
}

export async function appendAuditLogEntry(entry: {
  actor?: string;
  category: AuditActionCategory;
  clientId: string;
  clientName: string;
  targetId: string;
  summary: string;
  details: string;
}): Promise<AuditLogEntry> {
  try {
    const now = new Date();
    const datePart = getTodayIsoYaounde();
    const timePart = now.toLocaleTimeString('fr-FR', {
      timeZone: 'Africa/Douala',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const logId = `AUD-${datePart.slice(0, 4)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const timestampLabel = `${datePart} ${timePart}`;

    const inserted = await db
      .insert(auditLogs)
      .values({
        logId,
        timestampLabel,
        actor: entry.actor ?? 'Administrateur Principal · SOPRA',
        category: entry.category,
        clientId: entry.clientId,
        clientName: entry.clientName,
        targetId: entry.targetId,
        summary: entry.summary,
        details: entry.details,
      })
      .returning();

    return rowToAuditLog(inserted[0]);
  } catch (error) {
    console.error('Database appendAuditLogEntry failed:', error);
    throw new Error('Impossible d’enregistrer l’entrée dans le journal d’audit.', { cause: error });
  }
}

export async function adminSaveClientProfile(
  clientCode: string,
  nextProfile: ClientProfile,
  audit?: {
    category: AuditActionCategory;
    targetId: string;
    summary: string;
    details: string;
  },
  actorName?: string
): Promise<{ profile: ClientProfile; auditEntry?: AuditLogEntry } | null> {
  try {
    await ensureSeeded();
    const phoneNorm = normalizePhoneInput(nextProfile.phone);

    const updated = await db
      .update(clientProfiles)
      .set({
        firstName: nextProfile.firstName,
        lastName: nextProfile.lastName,
        phone: nextProfile.phone,
        email: nextProfile.email ?? '',
        birthDate: nextProfile.birthDate ?? '',
        address: nextProfile.address,
        institution: nextProfile.institutionOrActivity,
        avatarUrl: nextProfile.avatarUrl ?? null,
        avatarColor: nextProfile.avatarColor ?? 'bg-[#173F1E]',
        verificationStatus: nextProfile.verificationStatus,
        verificationNote: nextProfile.verificationNote ?? null,
        accountStatus: nextProfile.accountStatus,
        completedLoansCount: nextProfile.repaidLoansCount,
        trustTier: nextProfile.trustLevelLabel,
        borrowingCeiling: nextProfile.borrowingCeiling,
        documentsJson: nextProfile.documents,
        loanRequestsJson: nextProfile.loanRequests,
        loansJson: nextProfile.loans,
        notificationsJson: nextProfile.notifications,
        sensitiveChangesJson: nextProfile.sensitiveChangeRequests,
        updatedAt: new Date(),
      })
      .where(eq(clientProfiles.clientCode, clientCode))
      .returning();

    if (!updated[0]) return null;

    await db
      .update(users)
      .set({
        phone: nextProfile.phone,
        phoneNormalized: phoneNorm,
        email: nextProfile.email ?? '',
        displayName: `${nextProfile.firstName} ${nextProfile.lastName}`,
        updatedAt: new Date(),
      })
      .where(eq(users.clientCode, clientCode));

    let auditEntry: AuditLogEntry | undefined;
    if (audit) {
      auditEntry = await appendAuditLogEntry({
        actor: actorName || 'Administrateur Principal · SOPRA',
        category: audit.category,
        clientId: nextProfile.id,
        clientName: `${nextProfile.firstName} ${nextProfile.lastName}`,
        targetId: audit.targetId,
        summary: audit.summary,
        details: audit.details,
      });
    }

    return {
      profile: rowToClientProfile(updated[0]),
      auditEntry,
    };
  } catch (error) {
    console.error('Database adminSaveClientProfile failed:', error);
    throw new Error('Impossible de mettre à jour le dossier client.', { cause: error });
  }
}

export async function getUserByScenarioDemoId(scenarioId: string) {
  try {
    await ensureSeeded();
    const uid = `sopra-demo-${scenarioId}`;
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserByScenarioDemoId failed:', error);
    throw new Error('Impossible de charger le profil de démonstration.', { cause: error });
  }
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 Mo max

function detectSafeFileMime(buffer: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (buffer.length < 5) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

function sanitizeUploadFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() || 'document';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return cleaned || 'document';
}

export async function saveUploadedFile(params: {
  ownerClientCode: string | null;
  category: 'KYC_DOCUMENT' | 'PAYMENT_PROOF';
  originalName: string;
  dataBase64: string;
}): Promise<{
  fileId: string;
  uploadToken: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const cleanBase64 = params.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64) {
    throw new Error('EMPTY_FILE');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const detectedMime = detectSafeFileMime(buffer);
  if (!detectedMime) {
    throw new Error('UNSUPPORTED_FILE_TYPE');
  }

  const safeName = sanitizeUploadFilename(params.originalName);
  const fileId = `FILE-2026-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const uploadToken = params.ownerClientCode ? null : crypto.randomBytes(16).toString('hex');

  try {
    await db.insert(uploadedFiles).values({
      fileId,
      ownerClientCode: params.ownerClientCode,
      uploadToken,
      category: params.category,
      originalName: safeName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      dataBase64: buffer.toString('base64'),
    });

    return {
      fileId,
      uploadToken,
      originalName: safeName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
    };
  } catch (error) {
    console.error('Database saveUploadedFile failed:', error);
    throw new Error('Impossible d’enregistrer le fichier justificatif.', { cause: error });
  }
}

export async function bindUploadedFilesToClient(
  clientCode: string,
  bindings: { fileId: string; uploadToken: string }[]
): Promise<void> {
  if (!bindings.length) return;
  try {
    for (const item of bindings) {
      if (!item.fileId || !item.uploadToken) continue;
      const rows = await db
        .select()
        .from(uploadedFiles)
        .where(eq(uploadedFiles.fileId, item.fileId))
        .limit(1);
      const row = rows[0];
      if (!row || row.ownerClientCode || !row.uploadToken) continue;
      if (!timingSafeStringMatch(row.uploadToken, item.uploadToken)) continue;

      await db
        .update(uploadedFiles)
        .set({
          ownerClientCode: clientCode,
          uploadToken: null,
        })
        .where(eq(uploadedFiles.fileId, item.fileId));
    }
  } catch (error) {
    console.error('Database bindUploadedFilesToClient failed:', error);
    throw new Error('Impossible d’associer les pièces justificatives au dossier.', {
      cause: error,
    });
  }
}

export async function getUploadedFileById(fileId: string) {
  try {
    const rows = await db
      .select()
      .from(uploadedFiles)
      .where(eq(uploadedFiles.fileId, fileId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUploadedFileById failed:', error);
    throw new Error('Impossible de récupérer le fichier demandé.', { cause: error });
  }
}

/* ============================================================================
 * SERVER-SIDE WHATSAPP OTP CHALLENGES & PASSWORD RECOVERY
 * ========================================================================== */

function hashOtpCode(challengeId: string, code: string): string {
  return crypto.createHmac('sha256', challengeId).update(code).digest('hex');
}

export async function createOtpChallenge(params: {
  phone: string;
  purpose: 'REGISTER' | 'PASSWORD_RESET';
}) {
  await ensureSeeded();
  const phoneNorm = normalizePhoneInput(params.phone);
  if (phoneNorm.length < 6) {
    throw new Error('INVALID_PHONE');
  }

  const existingUsers = await db
    .select()
    .from(users)
    .where(eq(users.phoneNormalized, phoneNorm))
    .limit(1);
  const existingUser = existingUsers[0] ?? null;

  if (params.purpose === 'REGISTER' && existingUser) {
    throw new Error('PHONE_ALREADY_USED');
  }
  if (params.purpose === 'PASSWORD_RESET') {
    if (!existingUser || existingUser.role !== 'CLIENT') {
      throw new Error('USER_NOT_FOUND');
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const challengeId = `OTP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const codeHash = hashOtpCode(challengeId, code);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await db.insert(otpChallenges).values({
    challengeId,
    purpose: params.purpose,
    phone: params.phone.trim(),
    phoneNormalized: phoneNorm,
    codeHash,
    attemptsLeft: 3,
    expiresAt,
  });

  return {
    challengeId,
    code,
    phoneNormalized: phoneNorm,
    expiresInSeconds: 300,
  };
}

export async function verifyOtpChallenge(params: { challengeId: string; code: string }) {
  const rows = await db
    .select()
    .from(otpChallenges)
    .where(eq(otpChallenges.challengeId, params.challengeId))
    .limit(1);
  const row = rows[0];

  if (!row) throw new Error('OTP_NOT_FOUND');
  if (row.consumedAt) throw new Error('OTP_CONSUMED');
  if (row.expiresAt.getTime() < Date.now()) throw new Error('OTP_EXPIRED');
  if (row.attemptsLeft <= 0) throw new Error('OTP_LOCKED');

  const expectedHash = hashOtpCode(row.challengeId, params.code.trim());
  if (!timingSafeStringMatch(row.codeHash, expectedHash)) {
    const nextAttempts = Math.max(0, row.attemptsLeft - 1);
    await db
      .update(otpChallenges)
      .set({ attemptsLeft: nextAttempts })
      .where(eq(otpChallenges.challengeId, row.challengeId));
    throw new Error(`OTP_INVALID:${nextAttempts}`);
  }

  const verifiedToken = crypto.randomBytes(24).toString('hex');
  await db
    .update(otpChallenges)
    .set({ verifiedToken })
    .where(eq(otpChallenges.challengeId, row.challengeId));

  return {
    verifiedToken,
    purpose: row.purpose as 'REGISTER' | 'PASSWORD_RESET',
    phoneNormalized: row.phoneNormalized,
  };
}

export async function consumeVerifiedOtpChallenge(params: {
  challengeId: string;
  verifiedToken: string;
  purpose: 'REGISTER' | 'PASSWORD_RESET';
  phoneNormalized?: string;
}) {
  const rows = await db
    .select()
    .from(otpChallenges)
    .where(eq(otpChallenges.challengeId, params.challengeId))
    .limit(1);
  const row = rows[0];

  if (!row || row.purpose !== params.purpose || row.consumedAt) {
    throw new Error('OTP_REQUIRED');
  }
  if (row.expiresAt.getTime() < Date.now()) {
    throw new Error('OTP_EXPIRED');
  }
  if (!row.verifiedToken || !timingSafeStringMatch(row.verifiedToken, params.verifiedToken)) {
    throw new Error('OTP_REQUIRED');
  }
  if (params.phoneNormalized && row.phoneNormalized !== params.phoneNormalized) {
    throw new Error('OTP_PHONE_MISMATCH');
  }

  await db
    .update(otpChallenges)
    .set({ consumedAt: new Date() })
    .where(eq(otpChallenges.challengeId, row.challengeId));

  return row;
}

export async function resetClientPasswordByPhone(params: {
  phoneNormalized: string;
  newPassword: string;
}) {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.phoneNormalized, params.phoneNormalized))
    .limit(1);
  const userRow = rows[0];
  if (!userRow || userRow.role !== 'CLIENT') {
    throw new Error('USER_NOT_FOUND');
  }

  const passwordHash = hashPasswordScrypt(params.newPassword);
  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, userRow.id));

  await appendAuditLogEntry({
    actor: 'Système OTP WhatsApp',
    category: 'COMPTE_CLIENT',
    clientId: userRow.clientCode || userRow.uid,
    clientName: userRow.displayName || 'Client SOPRA',
    targetId: userRow.clientCode || userRow.uid,
    summary: 'Mot de passe client réinitialisé via OTP WhatsApp',
    details: 'Réinitialisation confirmée par code à usage unique.',
  });

  return userRow;
}

/* ============================================================================
 * SERVER-AUTHORITATIVE FINANCIAL & WORKFLOW ENGINE
 * ========================================================================== */

export async function submitClientLoanRequest(
  clientCode: string,
  input: {
    requestedAmount: number;
    requestedDurationDays: number;
    purpose: string;
    detailedNeed: string;
    repaymentSource: string;
    repaymentPlan: string;
    desiredDisbursementDate?: string;
    referenceDate?: string;
  }
): Promise<ClientProfile> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  if (profile.accountStatus !== 'ACTIF') {
    throw new Error('ACCOUNT_NOT_ACTIVE');
  }
  if (profile.verificationStatus !== 'VERIFIE') {
    throw new Error('KYC_NOT_VERIFIED');
  }
  if (profile.loans.some((l) => l.status !== 'REMBOURSE')) {
    throw new Error('ACTIVE_LOAN_EXISTS');
  }
  if (
    profile.loanRequests.some(
      (r) =>
        r.status === 'EN_ATTENTE' ||
        r.status === 'EN_COURS_EXAMEN' ||
        r.status === 'INFOS_COMPLEMENTAIRES' ||
        r.status === 'EN_ATTENTE_CONFIRMATION_CONDITIONS' ||
        r.status === 'EN_ATTENTE_DECAISSEMENT'
    )
  ) {
    throw new Error('OPEN_REQUEST_EXISTS');
  }

  const amount = Math.round(Number(input.requestedAmount));
  const duration = Number(input.requestedDurationDays);
  if (
    !Number.isFinite(amount) ||
    amount < SOPRA_FINANCE_PARAMS.minLoanAmount ||
    amount > profile.borrowingCeiling
  ) {
    throw new Error('INVALID_AMOUNT');
  }
  if (!(SOPRA_FINANCE_PARAMS.availableDurations as readonly number[]).includes(duration)) {
    throw new Error('INVALID_DURATION');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const newRequest: LoanRequest = {
    id: `DEM-${refDate.slice(0, 4)}-${crypto.randomInt(200, 999)}`,
    submittedAt: refDate,
    requestedAmount: amount,
    requestedDurationDays: duration,
    purpose: input.purpose.trim(),
    detailedNeed: input.detailedNeed.trim(),
    repaymentSource: input.repaymentSource.trim(),
    repaymentPlan: input.repaymentPlan.trim(),
    desiredDisbursementDate: input.desiredDisbursementDate?.trim() || undefined,
    status: 'EN_ATTENTE',
  };

  const nextRequests = [newRequest, ...profile.loanRequests];
  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: `Demande ${newRequest.id} enregistrée`,
      message: `Votre demande de ${formatFcfa(amount)} sur ${duration} jours est en attente de traitement par l’administration.`,
      category: 'DEMANDE' as const,
      createdAt: `${refDate} 10:05`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      loanRequestsJson: nextRequests,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  return rowToClientProfile(updated[0]);
}

export async function declareClientRepayment(
  clientCode: string,
  loanId: string,
  input: {
    amount: number;
    operator: PaymentOperator;
    senderPhone: string;
    transactionRef: string;
    transferDateTime: string;
    proofFileName?: string;
    proofFileId?: string;
    comment?: string;
    referenceDate?: string;
  }
): Promise<ClientProfile> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  const loan = profile.loans.find((l) => l.id === loanId);
  if (!loan || loan.status === 'REMBOURSE') {
    throw new Error('LOAN_NOT_FOUND_OR_CLOSED');
  }

  const normalizedRef = input.transactionRef.trim().toUpperCase();
  if (!normalizedRef || !input.senderPhone.trim()) {
    throw new Error('MISSING_PAYMENT_FIELDS');
  }

  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('INVALID_AMOUNT');
  }

  const duplicate = profile.loans.some((l) =>
    l.repayments.some(
      (r) => r.transactionRef.toUpperCase() === normalizedRef && r.status !== 'REJETE'
    )
  );
  if (duplicate) {
    throw new Error('DUPLICATE_TX_REF');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const newDeclaration: RepaymentDeclaration = {
    id: `RMB-${refDate.slice(0, 4)}-${crypto.randomInt(400, 999)}`,
    loanId,
    amount,
    operator: input.operator,
    senderPhone: input.senderPhone.trim(),
    transactionRef: normalizedRef,
    transferDateTime: input.transferDateTime.trim() || `${refDate} 14:30`,
    proofFileName: input.proofFileName,
    proofFileId: input.proofFileId,
    comment: input.comment?.trim() || undefined,
    declaredAt: `${refDate} 14:35`,
    status: 'EN_ATTENTE_VERIFICATION',
  };

  const nextLoans = profile.loans.map((l) =>
    l.id === loanId ? { ...l, repayments: [newDeclaration, ...l.repayments] } : l
  );
  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: `Paiement déclaré (${newDeclaration.id})`,
      message: `Votre déclaration de ${formatFcfa(amount)} (réf. ${normalizedRef}) est en attente de confirmation par l’administration.`,
      category: 'PAIEMENT' as const,
      createdAt: `${refDate} 14:35`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      loansJson: nextLoans,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  return rowToClientProfile(updated[0]);
}

export async function adminDisburseClientLoan(
  clientCode: string,
  input: {
    requestId: string;
    operator: PaymentOperator;
    transactionRef?: string;
    referenceDate?: string;
  },
  actorName?: string
): Promise<{ profile: ClientProfile; auditEntry: AuditLogEntry }> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  if (profile.verificationStatus !== 'VERIFIE') {
    throw new Error('KYC_NOT_VERIFIED');
  }
  if (profile.loans.some((l) => l.status !== 'REMBOURSE')) {
    throw new Error('ACTIVE_LOAN_EXISTS');
  }

  const request = profile.loanRequests.find((r) => r.id === input.requestId);
  if (!request || request.status !== 'EN_ATTENTE_DECAISSEMENT') {
    throw new Error('REQUEST_NOT_READY_FOR_DISBURSEMENT');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const amount = request.finalOffer?.approvedAmount ?? request.requestedAmount;
  const duration = request.finalOffer?.approvedDurationDays ?? request.requestedDurationDays;
  const estInterest = calculateInterest(amount, duration);
  const dueDate = addCalendarDays(refDate, duration);
  const newLoanId = `PRET-${refDate.slice(0, 4)}-${crypto.randomInt(200, 999)}`;
  const txRef =
    input.transactionRef?.trim() ||
    `${input.operator === 'ORANGE_MONEY' ? 'OM' : 'MOMO'}-DEC-${refDate.replace(/-/g, '').slice(2)}-${crypto.randomInt(100, 999)}`;

  const newLoan: Loan = {
    id: newLoanId,
    requestId: request.id,
    principalInitial: amount,
    principalRemaining: amount,
    interestRatePer10k30d: SOPRA_FINANCE_PARAMS.ratePer10000For30Days,
    interestEstimatedAtStart: estInterest,
    interestPaid: 0,
    penaltyPaid: 0,
    disbursedAt: refDate,
    dueDate,
    durationDays: duration,
    renewalsCount: 0,
    maxRenewals: 1,
    status: 'ACTIF',
    interestPeriods: [
      {
        id: `PER-${Date.now()}`,
        startDate: refDate,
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

  const nextRequests = profile.loanRequests.map((r) =>
    r.id === request.id
      ? {
          ...r,
          status: 'ACCEPTEE' as const,
          decisionDate: refDate,
          decisionNote: `Fonds transférés via ${input.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN Mobile Money'} (réf. ${txRef}).`,
        }
      : r
  );

  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: `Décaissement effectué (${newLoanId})`,
      message: `${formatFcfa(amount)} envoyés via ${input.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'} (réf. ${txRef}). Échéance : ${formatShortDate(dueDate)}.`,
      category: 'DECAISSEMENT' as const,
      createdAt: `${refDate} 12:10`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      loanRequestsJson: nextRequests,
      loansJson: [newLoan, ...profile.loans],
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  const auditEntry = await appendAuditLogEntry({
    actor: actorName || 'Administrateur Principal · SOPRA',
    category: 'DECAISSEMENT',
    clientId: profile.id,
    clientName: `${profile.firstName} ${profile.lastName}`,
    targetId: newLoanId,
    summary: `Décaissement ${formatFcfa(amount)} (${input.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'MTN MoMo'})`,
    details: `Référence transfert : ${txRef} · Prêt ${newLoanId} activé jusqu’au ${formatShortDate(dueDate)} pour ${profile.firstName} ${profile.lastName}.`,
  });

  return {
    profile: rowToClientProfile(updated[0]),
    auditEntry,
  };
}

export async function adminConfirmClientRepayment(
  clientCode: string,
  input: {
    loanId: string;
    declarationId: string;
    referenceDate?: string;
  },
  actorName?: string
): Promise<{ profile: ClientProfile; auditEntry: AuditLogEntry }> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  const loan = profile.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error('LOAN_NOT_FOUND');

  const declaration = loan.repayments.find((r) => r.id === input.declarationId);
  if (!declaration || declaration.status !== 'EN_ATTENTE_VERIFICATION') {
    throw new Error('DECLARATION_NOT_PENDING');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const fin = computeLoanFinancials(loan, refDate);
  const allocation = simulatePaymentAllocation({
    amount: declaration.amount,
    isOverdue: fin.isOverdue,
    penaltyDue: fin.penaltyRemaining,
    principalDue: fin.principalRemaining,
    interestDue: fin.interestRemaining,
  });

  let loanSettled = false;
  const updatedLoans = profile.loans.map((l) => {
    if (l.id !== loan.id) return l;

    const newPrincipalRemaining = Math.max(0, l.principalRemaining - allocation.principal);
    const newInterestPaid = l.interestPaid + allocation.interest;
    const newPenaltyPaid = l.penaltyPaid + allocation.penalty;

    const closedPeriods = l.interestPeriods.map((p) => {
      if (p.endDate !== null) return p;
      return {
        ...p,
        endDate: refDate,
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
              startDate: refDate,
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
      closedAt: isFullySettled ? refDate : undefined,
      interestPeriods: nextPeriods,
      repayments: l.repayments.map((r) =>
        r.id === declaration.id
          ? {
              ...r,
              status: 'CONFIRME' as const,
              confirmedAt: `${refDate} 15:00`,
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

  const nextRepaidCount = loanSettled ? profile.repaidLoansCount + 1 : profile.repaidLoansCount;
  const nextTier = getTrustTierForCount(nextRepaidCount);
  const nextAccountStatus =
    loanSettled && profile.accountStatus === 'SUSPENDU_RETARD'
      ? 'ACTIF'
      : profile.accountStatus;

  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: loanSettled
        ? `Prêt ${loan.id} soldé avec succès`
        : `Remboursement confirmé (${declaration.id})`,
      message: loanSettled
        ? `Votre paiement de ${formatFcfa(declaration.amount)} solde intégralement ${loan.id}. Votre plafond passe à ${formatFcfa(nextTier.ceilingFcfa)}.`
        : `Paiement de ${formatFcfa(declaration.amount)} confirmé (imputation : ${formatFcfa(allocation.penalty)} pén., ${formatFcfa(allocation.principal)} principal, ${formatFcfa(allocation.interest)} intérêts).`,
      category: loanSettled ? ('PLAFOND' as const) : ('PAIEMENT' as const),
      createdAt: `${refDate} 15:00`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      completedLoansCount: nextRepaidCount,
      trustTier: nextTier.label,
      borrowingCeiling: nextTier.ceilingFcfa,
      accountStatus: nextAccountStatus,
      loansJson: updatedLoans,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  const auditEntry = await appendAuditLogEntry({
    actor: actorName || 'Administrateur Principal · SOPRA',
    category: 'REMBOURSEMENT',
    clientId: profile.id,
    clientName: `${profile.firstName} ${profile.lastName}`,
    targetId: declaration.id,
    summary: `Confirmation paiement ${formatFcfa(declaration.amount)} (${declaration.transactionRef})`,
    details: `Prêt ${loan.id} · Imputation : ${formatFcfa(allocation.penalty)} pénalité, ${formatFcfa(allocation.principal)} principal, ${formatFcfa(allocation.interest)} intérêts. Prorata Option A appliqué au ${formatShortDate(refDate)}.`,
  });

  return {
    profile: rowToClientProfile(updated[0]),
    auditEntry,
  };
}

export async function adminDecideRenewal(
  clientCode: string,
  input: {
    loanId: string;
    reqId: string;
    approve: boolean;
    note?: string;
    overdueConfirmed?: boolean;
    referenceDate?: string;
  },
  actorName?: string
): Promise<{ profile: ClientProfile; auditEntry: AuditLogEntry }> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  const loan = profile.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error('LOAN_NOT_FOUND');

  const targetReq = loan.renewalRequests.find((r) => r.id === input.reqId);
  if (!targetReq || targetReq.status !== 'EN_ATTENTE') {
    throw new Error('REQUEST_NOT_PENDING');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const fin = computeLoanFinancials(loan, refDate);
  const isOverdue = loan.status === 'EN_RETARD' || fin.isOverdue;

  if (input.approve && loan.renewalsCount >= loan.maxRenewals) {
    throw new Error('MAX_RENEWALS_REACHED');
  }
  if (input.approve && isOverdue && !input.overdueConfirmed) {
    throw new Error('OVERDUE_REGULARIZATION_REQUIRED');
  }

  const cleanNote = input.note?.trim() || '';
  const newDueDate = addCalendarDays(refDate, loan.durationDays);
  const newBasis = loan.principalRemaining;
  const newInterestEst = calculateInterest(
    newBasis,
    loan.durationDays,
    loan.interestRatePer10k30d
  );

  const nextLoans = profile.loans.map((l) => {
    if (l.id !== loan.id) return l;

    if (!input.approve) {
      return {
        ...l,
        renewalRequests: l.renewalRequests.map((r) =>
          r.id === input.reqId
            ? {
                ...r,
                status: 'REFUSEE' as const,
                adminNote: cleanNote || 'Renouvellement refusé.',
              }
            : r
        ),
      };
    }

    const closedPeriods = l.interestPeriods.map((p) =>
      p.endDate !== null
        ? p
        : {
            ...p,
            endDate: refDate,
            daysUsed: fin.currentPeriodDaysUsed,
            interestAccrued: fin.accruedInterestCurrentPeriod,
          }
    );

    return {
      ...l,
      status: 'ACTIF' as const,
      dueDate: newDueDate,
      renewalsCount: l.renewalsCount + 1,
      interestPaid: l.interestPaid + fin.interestRemaining,
      penaltyPaid: l.penaltyPaid + fin.penaltyRemaining,
      interestEstimatedAtStart: newInterestEst,
      interestPeriods: [
        ...closedPeriods,
        {
          id: `PER-REN-${Date.now()}`,
          startDate: refDate,
          endDate: null,
          capitalUsed: newBasis,
          daysUsed: 0,
          interestAccrued: 0,
          label: `Renouvellement (${formatFcfa(newBasis)} · ${l.durationDays} j)`,
        },
      ],
      renewalRequests: l.renewalRequests.map((r) =>
        r.id === input.reqId
          ? {
              ...r,
              status: 'ACCEPTEE' as const,
              adminNote:
                cleanNote ||
                `Renouvelé pour ${l.durationDays} jours sur principal restant de ${formatFcfa(newBasis)}.`,
            }
          : r
      ),
    };
  });

  const nextAccountStatus =
    input.approve && profile.accountStatus === 'SUSPENDU_RETARD'
      ? 'ACTIF'
      : profile.accountStatus;

  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: input.approve
        ? `Renouvellement accepté (${loan.id})`
        : `Renouvellement refusé (${loan.id})`,
      message: input.approve
        ? `Votre prêt ${loan.id} est renouvelé pour ${loan.durationDays} jours jusqu’au ${formatShortDate(newDueDate)} sur le principal restant de ${formatFcfa(newBasis)}.`
        : cleanNote || 'Votre demande de renouvellement n’a pas été acceptée.',
      category: 'RENOUVELLEMENT' as const,
      createdAt: `${refDate} 16:00`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      accountStatus: nextAccountStatus,
      loansJson: nextLoans,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  const auditEntry = await appendAuditLogEntry({
    actor: actorName || 'Administrateur Principal · SOPRA',
    category: 'RENOUVELLEMENT',
    clientId: profile.id,
    clientName: `${profile.firstName} ${profile.lastName}`,
    targetId: input.reqId,
    summary: input.approve
      ? `Renouvellement approuvé sur ${loan.id} (${formatFcfa(newBasis)})`
      : `Refus renouvellement ${input.reqId}`,
    details: input.approve
      ? `Nouvelle échéance : ${formatShortDate(newDueDate)} · Durée identique (${loan.durationDays} j). Intérêts calculés uniquement sur le capital restant.`
      : cleanNote || 'Refusé par l’administrateur.',
  });

  return {
    profile: rowToClientProfile(updated[0]),
    auditEntry,
  };
}

export async function adminDecidePartialProposal(
  clientCode: string,
  input: {
    loanId: string;
    propId: string;
    approve: boolean;
    note?: string;
    referenceDate?: string;
  },
  actorName?: string
): Promise<{ profile: ClientProfile; auditEntry: AuditLogEntry }> {
  await ensureSeeded();
  const profile = await getClientProfileByCode(clientCode);
  if (!profile) throw new Error('CLIENT_NOT_FOUND');

  const loan = profile.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error('LOAN_NOT_FOUND');

  const targetProp = loan.partialProposals.find((p) => p.id === input.propId);
  if (!targetProp || targetProp.status !== 'EN_ATTENTE') {
    throw new Error('PROPOSAL_NOT_PENDING');
  }

  const refDate = resolveDefaultReferenceDate(clientCode, input.referenceDate);
  const cleanNote = input.note?.trim() || '';

  const nextLoans = profile.loans.map((l) =>
    l.id !== loan.id
      ? l
      : {
          ...l,
          partialProposals: l.partialProposals.map((p) =>
            p.id === input.propId
              ? {
                  ...p,
                  status: input.approve ? ('ACCEPTEE' as const) : ('REFUSEE' as const),
                  adminNote:
                    cleanNote ||
                    (input.approve
                      ? 'Accord donné : vous pouvez effectuer et déclarer le paiement Mobile Money.'
                      : 'Proposition non retenue.'),
                }
              : p
          ),
        }
  );

  const nextNotifications = [
    {
      id: `NOTIF-${Date.now()}`,
      title: input.approve
        ? `Remboursement partiel autorisé (${loan.id})`
        : `Proposition partielle refusée (${loan.id})`,
      message: input.approve
        ? 'Votre proposition de remboursement partiel a été approuvée. Déclarez votre transfert Mobile Money dès qu’il est effectué.'
        : cleanNote || 'Votre proposition de remboursement partiel n’a pas été retenue.',
      category: 'PAIEMENT' as const,
      createdAt: `${refDate} 15:40`,
      read: false,
    },
    ...profile.notifications,
  ];

  const updated = await db
    .update(clientProfiles)
    .set({
      loansJson: nextLoans,
      notificationsJson: nextNotifications,
      updatedAt: new Date(),
    })
    .where(eq(clientProfiles.clientCode, clientCode))
    .returning();

  const auditEntry = await appendAuditLogEntry({
    actor: actorName || 'Administrateur Principal · SOPRA',
    category: 'REMBOURSEMENT',
    clientId: profile.id,
    clientName: `${profile.firstName} ${profile.lastName}`,
    targetId: input.propId,
    summary: input.approve
      ? `Accord remboursement partiel (${input.propId})`
      : `Refus proposition partielle (${input.propId})`,
    details: cleanNote || `Prêt ${loan.id} · Client ${profile.firstName} ${profile.lastName}.`,
  });

  return {
    profile: rowToClientProfile(updated[0]),
    auditEntry,
  };
}


