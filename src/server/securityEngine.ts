import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SystemAuditLogRecord, SystemErrorTelemetryRecord } from '../types.ts';
import { getSupabaseServerConfig, supabaseRestFetch } from './persistenceStore.ts';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface ActiveSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  role: 'admin' | 'member';
  homeState?: string;
  ipAddress: string;
  userAgent: string;
  issuedAt: string;
  lastRotatedAt: string;
  expiresAt: string;
  revoked: boolean;
}

interface SecurityStoreState {
  mfaSecrets: Record<string, { secret: string; enabled: boolean; verifiedAt?: string }>;
  sessions: ActiveSessionRecord[];
  auditLogs: SystemAuditLogRecord[];
  errorTelemetry: SystemErrorTelemetryRecord[];
}

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateTotpCode(secret: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(secret);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: string,
  token: string,
  timestampMs = Date.now(),
  windowSteps = 1
): boolean {
  const cleanToken = String(token || '').replace(/\D/g, '');
  if (cleanToken.length !== 6) return false;
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateTotpCode(secret, timestampMs + delta * 30_000);
    if (
      expected.length === cleanToken.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanToken))
    ) {
      return true;
    }
  }
  return false;
}

export class SecurityAndAuditEngine {
  private readonly storePath: string;
  private readonly signingKey: string;
  private state: SecurityStoreState;

  constructor(storePath?: string, signingKey?: string) {
    this.storePath = storePath || path.resolve(process.cwd(), '.prob8-db', 'prob8-security.json');
    this.signingKey =
      signingKey ||
      process.env.PROB8_SESSION_SECRET?.trim() ||
      crypto.createHash('sha256').update(`${process.cwd()}|prob8-soc2-signing-key`).digest('hex');
    this.state = this.load();
  }

  private load(): SecurityStoreState {
    const base: SecurityStoreState = {
      mfaSecrets: {},
      sessions: [],
      auditLogs: [],
      errorTelemetry: [],
    };
    try {
      if (!process.env.VERCEL && fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<SecurityStoreState>;
        return {
          mfaSecrets: parsed.mfaSecrets || {},
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          errorTelemetry: Array.isArray(parsed.errorTelemetry) ? parsed.errorTelemetry : [],
        };
      }
    } catch {
      // Fallback cleanly to initialized store
    }
    return base;
  }

