import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  findUserByUid,
  getOrCreateUser,
} from '../db/sopraStore.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SOPRA_SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

export interface SessionPayload {
  uid: string;
  role: 'CLIENT' | 'ADMIN';
  displayName: string;
  clientCode?: string | null;
  exp: number;
}

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  phone: string | null;
  role: 'CLIENT' | 'ADMIN';
  displayName: string;
  clientCode: string | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function issueSopraSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12h session
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `sopra.v1.${encoded}.${sig}`;
}

function verifySopraSessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('sopra.v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const encoded = parts[2];
  const sig = parts[3];
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    if (parsed.role !== 'CLIENT' && parsed.role !== 'ADMIN') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();

  // 1. Check signed SOPRA session token
  const sopraPayload = verifySopraSessionToken(token);
  if (sopraPayload) {
    if (sopraPayload.uid === 'sopra-env-admin' && sopraPayload.role === 'ADMIN') {
      req.authUser = {
        id: 0,
        uid: 'sopra-env-admin',
        email: '',
        phone: process.env.SOPRA_ADMIN_PHONE ?? null,
        role: 'ADMIN',
        displayName: sopraPayload.displayName,
        clientCode: null,
      };
      next();
      return;
    }

    try {
      const userRow = await findUserByUid(sopraPayload.uid);
      if (!userRow) {
        res.status(401).json({ error: 'Session expirée ou invalide.' });
        return;
      }
      req.authUser = {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        phone: userRow.phone,
        role: userRow.role === 'ADMIN' ? 'ADMIN' : 'CLIENT',
        displayName: userRow.displayName,
        clientCode: userRow.clientCode,
      };
      next();
      return;
    } catch (error) {
      console.error('Auth lookup error:', error);
      res.status(500).json({ error: 'Erreur serveur lors de la vérification de session.' });
      return;
    }
  }

  // 2. Otherwise verify Firebase Auth ID token
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email ?? '',
      typeof decodedToken.name === 'string' ? decodedToken.name : ''
    );
    req.authUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      phone: dbUser.phone,
      role: dbUser.role === 'ADMIN' ? 'ADMIN' : 'CLIENT',
      displayName: dbUser.displayName,
      clientCode: dbUser.clientCode,
    };
    next();
  } catch (error) {
    console.error('Error verifying Bearer token:', error);
    res.status(401).json({ error: 'Session expirée ou invalide.' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'ADMIN') {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    next();
  });
};
