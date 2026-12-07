import dotenv from 'dotenv';
dotenv.config();

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import type { AuditActionCategory, ClientProfile, PaymentOperator } from './src/types/sopra.ts';
import {
  adminConfirmClientRepayment,
  adminDecidePartialProposal,
  adminDecideRenewal,
  adminDisburseClientLoan,
  adminSaveClientProfile,
  bindUploadedFilesToClient,
  consumeVerifiedOtpChallenge,
  createFirstAdminAccount,
  createOtpChallenge,
  declareClientRepayment,
  ensureClientProfileForGoogleUser,
  findUserByPhoneNormalized,
  findUserByUid,
  getClientProfileByCode,
  getUploadedFileById,
  getUserByScenarioDemoId,
  hasConfiguredAdminInDb,
  hasEnvAdminConfigured,
  listAllClientProfiles,
  listAuditLogs,
  normalizePhoneInput,
  registerClientAccount,
  resetClientPasswordByPhone,
  saveClientSelfProfileUpdate,
  saveUploadedFile,
  submitClientLoanRequest,
  timingSafeStringMatch,
  verifyOtpChallenge,
  verifyPasswordScrypt,
} from './src/db/sopraStore.ts';
import {
  issueSopraSessionToken,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { dispatchWhatsAppOtp } from './src/lib/whatsappOtp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory rate limiting for authentication attempts
const authAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const existing = authAttemptsByIp.get(ip);
  if (!existing || existing.resetAt < now) {
    authAttemptsByIp.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (existing.count >= 12) {
    return false;
  }
  existing.count += 1;
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // Basic health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Unified stealth login endpoint (client OR admin via type="tel" phone/code + password)
  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Trop de tentatives de connexion. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!phoneRaw || !password) {
      res.status(400).json({ error: 'Veuillez saisir votre numéro de téléphone et votre mot de passe.' });
      return;
    }

    const phoneNorm = normalizePhoneInput(phoneRaw);

    try {
      // 1. Check optional environment-configured stealth admin override
      if (hasEnvAdminConfigured()) {
        const envPhoneNorm = normalizePhoneInput(process.env.SOPRA_ADMIN_PHONE ?? '');
        const envPass = process.env.SOPRA_ADMIN_PASSCODE ?? '';
        if (
          phoneNorm.length > 0 &&
          timingSafeStringMatch(phoneNorm, envPhoneNorm) &&
          timingSafeStringMatch(password, envPass)
        ) {
          const token = issueSopraSessionToken({
            uid: 'sopra-env-admin',
            role: 'ADMIN',
            displayName: 'Administrateur Principal · SOPRA',
            clientCode: null,
          });
          res.json({
            token,
            role: 'ADMIN',
            displayName: 'Administrateur Principal · SOPRA',
          });
          return;
        }
      }

      // 2. Check persisted user in PostgreSQL (client or claimed admin)
      const userRow = await findUserByPhoneNormalized(phoneNorm);
      if (!userRow || !verifyPasswordScrypt(password, userRow.passwordHash)) {
        res.status(401).json({ error: 'Numéro de téléphone ou mot de passe incorrect.' });
        return;
      }

      if (userRow.role === 'ADMIN') {
        const token = issueSopraSessionToken({
          uid: userRow.uid,
          role: 'ADMIN',
          displayName: userRow.displayName || 'Administrateur SOPRA',
          clientCode: null,
        });
        res.json({
          token,
          role: 'ADMIN',
          displayName: userRow.displayName || 'Administrateur SOPRA',
        });
        return;
      }

      if (!userRow.clientCode) {
        res.status(401).json({ error: 'Numéro de téléphone ou mot de passe incorrect.' });
        return;
      }

      const profile = await getClientProfileByCode(userRow.clientCode);
      if (!profile) {
        res.status(404).json({ error: 'Dossier client introuvable.' });
        return;
      }

      const token = issueSopraSessionToken({
        uid: userRow.uid,
        role: 'CLIENT',
        displayName: userRow.displayName,
        clientCode: profile.id,
      });

      res.json({
        token,
        role: 'CLIENT',
        displayName: userRow.displayName,
        profile,
      });
    } catch (error) {
      console.error('POST /api/auth/login failed:', error);
      res.status(500).json({ error: 'Erreur serveur lors de la connexion.' });
    }
  });

  // Prototype client demo scenario selector (strictly CLIENT role only — never grants ADMIN)
  app.post('/api/auth/demo', async (req, res) => {
    const scenarioId = typeof req.body?.scenarioId === 'string' ? req.body.scenarioId.trim() : '';
    if (!scenarioId) {
      res.status(400).json({ error: 'Scénario manquant.' });
      return;
    }

    try {
      const userRow = await getUserByScenarioDemoId(scenarioId);
      if (!userRow || userRow.role !== 'CLIENT' || !userRow.clientCode) {
        res.status(404).json({ error: 'Profil de démonstration introuvable.' });
        return;
      }

      const profile = await getClientProfileByCode(userRow.clientCode);
      if (!profile) {
        res.status(404).json({ error: 'Dossier client introuvable.' });
        return;
      }

      const token = issueSopraSessionToken({
        uid: userRow.uid,
        role: 'CLIENT',
        displayName: userRow.displayName,
        clientCode: profile.id,
      });

      res.json({
        token,
        role: 'CLIENT',
        displayName: userRow.displayName,
        profile,
      });
    } catch (error) {
      console.error('POST /api/auth/demo failed:', error);
      res.status(500).json({ error: 'Erreur lors du chargement du profil de démonstration.' });
    }
  });

  // Send WhatsApp OTP challenge (registration or password recovery)
  app.post('/api/auth/otp/send', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Trop de demandes de code OTP. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const purpose = req.body?.purpose === 'PASSWORD_RESET' ? 'PASSWORD_RESET' : 'REGISTER';

    if (!phone) {
      res.status(400).json({ error: 'Numéro de téléphone requis.' });
      return;
    }

    try {
      const challenge = await createOtpChallenge({ phone, purpose });
      const delivery = await dispatchWhatsAppOtp({
        phone,
        code: challenge.code,
        purpose,
      });

      res.json({
        challengeId: challenge.challengeId,
        expiresInSeconds: challenge.expiresInSeconds,
        deliveryMode: delivery.deliveryMode,
        ...(delivery.devCode ? { devCode: delivery.devCode } : {}),
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'INVALID_PHONE') {
          res.status(400).json({ error: 'Numéro de téléphone invalide.' });
          return;
        }
        if (error.message === 'PHONE_ALREADY_USED') {
          res.status(409).json({ error: 'Un compte existe déjà avec ce numéro de téléphone.' });
          return;
        }
        if (error.message === 'USER_NOT_FOUND') {
          res.status(404).json({ error: 'Aucun compte client trouvé pour ce numéro.' });
          return;
        }
        if (error.message === 'WHATSAPP_DELIVERY_FAILED') {
          res.status(502).json({
            error: 'Échec de l’envoi du message WhatsApp. Vérifiez votre numéro ou réessayez.',
          });
          return;
        }
      }
      console.error('POST /api/auth/otp/send failed:', error);
      res.status(500).json({ error: 'Impossible de générer le code OTP.' });
    }
  });

  // Verify 6-digit OTP code against PostgreSQL challenge
  app.post('/api/auth/otp/verify', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Trop de tentatives. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const challengeId =
      typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!challengeId || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Veuillez saisir un code OTP valide à 6 chiffres.' });
      return;
    }

    try {
      const verified = await verifyOtpChallenge({ challengeId, code });
      res.json({
        verifiedToken: verified.verifiedToken,
        purpose: verified.purpose,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'OTP_NOT_FOUND' || error.message === 'OTP_CONSUMED') {
          res.status(400).json({ error: 'Demande OTP invalide ou déjà utilisée.' });
          return;
        }
        if (error.message === 'OTP_EXPIRED') {
          res.status(400).json({ error: 'Ce code OTP a expiré. Demandez un nouveau code.' });
          return;
        }
        if (error.message === 'OTP_LOCKED') {
          res.status(400).json({
            error: 'Code bloqué après 3 tentatives erronées. Veuillez renvoyer un nouveau code.',
          });
          return;
        }
        if (error.message.startsWith('OTP_INVALID:')) {
          const left = Number(error.message.split(':')[1] || 0);
          res.status(400).json({
            error:
              left > 0
                ? `Code OTP incorrect. Il vous reste ${left} tentative(s).`
                : 'Code bloqué après 3 tentatives erronées. Veuillez renvoyer un nouveau code.',
            attemptsLeft: left,
          });
          return;
        }
      }
      console.error('POST /api/auth/otp/verify failed:', error);
      res.status(500).json({ error: 'Erreur lors de la vérification du code OTP.' });
    }
  });

  // Confirm password reset after OTP verification
  app.post('/api/auth/recovery/confirm', async (req, res) => {
    const challengeId =
      typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
    const verifiedToken =
      typeof req.body?.verifiedToken === 'string' ? req.body.verifiedToken.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!challengeId || !verifiedToken || newPassword.length < 6) {
      res.status(400).json({
        error: 'Validation OTP requise et nouveau mot de passe de 6 caractères minimum.',
      });
      return;
    }

    try {
      const consumed = await consumeVerifiedOtpChallenge({
        challengeId,
        verifiedToken,
        purpose: 'PASSWORD_RESET',
      });

      const userRow = await resetClientPasswordByPhone({
        phoneNormalized: consumed.phoneNormalized,
        newPassword,
      });

      res.json({
        ok: true,
        phone: userRow.phone,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (
          error.message === 'OTP_REQUIRED' ||
          error.message === 'OTP_EXPIRED' ||
          error.message === 'OTP_PHONE_MISMATCH'
        ) {
          res.status(400).json({ error: 'Validation OTP expirée ou invalide.' });
          return;
        }
        if (error.message === 'USER_NOT_FOUND') {
          res.status(404).json({ error: 'Compte client introuvable.' });
          return;
        }
      }
      console.error('POST /api/auth/recovery/confirm failed:', error);
      res.status(500).json({ error: 'Impossible de réinitialiser le mot de passe.' });
    }
  });

  // Client registration (always forces role = 'CLIENT' + requires server-verified OTP challenge)
  app.post('/api/auth/register', async (req, res) => {
    const body = req.body ?? {};
    const profileInput = body.profile as ClientProfile | undefined;
    const password = typeof body.password === 'string' ? body.password : '';
    const otpChallengeId =
      typeof body.otpChallengeId === 'string' ? body.otpChallengeId.trim() : '';
    const otpVerifiedToken =
      typeof body.otpVerifiedToken === 'string' ? body.otpVerifiedToken.trim() : '';

    if (
      !profileInput ||
      !profileInput.firstName?.trim() ||
      !profileInput.lastName?.trim() ||
      !profileInput.phone?.trim() ||
      password.length < 6
    ) {
      res.status(400).json({
        error: 'Informations d’inscription incomplètes ou mot de passe trop court (6 caractères min.).',
      });
      return;
    }

    if (!otpChallengeId || !otpVerifiedToken) {
      res.status(400).json({
        error: 'La validation du numéro par code OTP WhatsApp est obligatoire.',
      });
      return;
    }

    try {
      const phoneNorm = normalizePhoneInput(profileInput.phone);
      await consumeVerifiedOtpChallenge({
        challengeId: otpChallengeId,
        verifiedToken: otpVerifiedToken,
        purpose: 'REGISTER',
        phoneNormalized: phoneNorm,
      });

      const created = await registerClientAccount({
        profile: profileInput,
        password,
      });

      const pendingUploads = Array.isArray(body.pendingUploads)
        ? (body.pendingUploads as { fileId: string; uploadToken: string }[])
        : [];
      if (pendingUploads.length > 0) {
        await bindUploadedFilesToClient(created.profile.id, pendingUploads);
      }

      const token = issueSopraSessionToken({
        uid: created.user.uid,
        role: 'CLIENT',
        displayName: created.user.displayName,
        clientCode: created.profile.id,
      });

      res.status(201).json({
        token,
        role: 'CLIENT',
        displayName: created.user.displayName,
        profile: created.profile,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (
          error.message === 'OTP_REQUIRED' ||
          error.message === 'OTP_EXPIRED' ||
          error.message === 'OTP_PHONE_MISMATCH'
        ) {
          res.status(400).json({ error: 'Vérification OTP WhatsApp invalide ou expirée.' });
          return;
        }
        if (error.message === 'INVALID_PHONE') {
          res.status(400).json({ error: 'Numéro de téléphone invalide.' });
          return;
        }
        if (error.message === 'PHONE_ALREADY_USED') {
          res.status(409).json({ error: 'Un compte existe déjà avec ce numéro de téléphone.' });
          return;
        }
      }
      console.error('POST /api/auth/register failed:', error);
      res.status(500).json({ error: 'Erreur lors de la création du compte.' });
    }
  });

  // Firebase Google Sign-In synchronization
  app.post('/api/auth/google', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    try {
      if (authUser.role === 'ADMIN') {
        res.json({
          role: 'ADMIN',
          displayName: authUser.displayName,
        });
        return;
      }

      const dbUser = await findUserByUid(authUser.uid);
      if (!dbUser) {
        res.status(404).json({ error: 'Compte introuvable.' });
        return;
      }

      const profile = await ensureClientProfileForGoogleUser(dbUser);
      res.json({
        role: 'CLIENT',
        displayName: dbUser.displayName,
        profile,
      });
    } catch (error) {
      console.error('POST /api/auth/google failed:', error);
      res.status(500).json({ error: 'Erreur lors de la synchronisation Google.' });
    }
  });

  // Private admin bootstrap check (used only when opening private admin route)
  app.get('/api/auth/admin-status', async (_req, res) => {
    try {
      const configured = hasEnvAdminConfigured() || (await hasConfiguredAdminInDb());
      res.json({ adminConfigured: configured });
    } catch (error) {
      console.error('GET /api/auth/admin-status failed:', error);
      res.status(500).json({ error: 'Erreur serveur.' });
    }
  });

  // One-time atomic first-run admin setup (disabled permanently once an admin exists)
  app.post('/api/auth/admin-setup', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez quelques minutes.' });
      return;
    }

    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.displayName === 'string'
        ? req.body.displayName.trim()
        : 'Administrateur Principal · SOPRA';

    if (normalizePhoneInput(phone).length < 4 || password.length < 8) {
      res.status(400).json({
        error: 'Saisissez un numéro/code téléphonique valide et un mot de passe d’au moins 8 caractères.',
      });
      return;
    }

    try {
      const adminRow = await createFirstAdminAccount({ phone, password, displayName });
      const token = issueSopraSessionToken({
        uid: adminRow.uid,
        role: 'ADMIN',
        displayName: adminRow.displayName,
        clientCode: null,
      });

      res.status(201).json({
        token,
        role: 'ADMIN',
        displayName: adminRow.displayName,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'ADMIN_ALREADY_CONFIGURED') {
          res.status(403).json({ error: 'Le compte administrateur est déjà configuré.' });
          return;
        }
        if (error.message === 'PHONE_ALREADY_USED') {
          res.status(409).json({ error: 'Ce numéro est déjà utilisé par un autre compte.' });
          return;
        }
      }
      console.error('POST /api/auth/admin-setup failed:', error);
      res.status(500).json({ error: 'Erreur lors de la configuration administrateur.' });
    }
  });

  // Current authenticated session info
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    try {
      if (authUser.role === 'ADMIN') {
        res.json({ role: 'ADMIN', displayName: authUser.displayName });
        return;
      }

      if (!authUser.clientCode) {
        res.status(404).json({ error: 'Aucun dossier client associé.' });
        return;
      }

      const profile = await getClientProfileByCode(authUser.clientCode);
      if (!profile) {
        res.status(404).json({ error: 'Dossier client introuvable.' });
        return;
      }

      res.json({
        role: 'CLIENT',
        displayName: authUser.displayName,
        profile,
      });
    } catch (error) {
      console.error('GET /api/auth/me failed:', error);
      res.status(500).json({ error: 'Erreur serveur.' });
    }
  });

  // Client self-service endpoints
  app.get('/api/client/profile', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    if (!authUser.clientCode) {
      res.status(404).json({ error: 'Dossier client introuvable.' });
      return;
    }

    try {
      const profile = await getClientProfileByCode(authUser.clientCode);
      if (!profile) {
        res.status(404).json({ error: 'Dossier client introuvable.' });
        return;
      }
      res.json({ profile });
    } catch (error) {
      console.error('GET /api/client/profile failed:', error);
      res.status(500).json({ error: 'Erreur lors du chargement du dossier client.' });
    }
  });

  app.put('/api/client/profile', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    const incoming = req.body?.profile as ClientProfile | undefined;

    if (!incoming) {
      res.status(400).json({ error: 'Données de profil manquantes.' });
      return;
    }

    const targetCode =
      authUser.role === 'ADMIN' && incoming.id ? incoming.id : authUser.clientCode;

    if (!targetCode || targetCode !== incoming.id) {
      res.status(403).json({ error: 'Action non autorisée sur ce dossier.' });
      return;
    }

    try {
      const allowDemoMutations =
        authUser.role === 'ADMIN' || authUser.uid.startsWith('sopra-demo-');
      const updated = await saveClientSelfProfileUpdate(targetCode, incoming, {
        allowDemoMutations,
      });
      if (!updated) {
        res.status(404).json({ error: 'Dossier client introuvable.' });
        return;
      }
      res.json({ profile: updated });
    } catch (error) {
      console.error('PUT /api/client/profile failed:', error);
      res.status(500).json({ error: 'Erreur lors de la sauvegarde du profil.' });
    }
  });

  // Server-authoritative client loan request submission
  app.post('/api/client/loan-requests', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    const targetCode =
      authUser.role === 'ADMIN' && typeof req.body?.clientCode === 'string'
        ? req.body.clientCode
        : authUser.clientCode;

    if (!targetCode) {
      res.status(403).json({ error: 'Dossier client non associé.' });
      return;
    }

    try {
      const profile = await submitClientLoanRequest(targetCode, {
        requestedAmount: Number(req.body?.requestedAmount),
        requestedDurationDays: Number(req.body?.requestedDurationDays),
        purpose: String(req.body?.purpose ?? ''),
        detailedNeed: String(req.body?.detailedNeed ?? ''),
        repaymentSource: String(req.body?.repaymentSource ?? ''),
        repaymentPlan: String(req.body?.repaymentPlan ?? ''),
        desiredDisbursementDate:
          typeof req.body?.desiredDisbursementDate === 'string'
            ? req.body.desiredDisbursementDate
            : undefined,
        referenceDate:
          typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
      });
      res.status(201).json({ profile });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'ACCOUNT_NOT_ACTIVE') {
          res.status(403).json({ error: 'Votre compte est actuellement suspendu ou bloqué.' });
          return;
        }
        if (error.message === 'KYC_NOT_VERIFIED') {
          res.status(403).json({
            error: 'Votre identité (KYC) doit être validée avant toute demande de prêt.',
          });
          return;
        }
        if (error.message === 'ACTIVE_LOAN_EXISTS' || error.message === 'OPEN_REQUEST_EXISTS') {
          res.status(409).json({
            error: 'Vous avez déjà un prêt actif ou une demande en cours de traitement.',
          });
          return;
        }
        if (error.message === 'INVALID_AMOUNT' || error.message === 'INVALID_DURATION') {
          res.status(400).json({ error: 'Montant (au-delà de votre plafond) ou durée invalide.' });
          return;
        }
      }
      console.error('POST /api/client/loan-requests failed:', error);
      res.status(500).json({ error: 'Erreur lors de la soumission de la demande.' });
    }
  });

  // Server-authoritative client repayment declaration
  app.post('/api/client/loans/:loanId/repayments', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    const targetCode =
      authUser.role === 'ADMIN' && typeof req.body?.clientCode === 'string'
        ? req.body.clientCode
        : authUser.clientCode;

    if (!targetCode) {
      res.status(403).json({ error: 'Dossier client non associé.' });
      return;
    }

    const operator: PaymentOperator =
      req.body?.operator === 'MTN_MOMO' ? 'MTN_MOMO' : 'ORANGE_MONEY';

    try {
      const profile = await declareClientRepayment(targetCode, req.params.loanId, {
        amount: Number(req.body?.amount),
        operator,
        senderPhone: String(req.body?.senderPhone ?? ''),
        transactionRef: String(req.body?.transactionRef ?? ''),
        transferDateTime: String(req.body?.transferDateTime ?? ''),
        proofFileName:
          typeof req.body?.proofFileName === 'string' ? req.body.proofFileName : undefined,
        proofFileId: typeof req.body?.proofFileId === 'string' ? req.body.proofFileId : undefined,
        comment: typeof req.body?.comment === 'string' ? req.body.comment : undefined,
        referenceDate:
          typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
      });
      res.status(201).json({ profile });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'DUPLICATE_TX_REF') {
          res.status(409).json({
            error:
              'Cette référence de transaction a déjà été déclarée. Une même transaction ne peut pas être validée plusieurs fois.',
          });
          return;
        }
        if (error.message === 'INVALID_AMOUNT' || error.message === 'MISSING_PAYMENT_FIELDS') {
          res.status(400).json({ error: 'Montant ou références Mobile Money incomplets.' });
          return;
        }
        if (error.message === 'LOAN_NOT_FOUND_OR_CLOSED') {
          res.status(404).json({ error: 'Prêt introuvable ou déjà soldé.' });
          return;
        }
      }
      console.error('POST /api/client/loans/:loanId/repayments failed:', error);
      res.status(500).json({ error: 'Erreur lors de la déclaration du remboursement.' });
    }
  });

  // Admin endpoints (strictly require role === 'ADMIN')
  app.get('/api/admin/bootstrap', requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const [profiles, logs] = await Promise.all([listAllClientProfiles(), listAuditLogs()]);
      res.json({ profiles, auditLogs: logs });
    } catch (error) {
      console.error('GET /api/admin/bootstrap failed:', error);
      res.status(500).json({ error: 'Erreur lors du chargement de la console administrateur.' });
    }
  });

  app.post('/api/admin/clients/:clientId/disburse', requireAdmin, async (req: AuthRequest, res) => {
    const clientId = req.params.clientId;
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
    const operator: PaymentOperator =
      req.body?.operator === 'MTN_MOMO' ? 'MTN_MOMO' : 'ORANGE_MONEY';

    if (!clientId || !requestId) {
      res.status(400).json({ error: 'Identifiant client ou demande manquant.' });
      return;
    }

    try {
      const result = await adminDisburseClientLoan(
        clientId,
        {
          requestId,
          operator,
          transactionRef:
            typeof req.body?.transactionRef === 'string' ? req.body.transactionRef : undefined,
          referenceDate:
            typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
        },
        req.authUser?.displayName
      );
      res.json(result);
    } catch (error) {
      if (error instanceof Error) {
        if (
          error.message === 'KYC_NOT_VERIFIED' ||
          error.message === 'ACTIVE_LOAN_EXISTS' ||
          error.message === 'REQUEST_NOT_READY_FOR_DISBURSEMENT'
        ) {
          res.status(409).json({
            error: 'Décaissement bloqué : vérifiez le KYC, l’absence de prêt actif et le statut de l’offre.',
          });
          return;
        }
      }
      console.error('POST /api/admin/clients/:clientId/disburse failed:', error);
      res.status(500).json({ error: 'Erreur lors du décaissement administrateur.' });
    }
  });

  app.post(
    '/api/admin/clients/:clientId/repayments/:declarationId/confirm',
    requireAdmin,
    async (req: AuthRequest, res) => {
      const { clientId, declarationId } = req.params;
      const loanId = typeof req.body?.loanId === 'string' ? req.body.loanId : '';

      if (!clientId || !declarationId || !loanId) {
        res.status(400).json({ error: 'Paramètres de confirmation manquants.' });
        return;
      }

      try {
        const result = await adminConfirmClientRepayment(
          clientId,
          {
            loanId,
            declarationId,
            referenceDate:
              typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
          },
          req.authUser?.displayName
        );
        res.json(result);
      } catch (error) {
        if (error instanceof Error && error.message === 'DECLARATION_NOT_PENDING') {
          res.status(409).json({ error: 'Cette déclaration a déjà été traitée.' });
          return;
        }
        console.error('POST /api/admin/clients/:clientId/repayments/:id/confirm failed:', error);
        res.status(500).json({ error: 'Erreur lors de la confirmation du paiement.' });
      }
    }
  );

  app.post(
    '/api/admin/clients/:clientId/renewals/:reqId/decide',
    requireAdmin,
    async (req: AuthRequest, res) => {
      const { clientId, reqId } = req.params;
      const loanId = typeof req.body?.loanId === 'string' ? req.body.loanId : '';
      const approve = Boolean(req.body?.approve);

      if (!clientId || !reqId || !loanId || typeof req.body?.approve !== 'boolean') {
        res.status(400).json({ error: 'Paramètres de décision de renouvellement invalides.' });
        return;
      }

      try {
        const result = await adminDecideRenewal(
          clientId,
          {
            loanId,
            reqId,
            approve,
            note: typeof req.body?.note === 'string' ? req.body.note : undefined,
            overdueConfirmed: Boolean(req.body?.overdueConfirmed),
            referenceDate:
              typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
          },
          req.authUser?.displayName
        );
        res.json(result);
      } catch (error) {
        if (error instanceof Error) {
          if (error.message === 'REQUEST_NOT_PENDING') {
            res.status(409).json({ error: 'Cette demande de renouvellement a déjà été traitée.' });
            return;
          }
          if (error.message === 'MAX_RENEWALS_REACHED') {
            res.status(409).json({
              error: 'Impossible : ce prêt a déjà atteint la limite d’un seul renouvellement autorisé.',
            });
            return;
          }
          if (error.message === 'OVERDUE_REGULARIZATION_REQUIRED') {
            res.status(409).json({
              error:
                'Règle SOPRA : un prêt en retard exige d’abord la confirmation administrative de régularisation des intérêts échus et pénalités.',
            });
            return;
          }
          if (error.message === 'CLIENT_NOT_FOUND' || error.message === 'LOAN_NOT_FOUND') {
            res.status(404).json({ error: 'Client ou prêt introuvable.' });
            return;
          }
        }
        console.error('POST /api/admin/clients/:clientId/renewals/:reqId/decide failed:', error);
        res.status(500).json({ error: 'Erreur lors du traitement du renouvellement.' });
      }
    }
  );

  app.post(
    '/api/admin/clients/:clientId/partials/:propId/decide',
    requireAdmin,
    async (req: AuthRequest, res) => {
      const { clientId, propId } = req.params;
      const loanId = typeof req.body?.loanId === 'string' ? req.body.loanId : '';
      const approve = Boolean(req.body?.approve);

      if (!clientId || !propId || !loanId || typeof req.body?.approve !== 'boolean') {
        res.status(400).json({ error: 'Paramètres de décision partielle invalides.' });
        return;
      }

      try {
        const result = await adminDecidePartialProposal(
          clientId,
          {
            loanId,
            propId,
            approve,
            note: typeof req.body?.note === 'string' ? req.body.note : undefined,
            referenceDate:
              typeof req.body?.referenceDate === 'string' ? req.body.referenceDate : undefined,
          },
          req.authUser?.displayName
        );
        res.json(result);
      } catch (error) {
        if (error instanceof Error) {
          if (error.message === 'PROPOSAL_NOT_PENDING') {
            res.status(409).json({ error: 'Cette proposition partielle a déjà été traitée.' });
            return;
          }
          if (error.message === 'CLIENT_NOT_FOUND' || error.message === 'LOAN_NOT_FOUND') {
            res.status(404).json({ error: 'Client ou prêt introuvable.' });
            return;
          }
        }
        console.error('POST /api/admin/clients/:clientId/partials/:propId/decide failed:', error);
        res.status(500).json({ error: 'Erreur lors du traitement de la proposition partielle.' });
      }
    }
  );

  app.put('/api/admin/clients/:clientId', requireAdmin, async (req: AuthRequest, res) => {
    const clientId = req.params.clientId;
    const nextProfile = req.body?.profile as ClientProfile | undefined;
    const audit = req.body?.audit as
      | {
          category: AuditActionCategory;
          targetId: string;
          summary: string;
          details: string;
        }
      | undefined;

    if (!clientId || !nextProfile || nextProfile.id !== clientId) {
      res.status(400).json({ error: 'Requête de mise à jour invalide.' });
      return;
    }

    try {
      const result = await adminSaveClientProfile(
        clientId,
        nextProfile,
        audit,
        req.authUser?.displayName
      );
      if (!result) {
        res.status(404).json({ error: 'Client introuvable.' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('PUT /api/admin/clients/:clientId failed:', error);
      res.status(500).json({ error: 'Erreur lors de la mise à jour administrateur.' });
    }
  });

  app.get('/api/admin/clients/:clientId', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const profile = await getClientProfileByCode(req.params.clientId);
      if (!profile) {
        res.status(404).json({ error: 'Client introuvable.' });
        return;
      }
      res.json({ profile });
    } catch (error) {
      console.error('GET /api/admin/clients/:clientId failed:', error);
      res.status(500).json({ error: 'Erreur lors de la lecture du dossier.' });
    }
  });

  // Pre-registration KYC document upload (rate-limited, returns single-use uploadToken to bind upon OTP validation)
  app.post('/api/files/upload-registration', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Trop de téléversements en peu de temps. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const originalName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

    if (!originalName || !dataBase64) {
      res.status(400).json({ error: 'Fichier manquant.' });
      return;
    }

    try {
      const saved = await saveUploadedFile({
        ownerClientCode: null,
        category: 'KYC_DOCUMENT',
        originalName,
        dataBase64,
      });
      res.status(201).json(saved);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'FILE_TOO_LARGE' || error.message === 'EMPTY_FILE') {
          res.status(400).json({ error: 'Le fichier doit être compris entre 1 octet et 5 Mo.' });
          return;
        }
        if (error.message === 'UNSUPPORTED_FILE_TYPE') {
          res.status(400).json({
            error: 'Format non autorisé. Seuls les fichiers JPG, PNG ou PDF valides sont acceptés.',
          });
          return;
        }
      }
      console.error('POST /api/files/upload-registration failed:', error);
      res.status(500).json({ error: 'Erreur lors du téléversement du fichier.' });
    }
  });

  // Authenticated client upload (KYC supplement or Orange Money / MTN MoMo proof)
  app.post('/api/files/upload', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    const originalName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    const category =
      req.body?.category === 'PAYMENT_PROOF' ? 'PAYMENT_PROOF' : 'KYC_DOCUMENT';

    const targetOwner =
      authUser.role === 'ADMIN' && typeof req.body?.clientCode === 'string'
        ? req.body.clientCode
        : authUser.clientCode;

    if (!targetOwner) {
      res.status(403).json({ error: 'Aucun dossier client associé à cette session.' });
      return;
    }

    if (!originalName || !dataBase64) {
      res.status(400).json({ error: 'Fichier manquant.' });
      return;
    }

    try {
      const saved = await saveUploadedFile({
        ownerClientCode: targetOwner,
        category,
        originalName,
        dataBase64,
      });
      res.status(201).json({
        fileId: saved.fileId,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'FILE_TOO_LARGE' || error.message === 'EMPTY_FILE') {
          res.status(400).json({ error: 'Le fichier doit être compris entre 1 octet et 5 Mo.' });
          return;
        }
        if (error.message === 'UNSUPPORTED_FILE_TYPE') {
          res.status(400).json({
            error: 'Format non autorisé. Seuls les fichiers JPG, PNG ou PDF valides sont acceptés.',
          });
          return;
        }
      }
      console.error('POST /api/files/upload failed:', error);
      res.status(500).json({ error: 'Erreur lors du téléversement du fichier.' });
    }
  });

  // Authenticated file stream (strictly owning client OR ADMIN)
  app.get('/api/files/:fileId', requireAuth, async (req: AuthRequest, res) => {
    const authUser = req.authUser!;
    const fileId = req.params.fileId;

    try {
      const record = await getUploadedFileById(fileId);
      if (!record) {
        res.status(404).json({ error: 'Fichier introuvable.' });
        return;
      }

      const isAuthorized =
        authUser.role === 'ADMIN' ||
        (Boolean(record.ownerClientCode) && record.ownerClientCode === authUser.clientCode);

      if (!isAuthorized) {
        res.status(403).json({ error: 'Accès non autorisé à ce justificatif.' });
        return;
      }

      const buffer = Buffer.from(record.dataBase64, 'base64');
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${record.originalName.replace(/"/g, '')}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buffer);
    } catch (error) {
      console.error('GET /api/files/:fileId failed:', error);
      res.status(500).json({ error: 'Erreur lors de la lecture du justificatif.' });
    }
  });

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          'await wsTransport.connect(handlers);',
          'return;'
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.send(safeCode);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SOPRA server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
