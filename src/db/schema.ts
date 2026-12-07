import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  AuditActionCategory,
  ClientNotification,
  IdentityDocument,
  Loan,
  LoanRequest,
  SensitiveChangeRequest,
} from '../types/sopra.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().default(''),
  phone: text('phone').unique(),
  phoneNormalized: text('phone_normalized').unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('CLIENT'), // 'CLIENT' | 'ADMIN'
  displayName: text('display_name').notNull().default(''),
  clientCode: text('client_code').unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const clientProfiles = pgTable('client_profiles', {
  clientCode: text('client_code').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull().default(''),
  birthDate: text('birth_date').notNull().default(''),
  address: text('address').notNull().default(''),
  institution: text('institution').notNull().default(''),
  avatarUrl: text('avatar_url'),
  avatarColor: text('avatar_color').notNull().default('bg-[#173F1E]'),
  sponsorId: text('sponsor_id'),
  sponsorName: text('sponsor_name'),
  verificationStatus: text('verification_status').notNull().default('EN_ATTENTE'),
  verificationNote: text('verification_note'),
  accountStatus: text('account_status').notNull().default('ACTIF'),
  trustTier: text('trust_tier').notNull().default('Palier 1 · Standard'),
  borrowingCeiling: integer('borrowing_ceiling').notNull().default(40000),
  completedLoansCount: integer('completed_loans_count').notNull().default(0),
  joinedAt: text('joined_at').notNull(),
  termsAcceptedAt: text('terms_accepted_at').notNull().default(''),
  termsVersion: text('terms_version').notNull().default('CGU v1.0'),
  documentsJson: jsonb('documents_json').$type<IdentityDocument[]>().notNull().default([]),
  loanRequestsJson: jsonb('loan_requests_json').$type<LoanRequest[]>().notNull().default([]),
  loansJson: jsonb('loans_json').$type<Loan[]>().notNull().default([]),
  notificationsJson: jsonb('notifications_json').$type<ClientNotification[]>().notNull().default([]),
  sensitiveChangesJson: jsonb('sensitive_changes_json')
    .$type<SensitiveChangeRequest[]>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  logId: text('log_id').notNull().unique(),
  timestampLabel: text('timestamp_label').notNull(),
  actor: text('actor').notNull(),
  category: text('category').$type<AuditActionCategory>().notNull(),
  clientId: text('client_id').notNull(),
  clientName: text('client_name').notNull(),
  targetId: text('target_id').notNull(),
  summary: text('summary').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  fileId: text('file_id').primaryKey(),
  ownerClientCode: text('owner_client_code'),
  uploadToken: text('upload_token'),
  category: text('category').notNull().default('KYC_DOCUMENT'), // 'KYC_DOCUMENT' | 'PAYMENT_PROOF'
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const otpChallenges = pgTable('otp_challenges', {
  challengeId: text('challenge_id').primaryKey(),
  purpose: text('purpose').notNull(), // 'REGISTER' | 'PASSWORD_RESET'
  phone: text('phone').notNull(),
  phoneNormalized: text('phone_normalized').notNull(),
  codeHash: text('code_hash').notNull(),
  attemptsLeft: integer('attempts_left').notNull().default(3),
  expiresAt: timestamp('expires_at').notNull(),
  verifiedToken: text('verified_token'),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one }) => ({
  clientProfile: one(clientProfiles, {
    fields: [users.id],
    references: [clientProfiles.userId],
  }),
}));

export const clientProfilesRelations = relations(clientProfiles, ({ one }) => ({
  user: one(users, {
    fields: [clientProfiles.userId],
    references: [users.id],
  }),
}));
