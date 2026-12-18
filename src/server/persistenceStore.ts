import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AffiliatePayoutRecord,
  AffiliateReferral,
  CustomIntegration,
  IntegrationRequest,
  LedgerTransaction,
  PartnerPortfolio,
  PaymentProcessorConfig,
  PaymentProcessorId,
  PromoCode,
  PropertyRecord,
  RegisteredUserRecord,
  StagedAffiliateBatch,
  SupportTicket,
  SupportTicketStatus,
  UserNotificationRecord,
} from '../types.ts';
import {
  createInitialCourthouseState,
  type CourthouseRegistryState,
  type CourthouseSyncRunRecord,
} from '../utils/courthouseSync.ts';
import { isSafeExternalWebhookUrl } from '../utils/webhookSecurity.ts';

export const FOUNDER_ADMIN_EMAIL = 'busapower07@gmail.com';
const VALID_PROCESSORS: PaymentProcessorId[] = [
  'paypal',
  'polar',
  'creem',
  'paddle',
  'fastspring',
  'dodo',
  'square',
  'authorizenet',
];

export interface PersistedCourthouseState {
  initialHydratedAt: string;
  lastSyncedAt: string;
  lastSlot: string;
  nextScheduledWindow: string;
  statesCovered: number;
  countiesScanned: number;
  totalNationwideActive: number;
  newFilingsIngested: number;
  existingPropertiesUpdated: number;
  soldPropertiesPurged: number;
  docketsRefreshed: number;
  autoRunsCompleted: number;
  purgedCaseIds: string[];
  reenteredCaseIds: string[];
  updatedCaseMilestones: Array<[string, NonNullable<ReturnType<CourthouseRegistryState['updatedCaseMilestones']['get']>>]>;
  syncHistory: CourthouseSyncRunRecord[];
}

export interface DurableStoreData {
  properties: PropertyRecord[];
  syncState: PersistedCourthouseState;
  users: RegisteredUserRecord[];
  promoCodes: PromoCode[];
  affiliates: AffiliateReferral[];
  stagedBatches: StagedAffiliateBatch[];
  customIntegrations: CustomIntegration[];
  integrationRequests: IntegrationRequest[];
  paymentSettings: PaymentProcessorConfig;
  ledgerTransactions: LedgerTransaction[];
  partnerPortfolios: PartnerPortfolio[];
  supportTickets: SupportTicket[];
  notifications: UserNotificationRecord[];
  workspaces: Record<string, unknown>;
}

export function getSupabaseServerConfig(): { url: string; serviceKey: string } | null {
  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (
    !url ||
    !serviceKey ||
    url.includes('your-project-ref') ||
    serviceKey.includes('your-supabase')
  ) {
    return null;
  }
  return { url, serviceKey };
}

