import type {
  AuditActionCategory,
  AuditLogEntry,
  ClientProfile,
} from '../types/sopra';

export interface LoginResponse {
  token: string;
  role: 'CLIENT' | 'ADMIN';
  displayName: string;
  profile?: ClientProfile;
}

export interface GoogleSyncResponse {
  role: 'CLIENT' | 'ADMIN';
  displayName: string;
  profile?: ClientProfile;
}

export interface AdminBootstrapResponse {
  profiles: ClientProfile[];
  auditLogs: AuditLogEntry[];
}

export interface UploadedFileMeta {
  fileId: string;
  uploadToken?: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'Une erreur est survenue lors de la communication avec le serveur.';
    throw new Error(message);
  }
  return data as T;
}

export function apiLogin(phone: string, password: string) {
  return apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password }),
  });
}

export function apiDemoLogin(scenarioId: string) {
  return apiRequest<LoginResponse>('/api/auth/demo', {
    method: 'POST',
    body: JSON.stringify({ scenarioId }),
  });
}

export interface OtpSendResponse {
  challengeId: string;
  expiresInSeconds: number;
  deliveryMode: 'WHATSAPP_CLOUD' | 'SIMULATION';
  devCode?: string;
}

export function apiSendOtp(phone: string, purpose: 'REGISTER' | 'PASSWORD_RESET') {
  return apiRequest<OtpSendResponse>('/api/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ phone, purpose }),
  });
}

export function apiVerifyOtp(challengeId: string, code: string) {
  return apiRequest<{ verifiedToken: string; purpose: 'REGISTER' | 'PASSWORD_RESET' }>(
    '/api/auth/otp/verify',
    {
      method: 'POST',
      body: JSON.stringify({ challengeId, code }),
    }
  );
}

export function apiConfirmPasswordRecovery(params: {
  challengeId: string;
  verifiedToken: string;
  newPassword: string;
}) {
  return apiRequest<{ ok: boolean; phone: string }>('/api/auth/recovery/confirm', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function apiRegisterClient(
  profile: ClientProfile,
  password: string,
  pendingUploads: { fileId: string; uploadToken: string }[] = [],
  otp?: { challengeId: string; verifiedToken: string }
) {
  return apiRequest<LoginResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      profile,
      password,
      pendingUploads,
      otpChallengeId: otp?.challengeId,
      otpVerifiedToken: otp?.verifiedToken,
    }),
  });
}

export function apiGoogleSync(firebaseIdToken: string) {
  return apiRequest<GoogleSyncResponse>(
    '/api/auth/google',
    {
      method: 'POST',
    },
    firebaseIdToken
  );
}

export function apiGetAdminStatus() {
  return apiRequest<{ adminConfigured: boolean }>('/api/auth/admin-status');
}

