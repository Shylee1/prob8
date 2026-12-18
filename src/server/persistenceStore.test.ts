import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Prob8PersistenceStore,
  propertyRecordToRow,
  propertyRowToRecord,
} from './persistenceStore';
import type { PropertyRecord } from '../types';

function makeTempStorePath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prob8-store-test-'));
  return path.join(dir, 'store.json');
}

const sampleProperty: PropertyRecord = {
  id: 'prop-oh-001',
  apn: '010-123456',
  address: '412 Oaklawn Ave',
  city: 'Columbus',
  state: 'OH',
  county: 'Franklin County',
  zip: '43215',
  lat: 39.9612,
  lng: -82.9988,
  status: 'active',
  propertyType: 'Single-Family',
  beds: 3,
  baths: 2,
  sqft: 1640,
  lotSqft: 6200,
  yearBuilt: 1962,
  probateCaseNumber: '2026-EST-0914',
  filingDate: '2026-11-12',
  probatePrice: 185000,
  courtName: 'Franklin County Probate Court',
  decedentName: 'Estate of Arthur Reed',
  executorName: 'Patricia Reed',
  executorMailingAddress: 'Columbus, OH',
  probateAttorney: 'Whitman Law LLP',
  assessorData: {
    assessedValue: 210000,
    landValue: 55000,
    improvementValue: 155000,
    annualTaxes: 4120,
    taxYear: 2026,
    lastSaleDate: '1998-05-10',
    lastSalePrice: 82000,
    zoning: 'R-3',
    parcelClass: 'Residential',
    legalDescription: 'LOT 41 OAKLAWN ADD',
    taxDelinquencyAmount: 0,
    taxHistory: [{ year: 2026, assessed: 210000, taxPaid: 4120 }],
  },
  zillowData: { sourceUrl: 'https://www.zillow.com', estimate: 274000, status: 'Off Market', photos: [] },
  redfinData: { sourceUrl: 'https://www.redfin.com', estimate: 271000, status: 'Off Market', photos: [] },
  avmValue: 272500,
  estimatedEquity: 212500,
  equityPct: 78,
  mortgageBalance: 60000,
  taxDelinquent: false,
  isVacant: true,
  preForeclosureOverlap: false,
  comps: [],
  courtDocketUrl: 'https://probate.franklincountyohio.gov/case/2026-EST-0914',
  countySearchUrl: 'https://probate.franklincountyohio.gov/',
  docketSha256: 'abc123sha',
  vaultNodePath: '/vault-system/ET/OH/Franklin County/2026-EST-0914.md',
  lastSyncedAt: '2026-12-01T16:00:00.000Z',
};

test('propertyRecordToRow and propertyRowToRecord preserve normalized columns round-trip', () => {
  const row = propertyRecordToRow(sampleProperty);
  assert.equal(row.apn, '010-123456');
  assert.equal(row.court_docket_url, sampleProperty.courtDocketUrl);
  assert.equal(row.vault_node_path, sampleProperty.vaultNodePath);
  const restored = propertyRowToRecord({ ...row, id: sampleProperty.id });
  assert.ok(restored);
  assert.equal(restored.address, sampleProperty.address);
  assert.equal(restored.courtDocketUrl, sampleProperty.courtDocketUrl);
  assert.equal(restored.docketSha256, sampleProperty.docketSha256);
});

test('Prob8PersistenceStore persists properties, promos, billing, tickets and sync state across restarts', async () => {
  const storePath = makeTempStorePath();
  const store1 = new Prob8PersistenceStore(storePath);

  await store1.upsertProperties([sampleProperty]);
  await store1.savePromoCodes([
    {
      id: 'promo-1',
      code: 'OHIO50',
      discountPct: 50,
      freeTrialDays: 14,
      expiresAt: '2027-12-31',
      usageLimit: 100,
      timesUsed: 1,
      isActive: true,
    },
  ]);
  await store1.savePaymentSettings({
    activeProcessor: 'polar',
    merchantAccountId: 'polar-org-123',
    webhookSigningSecret: 'whsec_test',
    testMode: false,
    updatedAt: '2026-12-01T12:00:00.000Z',
  });
  await store1.addSupportTicket({
    id: 'tkt-901',
    userId: 'user-1',
    userEmail: 'investor@example.com',
    userName: 'Jane Investor',
    subscriptionTier: 'pro',
    category: 'bug_report',
    subject: 'Docket link check',
    message: 'Testing durable ticket write',
    status: 'open',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  });
  store1.syncStateInstance.autoRunsCompleted = 4;
  store1.persistSyncState();

  // Re-instantiate store from disk to verify zero volatile RAM dependency
  const store2 = new Prob8PersistenceStore(storePath);
  const props = await store2.getAllProperties();
  assert.equal(props.length, 1);
  assert.equal(props[0].probateCaseNumber, '2026-EST-0914');

  const promos = await store2.getPromoCodes();
  assert.equal(promos.length, 1);
  assert.equal(promos[0].code, 'OHIO50');

  const billing = await store2.getPaymentSettings();
  assert.equal(billing.activeProcessor, 'polar');

  const tickets = await store2.getSupportTickets('investor@example.com');
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].subject, 'Docket link check');

  assert.equal(store2.syncStateInstance.autoRunsCompleted, 4);
  fs.rmSync(path.dirname(storePath), { recursive: true, force: true });
});