  private flush(): void {
    if (process.env.VERCEL) return;
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.storePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.storePath);
    } catch {
      // Non-fatal in read-only containers
    }
  }

  // --- Short-lived rotating HMAC session tokens (SOC 2 Access Control) ---
  issueSessionToken(params: {
    userId: string;
    email: string;
    role: 'admin' | 'member';
    homeState?: string;
    ipAddress: string;
    userAgent: string;
    ttlMinutes?: number;
  }): { token: string; session: ActiveSessionRecord } {
    const now = Date.now();
    const ttlMs = (params.ttlMinutes ?? 30) * 60_000;
    const session: ActiveSessionRecord = {
      sessionId: `sess-${crypto.randomBytes(12).toString('hex')}`,
      userId: params.userId,
      email: params.email.toLowerCase(),
      role: params.role,
      homeState: params.homeState,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent.slice(0, 160),
      issuedAt: new Date(now).toISOString(),
      lastRotatedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      revoked: false,
    };
    this.state.sessions = [
      session,
      ...this.state.sessions.filter((s) => Date.parse(s.expiresAt) > now && !s.revoked).slice(0, 200),
    ];
    this.flush();
    return { token: this.signSessionPayload(session), session };
  }

  private signSessionPayload(session: ActiveSessionRecord): string {
    const payloadObj = {
      sid: session.sessionId,
      uid: session.userId,
      email: session.email,
      role: session.role,
      exp: Date.parse(session.expiresAt),
    };
    const b64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingKey).update(b64).digest('base64url');
    return `${b64}.${sig}`;
  }

  verifySessionToken(token?: string | null): ActiveSessionRecord | null {
    if (!token || !token.includes('.')) return null;
    const [b64, sig] = token.split('.', 2);
    if (!b64 || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', this.signingKey).update(b64).digest('base64url');
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    ) {
      return null;
    }
    try {
      const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
        sid: string;
        uid: string;
        email: string;
        role: 'admin' | 'member';
        exp: number;
      };
      if (!payload.exp || payload.exp < Date.now()) return null;
      const stored = this.state.sessions.find((s) => s.sessionId === payload.sid);
      if (!stored || stored.revoked || Date.parse(stored.expiresAt) < Date.now()) return null;
      return stored;
    } catch {
      return null;
    }
  }

  rotateSessionToken(token: string): { token: string; session: ActiveSessionRecord } | null {
    const current = this.verifySessionToken(token);
    if (!current) return null;
    current.revoked = true;
    return this.issueSessionToken({
      userId: current.userId,
      email: current.email,
      role: current.role,
      homeState: current.homeState,
      ipAddress: current.ipAddress,
      userAgent: current.userAgent,
    });
  }

  listUserSessions(email: string): ActiveSessionRecord[] {
    const target = email.trim().toLowerCase();
    const now = Date.now();
    return this.state.sessions.filter(
      (s) => s.email === target && !s.revoked && Date.parse(s.expiresAt) > now
    );
  }

  revokeSession(email: string, sessionId: string): boolean {
    const target = email.trim().toLowerCase();
    let changed = false;
    this.state.sessions = this.state.sessions.map((s) => {
      if (s.email === target && (sessionId === 'ALL' || s.sessionId === sessionId)) {
        changed = true;
        return { ...s, revoked: true };
      }
      return s;
    });
    if (changed) this.flush();
    return changed;
  }

  // --- RFC 6238 TOTP Multi-Factor Authentication ---
  beginMfaEnrollment(email: string): { secret: string; otpauthUrl: string } {
    const key = email.trim().toLowerCase();
    const secret = generateTotpSecret();
    this.state.mfaSecrets[key] = { secret, enabled: false };
    this.flush();
    const issuer = encodeURIComponent('Prob8');
    const account = encodeURIComponent(key);
    return {
      secret,
      otpauthUrl: `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`,
    };
  }

  verifyAndEnableMfa(email: string, code: string): { ok: boolean; error?: string } {
    const key = email.trim().toLowerCase();
    const entry = this.state.mfaSecrets[key];
    if (!entry) {
      return { ok: false, error: 'Start MFA enrollment first.' };
    }
    if (!verifyTotpCode(entry.secret, code)) {
      return { ok: false, error: 'Invalid 6-digit authenticator code.' };
    }
    entry.enabled = true;
    entry.verifiedAt = new Date().toISOString();
    this.flush();
    return { ok: true };
  }

  verifyMfaChallenge(email: string, code: string): boolean {
    const entry = this.state.mfaSecrets[email.trim().toLowerCase()];
    if (!entry || !entry.enabled) return true;
    return verifyTotpCode(entry.secret, code);
  }

  disableMfa(email: string): void {
    delete this.state.mfaSecrets[email.trim().toLowerCase()];
    this.flush();
  }

  isMfaEnabled(email: string): boolean {
    return Boolean(this.state.mfaSecrets[email.trim().toLowerCase()]?.enabled);
  }

  // --- Immutable Append-Only SOC 2 / ISO 27001 Audit Trail ---
  appendAuditLog(entry: Omit<SystemAuditLogRecord, 'id' | 'createdAt'>): SystemAuditLogRecord {
    const record: SystemAuditLogRecord = {
      id: `aud-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      ...entry,
      createdAt: new Date().toISOString(),
    };
    this.state.auditLogs = [record, ...this.state.auditLogs].slice(0, 5000);
    this.flush();

    if (getSupabaseServerConfig()) {
      void supabaseRestFetch('system_audit_logs', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          actor_email: record.actorEmail,
          actor_role: record.actorRole,
          action: record.action,
          resource_type: record.resourceType,
          resource_id: record.resourceId || null,
          ip_address: record.ipAddress || null,
          state_code: record.stateCode || null,
          details: record.details || {},
          created_at: record.createdAt,
        },
      });
    }
    return record;
  }

  async getAuditLogs(limit = 200): Promise<SystemAuditLogRecord[]> {
    const remote = await supabaseRestFetch<Array<Record<string, unknown>>>(
      `system_audit_logs?select=*&order=created_at.desc&limit=${Math.min(500, limit)}`
    );
    if (Array.isArray(remote) && remote.length > 0) {
      return remote.map((r) => ({
        id: String(r.id),
        actorEmail: String(r.actor_email),
        actorRole: String(r.actor_role),
        action: String(r.action),
        resourceType: String(r.resource_type),
        resourceId: r.resource_id ? String(r.resource_id) : undefined,
        ipAddress: r.ip_address ? String(r.ip_address) : undefined,
        stateCode: r.state_code ? String(r.state_code) : undefined,
        details: (r.details as Record<string, unknown>) || {},
        createdAt: String(r.created_at),
      }));
    }
    return this.state.auditLogs.slice(0, limit);
  }

  // --- Client / Server Error Telemetry Capture ---
  appendErrorTelemetry(
    entry: Omit<SystemErrorTelemetryRecord, 'id' | 'resolved' | 'createdAt'>
  ): SystemErrorTelemetryRecord {
    const record: SystemErrorTelemetryRecord = {
      id: `err-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      ...entry,
      resolved: false,
      createdAt: new Date().toISOString(),
    };
    this.state.errorTelemetry = [record, ...this.state.errorTelemetry].slice(0, 1000);
    this.flush();

    if (getSupabaseServerConfig()) {
      void supabaseRestFetch('system_error_telemetry', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          source: record.source,
          severity: record.severity,
          route: record.route,
          error_message: record.errorMessage,
          stack_trace: record.stackTrace || null,
          metadata: record.metadata || {},
          resolved: false,
          created_at: record.createdAt,
        },
      });
    }
    return record;
  }

  async getErrorTelemetry(limit = 200): Promise<SystemErrorTelemetryRecord[]> {
    const remote = await supabaseRestFetch<Array<Record<string, unknown>>>(
      `system_error_telemetry?select=*&order=created_at.desc&limit=${Math.min(500, limit)}`
    );
    if (Array.isArray(remote) && remote.length > 0) {
      return remote.map((r) => ({
        id: String(r.id),
        source: (r.source as SystemErrorTelemetryRecord['source']) || 'server',
        severity: (r.severity as SystemErrorTelemetryRecord['severity']) || 'error',
        route: String(r.route || '/'),
        errorMessage: String(r.error_message || ''),
        stackTrace: r.stack_trace ? String(r.stack_trace) : undefined,
        resolved: Boolean(r.resolved),
        createdAt: String(r.created_at),
      }));
    }
    return this.state.errorTelemetry.slice(0, limit);
  }

  resolveErrorTelemetry(id: string): void {
    this.state.errorTelemetry = this.state.errorTelemetry.map((e) =>
      e.id === id ? { ...e, resolved: true } : e
    );
    this.flush();
    if (/^[0-9a-f-]{36}$/i.test(id)) {
      void supabaseRestFetch(`system_error_telemetry?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { resolved: true },
      });
    }
  }
}