export function apiSetupFirstAdmin(params: {
  phone: string;
  password: string;
  displayName: string;
}) {
  return apiRequest<LoginResponse>('/api/auth/admin-setup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function apiFetchClientSelfProfile(token: string) {
  return apiRequest<{ profile: ClientProfile }>('/api/client/profile', {}, token);
}

export function apiSaveClientSelfProfile(token: string, profile: ClientProfile) {
  return apiRequest<{ profile: ClientProfile }>(
    '/api/client/profile',
    {
      method: 'PUT',
      body: JSON.stringify({ profile }),
    },
    token
  );
}

export function apiSubmitLoanRequest(
  token: string,
  payload: {
    requestedAmount: number;
    requestedDurationDays: number;
    purpose: string;
    detailedNeed: string;
    repaymentSource: string;
    repaymentPlan: string;
    desiredDisbursementDate?: string;
    referenceDate?: string;
    clientCode?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile }>(
    '/api/client/loan-requests',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function apiDeclareRepayment(
  token: string,
  loanId: string,
  payload: {
    amount: number;
    operator: 'ORANGE_MONEY' | 'MTN_MOMO';
    senderPhone: string;
    transactionRef: string;
    transferDateTime: string;
    proofFileName?: string;
    proofFileId?: string;
    comment?: string;
    referenceDate?: string;
    clientCode?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile }>(
    `/api/client/loans/${encodeURIComponent(loanId)}/repayments`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function apiFetchAdminBootstrap(token: string) {
  return apiRequest<AdminBootstrapResponse>('/api/admin/bootstrap', {}, token);
}

export function apiAdminSaveClient(
  token: string,
  clientId: string,
  profile: ClientProfile,
  audit?: {
    category: AuditActionCategory;
    targetId: string;
    summary: string;
    details: string;
  }
) {
  return apiRequest<{ profile: ClientProfile; auditEntry?: AuditLogEntry }>(
    `/api/admin/clients/${encodeURIComponent(clientId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ profile, audit }),
    },
    token
  );
}

export function apiAdminDisburseLoan(
  token: string,
  clientId: string,
  payload: {
    requestId: string;
    operator: 'ORANGE_MONEY' | 'MTN_MOMO';
    transactionRef?: string;
    referenceDate?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile; auditEntry: AuditLogEntry }>(
    `/api/admin/clients/${encodeURIComponent(clientId)}/disburse`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function apiAdminConfirmRepayment(
  token: string,
  clientId: string,
  declarationId: string,
  payload: {
    loanId: string;
    referenceDate?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile; auditEntry: AuditLogEntry }>(
    `/api/admin/clients/${encodeURIComponent(clientId)}/repayments/${encodeURIComponent(declarationId)}/confirm`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function apiAdminDecideRenewal(
  token: string,
  clientId: string,
  reqId: string,
  payload: {
    loanId: string;
    approve: boolean;
    note?: string;
    overdueConfirmed?: boolean;
    referenceDate?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile; auditEntry: AuditLogEntry }>(
    `/api/admin/clients/${encodeURIComponent(clientId)}/renewals/${encodeURIComponent(reqId)}/decide`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function apiAdminDecidePartialProposal(
  token: string,
  clientId: string,
  propId: string,
  payload: {
    loanId: string;
    approve: boolean;
    note?: string;
    referenceDate?: string;
  }
) {
  return apiRequest<{ profile: ClientProfile; auditEntry: AuditLogEntry }>(
    `/api/admin/clients/${encodeURIComponent(clientId)}/partials/${encodeURIComponent(propId)}/decide`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function readFileAsBase64(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
  if (!allowed.includes(file.type)) {
    return Promise.reject(
      new Error('Format non autorisé. Utilisez uniquement JPG, PNG ou PDF.')
    );
  }
  if (file.size > 5 * 1024 * 1024) {
    return Promise.reject(new Error('Le fichier dépasse la limite autorisée de 5 Mo.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Impossible de lire le fichier.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier.'));
    reader.readAsDataURL(file);
  });
}

export async function apiUploadRegistrationFile(file: File): Promise<UploadedFileMeta> {
  const dataBase64 = await readFileAsBase64(file);
  return apiRequest<UploadedFileMeta>('/api/files/upload-registration', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      dataBase64,
    }),
  });
}

export async function apiUploadClientFile(
  token: string,
  file: File,
  category: 'KYC_DOCUMENT' | 'PAYMENT_PROOF'
): Promise<UploadedFileMeta> {
  const dataBase64 = await readFileAsBase64(file);
  return apiRequest<UploadedFileMeta>(
    '/api/files/upload',
    {
      method: 'POST',
      body: JSON.stringify({
        fileName: file.name,
        dataBase64,
        category,
      }),
    },
    token
  );
}

export async function apiFetchFileBlob(
  token: string,
  fileId: string
): Promise<{ blob: Blob; mimeType: string }> {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Impossible de charger la pièce justificative.'
    );
  }

  const blob = await res.blob();
  return {
    blob,
    mimeType: res.headers.get('Content-Type') || blob.type || 'application/octet-stream',
  };
}