export async function supabaseRestFetch<T = unknown>(
  pathWithQuery: string,
  options?: { method?: string; body?: unknown; prefer?: string }
): Promise<T | null> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return null;
  try {
    const headers: Record<string, string> = {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
    };
    if (options?.prefer) {
      headers.Prefer = options.prefer;
    }
    const resp = await fetch(`${cfg.url}/rest/v1/${pathWithQuery}`, {
      method: options?.method || 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const text = await resp.text();
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function propertyRecordToRow(property: PropertyRecord): Record<string, unknown> {
  return {
    id: /^[0-9a-f-]{36}$/i.test(property.id) ? property.id : undefined,
    apn: property.apn,
    address: property.address,
    city: property.city,
    state: property.state,
    county: property.county,
    zip: property.zip,
    lat: property.lat,
    lng: property.lng,
    status: property.status,
    property_type: property.propertyType,
    beds: property.beds,
    baths: property.baths,
    sqft: property.sqft,
    lot_sqft: property.lotSqft,
    year_built: property.yearBuilt,
    probate_case_number: property.probateCaseNumber,
    filing_date:
      property.filingDate && /^\d{4}-\d{2}-\d{2}/.test(property.filingDate)
        ? property.filingDate.slice(0, 10)
        : null,
    probate_price: property.probatePrice,
    court_name: property.courtName,
    decedent_name: property.decedentName,
    executor_name: property.executorName,
    probate_attorney: property.probateAttorney,
    assessor_data: property.assessorData ?? {},
    zillow_data: property.zillowData ?? {},
    redfin_data: property.redfinData ?? {},
    avm_value: property.avmValue,
    estimated_equity: property.estimatedEquity,
    equity_pct: property.equityPct,
    mortgage_balance: property.mortgageBalance,
    tax_delinquent: property.taxDelinquent,
    is_vacant: property.isVacant,
    pre_foreclosure_overlap: property.preForeclosureOverlap,
    comps: property.comps ?? [],
    court_clerk_notes: property.courtClerkNotes ?? [],
    court_docket_url: property.courtDocketUrl || null,
    county_search_url: property.countySearchUrl || null,
    docket_sha256: property.docketSha256 || null,
    vault_node_path: property.vaultNodePath || null,
    court_minutes_count: property.courtMinutes?.length ?? 0,
    docket_documents_count: property.docketDocuments?.length ?? 0,
    last_synced_at: property.lastSyncedAt || new Date().toISOString(),
  };
}

export function propertyRowToRecord(row: Record<string, unknown>): PropertyRecord | null {
  if (!row || !row.address) return null;
  const id = String(row.id || `prop-${row.state || 'US'}-${row.apn || Date.now()}`);
  const statusRaw = String(row.status || 'active');
  const status: PropertyRecord['status'] =
    statusRaw === 'purged_sold' || statusRaw === 'no_longer_available' || statusRaw === 'reentered_probate'
      ? statusRaw
      : 'active';

  const defaultAssessor = {
    assessedValue: 0,
    landValue: 0,
    improvementValue: 0,
    annualTaxes: 0,
    taxYear: 2026,
    lastSaleDate: '',
    lastSalePrice: 0,
    zoning: 'Residential',
    parcelClass: 'Residential',
    legalDescription: '',
    taxDelinquencyAmount: 0,
    taxHistory: [],
  };
  const defaultMarket = { sourceUrl: '', estimate: 0, status: 'Off Market', photos: [] };

  return {
    id,
    apn: String(row.apn || ''),
    address: String(row.address),
    city: String(row.city || ''),
    state: String(row.state || ''),
    county: String(row.county || ''),
    zip: String(row.zip || ''),
    lat: Number(row.lat || 0),
    lng: Number(row.lng || 0),
    status,
    propertyType: (row.property_type as PropertyRecord['propertyType']) || 'Single-Family',
    beds: Number(row.beds || 3),
    baths: Number(row.baths || 2),
    sqft: Number(row.sqft || 1500),
    lotSqft: Number(row.lot_sqft || 6000),
    yearBuilt: Number(row.year_built || 1970),
    probateCaseNumber: String(row.probate_case_number || ''),
    filingDate: String(row.filing_date || new Date().toISOString().slice(0, 10)),
    probatePrice: Number(row.probate_price || 0),
    courtName: String(row.court_name || ''),
    decedentName: String(row.decedent_name || ''),
    executorName: String(row.executor_name || ''),
    executorMailingAddress: `${String(row.city || '')}, ${String(row.state || '')}`.trim(),
    probateAttorney: String(row.probate_attorney || ''),
    assessorData:
      row.assessor_data && typeof row.assessor_data === 'object'
        ? { ...defaultAssessor, ...(row.assessor_data as Record<string, unknown>) }
        : defaultAssessor,
    zillowData:
      row.zillow_data && typeof row.zillow_data === 'object'
        ? { ...defaultMarket, ...(row.zillow_data as Record<string, unknown>) }
        : defaultMarket,
    redfinData:
      row.redfin_data && typeof row.redfin_data === 'object'
        ? { ...defaultMarket, ...(row.redfin_data as Record<string, unknown>) }
        : defaultMarket,
    avmValue: Number(row.avm_value || 0),
    estimatedEquity: Number(row.estimated_equity || 0),
    equityPct: Number(row.equity_pct || 0),
    mortgageBalance: Number(row.mortgage_balance || 0),
    taxDelinquent: Boolean(row.tax_delinquent),
    isVacant: Boolean(row.is_vacant),
    preForeclosureOverlap: Boolean(row.pre_foreclosure_overlap),
    comps: Array.isArray(row.comps) ? (row.comps as PropertyRecord['comps']) : [],
    courtClerkNotes: Array.isArray(row.court_clerk_notes)
      ? (row.court_clerk_notes as PropertyRecord['courtClerkNotes'])
      : [],
    courtDocketUrl: row.court_docket_url ? String(row.court_docket_url) : undefined,
    countySearchUrl: row.county_search_url ? String(row.county_search_url) : undefined,
    docketSha256: row.docket_sha256 ? String(row.docket_sha256) : undefined,
    vaultNodePath: row.vault_node_path ? String(row.vault_node_path) : undefined,
    lastSyncedAt: String(row.last_synced_at || new Date().toISOString()),
  };
}

function serializeSyncState(state: CourthouseRegistryState): PersistedCourthouseState {
  return {
    initialHydratedAt: state.initialHydratedAt,
    lastSyncedAt: state.lastSyncedAt,
    lastSlot: state.lastSlot,
    nextScheduledWindow: state.nextScheduledWindow,
    statesCovered: state.statesCovered,
    countiesScanned: state.countiesScanned,
    totalNationwideActive: state.totalNationwideActive,
    newFilingsIngested: state.newFilingsIngested,
    existingPropertiesUpdated: state.existingPropertiesUpdated,
    soldPropertiesPurged: state.soldPropertiesPurged,
    docketsRefreshed: state.docketsRefreshed,
    autoRunsCompleted: state.autoRunsCompleted,
    purgedCaseIds: Array.from(state.purgedCaseIds),
    reenteredCaseIds: Array.from(state.reenteredCaseIds),
    updatedCaseMilestones: Array.from(state.updatedCaseMilestones.entries()),
    syncHistory: state.syncHistory,
  };
}

export function hydrateSyncState(saved?: Partial<PersistedCourthouseState>): CourthouseRegistryState {
  const base = createInitialCourthouseState(0);
  if (!saved) return base;
  return {
    ...base,
    initialHydratedAt: saved.initialHydratedAt || base.initialHydratedAt,
    lastSyncedAt: saved.lastSyncedAt || base.lastSyncedAt,
    lastSlot: saved.lastSlot || base.lastSlot,
    nextScheduledWindow: saved.nextScheduledWindow || base.nextScheduledWindow,
    statesCovered: saved.statesCovered ?? base.statesCovered,
    countiesScanned: saved.countiesScanned ?? base.countiesScanned,
    totalNationwideActive: saved.totalNationwideActive ?? base.totalNationwideActive,
    newFilingsIngested: saved.newFilingsIngested ?? base.newFilingsIngested,
    existingPropertiesUpdated: saved.existingPropertiesUpdated ?? base.existingPropertiesUpdated,
    soldPropertiesPurged: saved.soldPropertiesPurged ?? base.soldPropertiesPurged,
    docketsRefreshed: saved.docketsRefreshed ?? base.docketsRefreshed,
    autoRunsCompleted: saved.autoRunsCompleted ?? base.autoRunsCompleted,
    purgedCaseIds: new Set(Array.isArray(saved.purgedCaseIds) ? saved.purgedCaseIds : []),
    reenteredCaseIds: new Set(Array.isArray(saved.reenteredCaseIds) ? saved.reenteredCaseIds : []),
    updatedCaseMilestones: new Map(
      Array.isArray(saved.updatedCaseMilestones) ? saved.updatedCaseMilestones : []
    ),
    syncHistory: Array.isArray(saved.syncHistory) ? saved.syncHistory : [],
  };
}

function getDefaultUsers(): RegisteredUserRecord[] {
  return [
    {
      id: 'founder-admin-001',
      email: FOUNDER_ADMIN_EMAIL,
      fullName: 'Prob8 Founder Admin',
      partnerHandle: '@founder_admin',
      signedUpAt: '2026-10-01T09:00:00.000Z',
      subscriptionTier: 'vip_lifetime',
      isAdmin: true,
      forcePasswordChange: true,
      status: 'active',
      passwordHashOrPlain: '123',
      homeState: 'OH',
      mfaEnabled: false,
    },
    {
      id: 'test-user-002',
      email: 'testuser@prob8.app',
      fullName: 'Prob8 Test User (Free Tier)',
      partnerHandle: '@testinvestor_02',
      signedUpAt: '2026-11-01T12:00:00.000Z',
      subscriptionTier: 'free',
      isAdmin: false,
      forcePasswordChange: false,
      status: 'active',
      passwordHashOrPlain: 'TestUser123!',
      homeState: 'TX',
      mfaEnabled: false,
    },
  ];
}

function getDefaultAffiliates(): AffiliateReferral[] {
  return [
    {
      id: 'aff-founder',
      partnerName: 'Prob8 Founder Partner',
      partnerEmail: FOUNDER_ADMIN_EMAIL,
      stateOfResidence: 'OH',
      payoutMethod: 'ACH Bank Transfer',
      payoutDestination: 'Founder Primary Account',
      taxFormType: 'W-9',
      signedFullName: 'Prob8 Founder Admin',
      signedStateAgreement: true,
      signedFtcDisclosure: true,
      signedTaxForm: true,
      signedAt: '2026-10-01T09:00:00.000Z',
      referralCode: 'FOUNDER8',
      clicks: 0,
      signups: 0,
      activeProConversions: 0,
      lifetimeConversions: 0,
      commissionRatePct: 30,
      lifetimeFlatCommissionUsd: 150,
      commissionsOwedUsd: 0,
      monthlyPayoutUsd: 0,
      totalPaidUsd: 0,
      payoutHistory: [],
    },
  ];
}

function getDefaultPaymentSettings(): PaymentProcessorConfig {
  return {
    activeProcessor: 'paypal',
    merchantAccountId: 'prob8-paypal-commerce',
    webhookSigningSecret: '',
    testMode: true,
    updatedAt: new Date().toISOString(),
  };
}

function createDefaultStoreData(): DurableStoreData {
  return {
    properties: [],
    syncState: serializeSyncState(createInitialCourthouseState(0)),
    users: getDefaultUsers(),
    promoCodes: [],
    affiliates: getDefaultAffiliates(),
    stagedBatches: [],
    customIntegrations: [],
    integrationRequests: [],
    paymentSettings: getDefaultPaymentSettings(),
    ledgerTransactions: [],
    partnerPortfolios: [],
    supportTickets: [],
    notifications: [],
    workspaces: {},
  };
}

export class Prob8PersistenceStore {
  private readonly storeFilePath: string;
  private data: DurableStoreData;

  constructor(storeFilePath?: string) {
    this.storeFilePath =
      storeFilePath || path.resolve(process.cwd(), '.prob8-db', 'prob8-store.json');
    this.data = this.loadFromDisk();
    this.syncStateInstance = hydrateSyncState(this.data.syncState);
  }

  public syncStateInstance: CourthouseRegistryState;

  private loadFromDisk(): DurableStoreData {
    const base = createDefaultStoreData();
    try {
      if (!process.env.VERCEL && fs.existsSync(this.storeFilePath)) {
        const raw = JSON.parse(fs.readFileSync(this.storeFilePath, 'utf8')) as Partial<DurableStoreData>;
        const mergedUsers = Array.isArray(raw.users) && raw.users.length > 0 ? raw.users : base.users;
        for (const seed of base.users) {
          if (!mergedUsers.some((u) => u.email.toLowerCase() === seed.email.toLowerCase())) {
            mergedUsers.push(seed);
          }
        }
        const mergedProcessor =
          raw.paymentSettings?.activeProcessor &&
          VALID_PROCESSORS.includes(raw.paymentSettings.activeProcessor)
            ? raw.paymentSettings.activeProcessor
            : base.paymentSettings.activeProcessor;

        return {
          ...base,
          ...raw,
          users: mergedUsers,
          affiliates:
            Array.isArray(raw.affiliates) && raw.affiliates.length > 0
              ? raw.affiliates
              : base.affiliates,
          paymentSettings: {
            ...base.paymentSettings,
            ...(raw.paymentSettings || {}),
            activeProcessor: mergedProcessor,
          },
          properties: Array.isArray(raw.properties) ? raw.properties : [],
          promoCodes: Array.isArray(raw.promoCodes) ? raw.promoCodes : [],
          stagedBatches: Array.isArray(raw.stagedBatches) ? raw.stagedBatches : [],
          customIntegrations: Array.isArray(raw.customIntegrations) ? raw.customIntegrations : [],
          integrationRequests: Array.isArray(raw.integrationRequests) ? raw.integrationRequests : [],
          ledgerTransactions: Array.isArray(raw.ledgerTransactions) ? raw.ledgerTransactions : [],
          partnerPortfolios: Array.isArray(raw.partnerPortfolios) ? raw.partnerPortfolios : [],
          supportTickets: Array.isArray(raw.supportTickets) ? raw.supportTickets : [],
          notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
          workspaces: raw.workspaces && typeof raw.workspaces === 'object' ? raw.workspaces : {},
        };
      }
    } catch {
      // Recover cleanly with defaults if store file is malformed
    }
    return base;
  }

  private flushToDisk(): void {
    this.data.syncState = serializeSyncState(this.syncStateInstance);
    if (process.env.VERCEL) return;
    try {
      const dir = path.dirname(this.storeFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.storeFilePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.storeFilePath);
    } catch {
      // Non-fatal on read-only containers
    }
  }

  // --- Properties & Sync State ---
  async getAllProperties(): Promise<PropertyRecord[]> {
    const byKey = new Map<string, PropertyRecord>();

    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'properties?select=*&order=last_synced_at.desc&limit=500'
    );
    if (Array.isArray(dbRows)) {
      for (const row of dbRows) {
        const mapped = propertyRowToRecord(row);
        if (mapped) {
          byKey.set(`${mapped.state}:${mapped.county}:${mapped.apn || mapped.address}`.toLowerCase(), mapped);
        }
      }
    }

    for (const localProp of this.data.properties) {
      byKey.set(`${localProp.state}:${localProp.county}:${localProp.apn || localProp.address}`.toLowerCase(), localProp);
    }

    const feedUrl = process.env.PROBATE_DATA_API_URL?.trim();
    if (feedUrl && isSafeExternalWebhookUrl(feedUrl).safe) {
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (process.env.PROBATE_DATA_API_KEY?.trim()) {
          headers.Authorization = `Bearer ${process.env.PROBATE_DATA_API_KEY.trim()}`;
        }
        const feedResp = await fetch(feedUrl, { headers, signal: AbortSignal.timeout(4000) });
        if (feedResp.ok) {
          const rawFeed = (await feedResp.json()) as PropertyRecord[] | { properties?: PropertyRecord[] };
          const list = Array.isArray(rawFeed) ? rawFeed : rawFeed.properties ?? [];
          for (const item of list) {
            if (item && item.address && item.id) {
              byKey.set(`${item.state}:${item.county}:${item.apn || item.address}`.toLowerCase(), item);
            }
          }
        }
      } catch {
        // Non-fatal external feed failure
      }
    }

    return Array.from(byKey.values());
  }

  async upsertProperties(records: PropertyRecord[], replaceExisting = false): Promise<PropertyRecord[]> {
    const base = replaceExisting ? [] : [...this.data.properties];
    const byKey = new Map<string, PropertyRecord>();
    for (const existing of base) {
      byKey.set(`${existing.address.toLowerCase()}|${existing.zip}`, existing);
    }
    for (const rec of records) {
      byKey.set(`${rec.address.toLowerCase()}|${rec.zip}`, rec);
    }
    this.data.properties = Array.from(byKey.values());
    this.syncStateInstance.totalNationwideActive = this.data.properties.length;
    this.flushToDisk();

    if (getSupabaseServerConfig() && records.length > 0) {
      const batch = records.slice(0, 200).map((p) => {
        const row = propertyRecordToRow(p);
        if (!row.id) delete row.id;
        return row;
      });
      await supabaseRestFetch('properties?on_conflict=state,county,apn', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: batch,
      });
    }

    return this.data.properties;
  }

  async clearProperties(): Promise<void> {
    this.data.properties = [];
    this.syncStateInstance.totalNationwideActive = 0;
    this.flushToDisk();
  }

  persistSyncState(runRecord?: CourthouseSyncRunRecord): void {
    this.flushToDisk();
    if (runRecord) {
      void supabaseRestFetch('county_sync_logs', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          run_slot: runRecord.slot,
          timezone: runRecord.timezone,
          counties_scanned: runRecord.countiesScanned,
          new_filings_ingested: runRecord.newFilingsIngested,
          existing_properties_updated: runRecord.existingPropertiesUpdated,
          sold_properties_purged: runRecord.soldPropertiesPurged,
          clerk_notes_appended: runRecord.clerkNotesAppended,
          reentered_probate_count: runRecord.reenteredProbateCount,
          dockets_refreshed: runRecord.docketsRefreshed,
          ran_at: runRecord.ranAt,
        },
      });
    }
  }

  // --- Users & Workspaces ---
  async getUsers(): Promise<RegisteredUserRecord[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'profiles?select=*&order=created_at.desc&limit=500'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const byEmail = new Map<string, RegisteredUserRecord>(
        this.data.users.map((u) => [u.email.toLowerCase(), u])
      );
      for (const row of dbRows) {
        const email = String(row.email || '').toLowerCase();
        if (!email) continue;
        const existing = byEmail.get(email);
        byEmail.set(email, {
          id: String(row.id || existing?.id || `usr-${email}`),
          email,
          fullName: String(row.full_name || existing?.fullName || email.split('@')[0]),
          partnerHandle: row.partner_handle ? String(row.partner_handle) : existing?.partnerHandle,
          signedUpAt: String(row.created_at || existing?.signedUpAt || new Date().toISOString()),
          subscriptionTier: (row.subscription_tier as RegisteredUserRecord['subscriptionTier']) || existing?.subscriptionTier || 'free',
          isAdmin: Boolean(row.is_admin || email === FOUNDER_ADMIN_EMAIL),
          forcePasswordChange: Boolean(row.force_password_change),
          status: (row.status as 'active' | 'suspended') || existing?.status || 'active',
          passwordHashOrPlain: existing?.passwordHashOrPlain || '',
          homeState: row.home_state ? String(row.home_state) : existing?.homeState,
          mfaEnabled: Boolean(row.mfa_enabled ?? existing?.mfaEnabled),
        });
      }
      return Array.from(byEmail.values());
    }
    return this.data.users;
  }

  async saveUsers(users: RegisteredUserRecord[]): Promise<RegisteredUserRecord[]> {
    this.data.users = users;
    this.flushToDisk();
    return this.data.users;
  }

  async upsertUser(user: RegisteredUserRecord): Promise<RegisteredUserRecord> {
    const idx = this.data.users.findIndex(
      (u) => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase()
    );
    if (idx >= 0) {
      this.data.users[idx] = { ...this.data.users[idx], ...user };
    } else {
      this.data.users.unshift(user);
    }
    this.flushToDisk();

    if (/^[0-9a-f-]{36}$/i.test(user.id)) {
      void supabaseRestFetch(`profiles?id=eq.${encodeURIComponent(user.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          full_name: user.fullName,
          partner_handle: user.partnerHandle || null,
          subscription_tier: user.subscriptionTier,
          force_password_change: user.forcePasswordChange,
          home_state: user.homeState || null,
          mfa_enabled: Boolean(user.mfaEnabled),
          status: user.status || 'active',
        },
      });
    }
    return user;
  }

  getWorkspace(email: string): unknown | null {
    return this.data.workspaces[email.toLowerCase()] ?? null;
  }

  saveWorkspace(email: string, snapshot: unknown): void {
    this.data.workspaces[email.toLowerCase()] = snapshot;
    this.flushToDisk();
  }

  // --- Promo Codes ---
  async getPromoCodes(): Promise<PromoCode[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'promo_codes?select=*&order=created_at.desc&limit=200'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const mapped: PromoCode[] = dbRows.map((r) => ({
        id: String(r.id),
        code: String(r.code),
        discountPct: Number(r.discount_pct || 0),
        freeTrialDays: Number(r.free_trial_days || 7),
        expiresAt: r.expires_at ? String(r.expires_at) : '',
        usageLimit: Number(r.usage_limit || 100),
        timesUsed: Number(r.times_used || 0),
        isActive: Boolean(r.is_active),
      }));
      this.data.promoCodes = mapped;
      return mapped;
    }
    return this.data.promoCodes;
  }

  async savePromoCodes(codes: PromoCode[]): Promise<PromoCode[]> {
    this.data.promoCodes = codes;
    this.flushToDisk();
    if (getSupabaseServerConfig() && codes.length > 0) {
      for (const pc of codes) {
        const payload: Record<string, unknown> = {
          code: pc.code,
          discount_pct: pc.discountPct,
          free_trial_days: pc.freeTrialDays,
          expires_at: pc.expiresAt || null,
          usage_limit: pc.usageLimit,
          times_used: pc.timesUsed,
          is_active: pc.isActive,
        };
        if (/^[0-9a-f-]{36}$/i.test(pc.id)) payload.id = pc.id;
        void supabaseRestFetch('promo_codes?on_conflict=code', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: payload,
        });
      }
    }
    return this.data.promoCodes;
  }

  // --- Affiliates & Staged Payouts ---
  async getAffiliates(): Promise<AffiliateReferral[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'affiliate_partners?select=*&order=created_at.desc&limit=250'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const mapped: AffiliateReferral[] = dbRows.map((r) => ({
        id: String(r.id),
        partnerName: String(r.partner_name),
        partnerEmail: String(r.partner_email),
        stateOfResidence: String(r.state_of_residence || 'OH'),
        payoutMethod: (r.payout_method as AffiliateReferral['payoutMethod']) || 'PayPal',
        payoutDestination: String(r.payout_destination || ''),
        taxFormType: (r.tax_form_type as 'W-9' | 'W-8BEN') || 'W-9',
        signedFullName: String(r.signed_full_name || r.partner_name),
        signedStateAgreement: Boolean(r.signed_state_agreement),
        signedFtcDisclosure: Boolean(r.signed_ftc_disclosure),
        signedTaxForm: Boolean(r.signed_tax_form),
        signedAt: String(r.signed_at || new Date().toISOString()),
        referralCode: String(r.referral_code),
        clicks: Number(r.clicks || 0),
        signups: Number(r.signups || 0),
        activeProConversions: Number(r.active_pro_conversions || 0),
        lifetimeConversions: Number(r.lifetime_conversions || 0),
        commissionRatePct: 30,
        lifetimeFlatCommissionUsd: 150,
        commissionsOwedUsd: Number(r.commissions_owed_usd || 0),
        monthlyPayoutUsd: Number(r.commissions_owed_usd || 0),
        totalPaidUsd: Number(r.total_paid_usd || 0),
        payoutHistory: Array.isArray(r.payout_history)
          ? (r.payout_history as AffiliatePayoutRecord[])
          : [],
      }));
      this.data.affiliates = mapped;
      return mapped;
    }
    return this.data.affiliates;
  }

  async saveAffiliates(items: AffiliateReferral[]): Promise<AffiliateReferral[]> {
    this.data.affiliates = items;
    this.flushToDisk();
    if (getSupabaseServerConfig() && items.length > 0) {
      for (const aff of items) {
        const body: Record<string, unknown> = {
          partner_name: aff.partnerName,
          partner_email: aff.partnerEmail,
          state_of_residence: aff.stateOfResidence,
          payout_method: aff.payoutMethod,
          payout_destination: aff.payoutDestination,
          tax_form_type: aff.taxFormType,
          signed_full_name: aff.signedFullName,
          signed_state_agreement: aff.signedStateAgreement,
          signed_ftc_disclosure: aff.signedFtcDisclosure,
          signed_tax_form: aff.signedTaxForm,
          signed_at: aff.signedAt,
          referral_code: aff.referralCode,
          clicks: aff.clicks,
          signups: aff.signups,
          active_pro_conversions: aff.activeProConversions,
          lifetime_conversions: aff.lifetimeConversions,
          commissions_owed_usd: aff.commissionsOwedUsd,
          total_paid_usd: aff.totalPaidUsd,
          payout_history: aff.payoutHistory,
        };
        if (/^[0-9a-f-]{36}$/i.test(aff.id)) body.id = aff.id;
        void supabaseRestFetch('affiliate_partners?on_conflict=partner_email', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body,
        });
      }
    }
    return this.data.affiliates;
  }

  async getStagedBatches(): Promise<StagedAffiliateBatch[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'affiliate_payout_batches?select=*&order=created_at.desc&limit=100'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const mapped: StagedAffiliateBatch[] = dbRows.map((r) => ({
        id: String(r.id),
        periodLabel: String(r.period_label),
        status: (r.status as StagedAffiliateBatch['status']) || 'awaiting_approval',
        totalUsd: Number(r.total_usd || 0),
        items: Array.isArray(r.items) ? (r.items as StagedAffiliateBatch['items']) : [],
        createdAt: String(r.created_at || new Date().toISOString()),
        approvedAt: r.approved_at ? String(r.approved_at) : undefined,
      }));
      this.data.stagedBatches = mapped;
      return mapped;
    }
    return this.data.stagedBatches;
  }

  async saveStagedBatches(batches: StagedAffiliateBatch[]): Promise<StagedAffiliateBatch[]> {
    this.data.stagedBatches = batches;
    this.flushToDisk();
    if (getSupabaseServerConfig() && batches.length > 0) {
      for (const b of batches) {
        void supabaseRestFetch('affiliate_payout_batches', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: {
            id: b.id,
            period_label: b.periodLabel,
            status: b.status,
            total_usd: b.totalUsd,
            items: b.items,
            created_at: b.createdAt,
            approved_at: b.approvedAt || null,
          },
        });
      }
    }
    return this.data.stagedBatches;
  }

  // --- Custom Integrations & Integration Requests ---
  async getCustomIntegrations(): Promise<CustomIntegration[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'custom_integrations?select=*&order=created_at.desc&limit=100'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const mapped: CustomIntegration[] = dbRows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        category: String(r.category),
        endpointUrl: String(r.endpoint_url),
        triggerEvent: (r.trigger_event as CustomIntegration['triggerEvent']) || 'manual',
        authHeader: r.auth_header ? String(r.auth_header) : undefined,
        fieldMappings: Array.isArray(r.field_mappings)
          ? (r.field_mappings as CustomIntegration['fieldMappings'])
          : [],
        enabled: Boolean(r.enabled),
        lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : undefined,
        lastStatus: r.last_status ? String(r.last_status) : undefined,
      }));
      this.data.customIntegrations = mapped;
      return mapped;
    }
    return this.data.customIntegrations;
  }

  async saveCustomIntegrations(items: CustomIntegration[]): Promise<CustomIntegration[]> {
    this.data.customIntegrations = items;
    this.flushToDisk();
    if (getSupabaseServerConfig() && items.length > 0) {
      for (const item of items) {
        const body: Record<string, unknown> = {
          name: item.name,
          category: item.category,
          endpoint_url: item.endpointUrl,
          trigger_event: item.triggerEvent,
          auth_header: item.authHeader || null,
          field_mappings: item.fieldMappings || [],
          enabled: item.enabled,
          last_tested_at: item.lastTestedAt || null,
          last_status: item.lastStatus || null,
        };
        if (/^[0-9a-f-]{36}$/i.test(item.id)) body.id = item.id;
        void supabaseRestFetch('custom_integrations', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body,
        });
      }
    }
    return this.data.customIntegrations;
  }

  async getIntegrationRequests(): Promise<IntegrationRequest[]> {
    const remoteRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'integration_requests?order=created_at.desc&limit=100'
    );
    if (Array.isArray(remoteRows) && remoteRows.length > 0) {
      const mapped = remoteRows.map((row) => ({
        id: String(row.id),
        toolName: String(row.tool_name),
        category: String(row.category),
        useCase: String(row.use_case),
        requestedByEmail: String(row.requested_by_email),
        votes: Number(row.votes || 1),
        status: (row.status as IntegrationRequest['status']) || 'submitted',
        createdAt: String(row.created_at),
      }));
      this.data.integrationRequests = mapped;
      return mapped;
    }
    return this.data.integrationRequests;
  }

  async addIntegrationRequest(req: IntegrationRequest): Promise<IntegrationRequest> {
    this.data.integrationRequests = [req, ...this.data.integrationRequests.filter((r) => r.id !== req.id)];
    this.flushToDisk();
    void supabaseRestFetch('integration_requests', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: req.id,
        tool_name: req.toolName,
        category: req.category,
        use_case: req.useCase,
        requested_by_email: req.requestedByEmail,
        votes: req.votes,
        status: req.status,
        created_at: req.createdAt,
      },
    });
    return req;
  }

  async updateIntegrationRequest(
    id: string,
    patch: { status?: IntegrationRequest['status']; incrementVote?: boolean }
  ): Promise<IntegrationRequest | null> {
    let updated: IntegrationRequest | null = null;
    this.data.integrationRequests = this.data.integrationRequests.map((r) => {
      if (r.id !== id) return r;
      updated = {
        ...r,
        status: patch.status || r.status,
        votes: patch.incrementVote ? r.votes + 1 : r.votes,
      };
      return updated;
    });
    this.flushToDisk();
    if (updated) {
      void supabaseRestFetch(`integration_requests?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          status: (updated as IntegrationRequest).status,
          votes: (updated as IntegrationRequest).votes,
        },
      });
    }
    return updated;
  }

  // --- Billing Settings & Ledger Transactions ---
  async getPaymentSettings(): Promise<PaymentProcessorConfig> {
    const dbRow = await supabaseRestFetch<Array<{ value?: PaymentProcessorConfig }>>(
      'platform_runtime_config?key=eq.payment_settings&limit=1'
    );
    if (Array.isArray(dbRow) && dbRow[0]?.value) {
      const cfg = { ...this.data.paymentSettings, ...dbRow[0].value };
      this.data.paymentSettings = cfg;
      return cfg;
    }
    return this.data.paymentSettings;
  }

  async savePaymentSettings(cfg: PaymentProcessorConfig): Promise<PaymentProcessorConfig> {
    const normalized: PaymentProcessorConfig = {
      ...cfg,
      activeProcessor: VALID_PROCESSORS.includes(cfg.activeProcessor) ? cfg.activeProcessor : 'paypal',
      updatedAt: cfg.updatedAt || new Date().toISOString(),
    };
    this.data.paymentSettings = normalized;
    this.flushToDisk();
    void supabaseRestFetch('platform_runtime_config?on_conflict=key', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        key: 'payment_settings',
        value: normalized,
        updated_at: normalized.updatedAt,
      },
    });
    return normalized;
  }

  async getLedgerTransactions(): Promise<LedgerTransaction[]> {
    const dbRows = await supabaseRestFetch<Array<Record<string, unknown>>>(
      'payment_transactions?select=*&order=created_at.desc&limit=300'
    );
    if (Array.isArray(dbRows) && dbRows.length > 0) {
      const mapped: LedgerTransaction[] = dbRows.map((r) => {
        const rawPlan = String(r.plan || '');
        const normalizedPlan: LedgerTransaction['plan'] =
          rawPlan === 'Admin Free Lifetime Grant'
            ? 'Admin Free Lifetime Grant'
            : rawPlan === 'Prob8 Lifetime ($699)' || rawPlan === 'vip_lifetime'
              ? 'Prob8 Lifetime ($699)'
              : 'Prob8 Pro ($79/mo)';
        return {
          id: String(r.id),
          date: String(r.created_at),
          userId: String(r.user_id || 'member'),
          userEmail: String(r.user_email),
          plan: normalizedPlan,
          processor: (r.processor as LedgerTransaction['processor']) || 'paypal',
          promoCode: r.promo_code ? String(r.promo_code) : undefined,
          grossUsd: Number(r.gross_usd || 0),
          feeUsd: Number(r.fee_usd || 0),
          netUsd: Number(r.net_usd || 0),
          status: (r.status as LedgerTransaction['status']) || 'paid',
          affiliateCode: r.affiliate_code ? String(r.affiliate_code) : undefined,
          externalOrderId: r.external_order_id ? String(r.external_order_id) : undefined,
          refundedAmountUsd: r.refunded_amount_usd != null ? Number(r.refunded_amount_usd) : undefined,
          refundedAt: r.refunded_at ? String(r.refunded_at) : undefined,
          refundReason: r.refund_reason ? String(r.refund_reason) : undefined,
        };
      });
      this.data.ledgerTransactions = mapped;
      return mapped;
    }
    return this.data.ledgerTransactions;
  }

  async appendLedgerTransaction(txn: LedgerTransaction): Promise<LedgerTransaction> {
    this.data.ledgerTransactions = [
      txn,
      ...this.data.ledgerTransactions.filter((t) => t.id !== txn.id),
    ];
    this.flushToDisk();
    void supabaseRestFetch('payment_transactions', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        user_id: txn.userId && /^[0-9a-f-]{36}$/i.test(txn.userId) ? txn.userId : null,
        user_email: txn.userEmail,
        plan: txn.plan,
        processor: txn.processor,
        promo_code: txn.promoCode || null,
        gross_usd: txn.grossUsd,
        fee_usd: txn.feeUsd,
        net_usd: txn.netUsd,
        status: txn.status,
        affiliate_code: txn.affiliateCode || null,
        external_order_id: txn.externalOrderId || null,
        created_at: txn.date || new Date().toISOString(),
      },
    });
    return txn;
  }

  async saveLedgerTransactions(txns: LedgerTransaction[]): Promise<LedgerTransaction[]> {
    this.data.ledgerTransactions = txns;
    this.flushToDisk();
    return this.data.ledgerTransactions;
  }

  // --- Partner Portfolios ---
  async getPartnerPortfolios(): Promise<PartnerPortfolio[]> {
    return this.data.partnerPortfolios;
  }

  async savePartnerPortfolios(items: PartnerPortfolio[]): Promise<PartnerPortfolio[]> {
    this.data.partnerPortfolios = items;
    this.flushToDisk();
    return this.data.partnerPortfolios;
  }

  // --- Support Tickets ---
  async getSupportTickets(userEmail?: string): Promise<SupportTicket[]> {
    const query = userEmail
      ? `support_tickets?user_email=ilike.${encodeURIComponent(userEmail)}&order=updated_at.desc&limit=100`
      : 'support_tickets?order=updated_at.desc&limit=200';
    const remoteRows = await supabaseRestFetch<Array<Record<string, unknown>>>(query);
    if (Array.isArray(remoteRows) && remoteRows.length > 0) {
      return remoteRows.map((row) => ({
        id: String(row.id),
        userId: String(row.user_id || 'member'),
        userEmail: String(row.user_email),
        userName: String(row.user_name),
        subscriptionTier: (row.subscription_tier as SupportTicket['subscriptionTier']) || 'free',
        category: row.category as SupportTicket['category'],
        subject: String(row.subject),
        message: String(row.message),
        relatedTransactionId: row.related_transaction_id ? String(row.related_transaction_id) : undefined,
        relatedOrderId: row.related_order_id ? String(row.related_order_id) : undefined,
        requestedRefundUsd: row.requested_refund_usd != null ? Number(row.requested_refund_usd) : undefined,
        status: row.status as SupportTicketStatus,
        adminResponse: row.admin_response ? String(row.admin_response) : undefined,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        resolvedAt: row.resolved_at ? String(row.resolved_at) : undefined,
      }));
    }
    if (userEmail) {
      const target = userEmail.trim().toLowerCase();
      return this.data.supportTickets.filter((t) => t.userEmail.toLowerCase() === target);
    }
    return this.data.supportTickets;
  }

  async addSupportTicket(ticket: SupportTicket): Promise<SupportTicket> {
    this.data.supportTickets = [
      ticket,
      ...this.data.supportTickets.filter((t) => t.id !== ticket.id),
    ];
    this.flushToDisk();
    void supabaseRestFetch('support_tickets', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: ticket.id,
        user_id: /^[0-9a-f-]{36}$/i.test(ticket.userId) ? ticket.userId : null,
        user_email: ticket.userEmail,
        user_name: ticket.userName,
        subscription_tier: ticket.subscriptionTier,
        category: ticket.category,
        subject: ticket.subject,
        message: ticket.message,
        related_transaction_id: ticket.relatedTransactionId || null,
        related_order_id: ticket.relatedOrderId || null,
        requested_refund_usd: ticket.requestedRefundUsd ?? null,
        status: ticket.status,
        created_at: ticket.createdAt,
        updated_at: ticket.updatedAt,
      },
    });
    return ticket;
  }

  async updateSupportTicket(
    id: string,
    patch: { status?: SupportTicketStatus; adminResponse?: string }
  ): Promise<SupportTicket | null> {
    const now = new Date().toISOString();
    let updated: SupportTicket | null = null;
    this.data.supportTickets = this.data.supportTickets.map((t) => {
      if (t.id !== id) return t;
      const nextStatus = patch.status || t.status;
      updated = {
        ...t,
        status: nextStatus,
        adminResponse: patch.adminResponse !== undefined ? patch.adminResponse.trim() : t.adminResponse,
        updatedAt: now,
        resolvedAt: nextStatus === 'resolved' || nextStatus === 'refunded' ? t.resolvedAt || now : t.resolvedAt,
      };
      return updated;
    });
    this.flushToDisk();

    const remotePatch: Record<string, unknown> = { updated_at: now };
    if (patch.status) {
      remotePatch.status = patch.status;
      if (patch.status === 'resolved' || patch.status === 'refunded') {
        remotePatch.resolved_at = now;
      }
    }
    if (patch.adminResponse !== undefined) {
      remotePatch.admin_response = patch.adminResponse.trim() || null;
    }
    await supabaseRestFetch(`support_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: remotePatch,
    });
    return updated;
  }

  async buildBootstrapPayload(userEmail?: string): Promise<Record<string, unknown>> {
    const isAdmin = Boolean(userEmail && userEmail.trim().toLowerCase() === FOUNDER_ADMIN_EMAIL);
    const [
      users,
      promoCodes,
      affiliates,
      customIntegrations,
      paymentSettings,
      ledgerTransactions,
      stagedBatches,
      partnerPortfolios,
      integrationRequests,
      supportTickets,
    ] = await Promise.all([
      isAdmin ? this.getUsers() : Promise.resolve([]),
      this.getPromoCodes(),
      this.getAffiliates(),
      isAdmin ? this.getCustomIntegrations() : Promise.resolve([]),
      this.getPaymentSettings(),
      isAdmin
        ? this.getLedgerTransactions()
        : this.getLedgerTransactions().then((all) =>
            userEmail
              ? all.filter((t) => t.userEmail.toLowerCase() === userEmail.trim().toLowerCase())
              : []
          ),
      isAdmin ? this.getStagedBatches() : Promise.resolve([]),
      this.getPartnerPortfolios(),
      this.getIntegrationRequests(),
      userEmail ? this.getSupportTickets(isAdmin ? undefined : userEmail) : Promise.resolve([]),
    ]);

    return {
      ok: true,
      users,
      promoCodes,
      affiliates,
      customIntegrations,
      paymentSettings,
      ledgerTransactions,
      stagedBatches,
      partnerPortfolios,
      integrationRequests,
      supportTickets,
      workspace: userEmail ? this.getWorkspace(userEmail) : null,
      persistenceMode: getSupabaseServerConfig() ? 'supabase_postgresql' : 'server_durable_store',
    };
  }
}

export function createDeterministicHash(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
