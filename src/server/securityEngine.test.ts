import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SecurityAndAuditEngine,
  generateTotpCode,
  verifyTotpCode,
} from './securityEngine';

function makeTempSecurityPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prob8-sec-test-'));
  return path.join(dir, 'security.json');
}

test('TOTP MFA enrollment and challenge verification succeed on valid 6-digit token and reject bad tokens', () => {
  const storePath = makeTempSecurityPath();
  const sec = new SecurityAndAuditEngine(storePath, 'test-secret-key-123');

  const { secret, otpauthUrl } = sec.beginMfaEnrollment('investor@prob8.app');
  assert.ok(secret.length >= 16);
  assert.match(otpauthUrl, /^otpauth:\/\/totp\/Prob8:investor%40prob8\.app\?secret=/);

  const validToken = generateTotpCode(secret);
  assert.equal(verifyTotpCode(secret, validToken), true);
  assert.equal(verifyTotpCode(secret, '000000'), validToken === '000000');

  const enabled = sec.verifyAndEnableMfa('investor@prob8.app', validToken);
  assert.equal(enabled.ok, true);
  assert.equal(sec.isMfaEnabled('investor@prob8.app'), true);
  assert.equal(sec.verifyMfaChallenge('investor@prob8.app', validToken), true);

  fs.rmSync(path.dirname(storePath), { recursive: true, force: true });
});

test('Rotating HMAC session tokens issue, verify, rotate cleanly, and revoke active sessions', () => {
  const storePath = makeTempSecurityPath();
  const sec = new SecurityAndAuditEngine(storePath, 'test-secret-key-123');

  const issued = sec.issueSessionToken({
    userId: 'u-1',
    email: 'busapower07@gmail.com',
    role: 'admin',
    homeState: 'OH',
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent/1.0',
  });

  const verified = sec.verifySessionToken(issued.token);
  assert.ok(verified);
  assert.equal(verified.email, 'busapower07@gmail.com');
  assert.equal(verified.role, 'admin');

  const rotated = sec.rotateSessionToken(issued.token);
  assert.ok(rotated);
  assert.equal(sec.verifySessionToken(issued.token), null);
  assert.ok(sec.verifySessionToken(rotated.token));

  sec.revokeSession('busapower07@gmail.com', rotated.session.sessionId);
  assert.equal(sec.verifySessionToken(rotated.token), null);

  fs.rmSync(path.dirname(storePath), { recursive: true, force: true });
});

test('Immutable audit logs and error telemetry persist across engine restarts', async () => {
  const storePath = makeTempSecurityPath();
  const sec1 = new SecurityAndAuditEngine(storePath, 'test-secret-key-123');

  sec1.appendAuditLog({
    actorEmail: 'busapower07@gmail.com',
    actorRole: 'admin',
    action: 'admin.county_sync',
    resourceType: 'courthouse_crawler',
    stateCode: 'OH',
    details: { countiesScanned: 88 },
  });
  sec1.appendErrorTelemetry({
    source: 'client',
    severity: 'error',
    route: '/discover',
    errorMessage: 'Viewport render test error',
  });

  const sec2 = new SecurityAndAuditEngine(storePath, 'test-secret-key-123');
  const logs = await sec2.getAuditLogs(10);
  const errors = await sec2.getErrorTelemetry(10);

  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'admin.county_sync');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].errorMessage, 'Viewport render test error');

  fs.rmSync(path.dirname(storePath), { recursive: true, force: true });
});
