import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type {
  AdminIntegration,
  AffiliateReferral,
  BuyBox,
  CustomIntegration,
  DocumentRecord,
  EngagementRecord,
  FieldRouteStop,
  IntegrationRequest,
  LedgerTransaction,
  NotificationPreferences,
  PartnerPortfolio,
  PaymentProcessorConfig,
  PersonRecord,
  PipelineDeal,
  PipelineStage,
  PortfolioAsset,
  PromoCode,
  PropertyPersonLink,
  PropertyRecord,
  RegisteredUserRecord,
  StagedAffiliateBatch,
  SubscriptionTier,
  SupportTicket,
  UserProfile,
} from '../types';
import { sanitizeEmail, sanitizeText } from '../utils/sanitizer';

export const FOUNDER_ADMIN_EMAIL = 'busapower07@gmail.com';
const ACTIVE_SESSION_KEY = 'prob8_active_session_email_v2';

// Client in-memory state hydrated directly from /api/workspace/bootstrap (PostgreSQL / durable server store)
let memoryUsersCache: RegisteredUserRecord[] | null = null;
const memoryWorkspaceCache = new Map<string, WorkspaceSnapshot>();
let memoryPromoCodesCache: PromoCode[] = [];
let memoryAffiliatesCache: AffiliateReferral[] = [];
let memoryCustomIntegrationsCache: CustomIntegration[] = [];
let memoryPaymentSettingsCache: PaymentProcessorConfig = {
  activeProcessor: 'paypal',
  merchantAccountId: 'prob8-paypal-commerce',
  webhookSigningSecret: '',
  testMode: true,
  updatedAt: new Date().toISOString(),
};
let memoryLedgerTransactionsCache: LedgerTransaction[] = [];
let memorySupportTicketsCache: SupportTicket[] = [];
let memoryPartnerPortfoliosCache: PartnerPortfolio[] = [];
let memoryIntegrationRequestsCache: IntegrationRequest[] = [];
let memoryStagedBatchesCache: StagedAffiliateBatch[] = [];

function adminRequestHeaders(adminEmail?: string): Record<string, string> {
  const email = (adminEmail || getActiveSessionEmail() || '').trim().toLowerCase();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (isFounderAdminEmail(email)) {
    headers['x-prob8-admin-email'] = email;
  }
  return headers;
}

function sendJson(url: string, method: 'PUT' | 'POST', body: unknown, adminEmail?: string): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  void fetch(url, {
    method,
    headers: adminRequestHeaders(adminEmail),
    body: JSON.stringify(body),
  }).catch(() => null);
}

export function buildPartnerHandle(fullName: string, email: string, idSuffix = '8'): string {
  const base = sanitizeText(fullName || email.split('@')[0] || 'investor', 32)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14) || 'investor';
  const suffix = idSuffix.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-4) || '08';
  return `@${base}_${suffix}`;
}

export interface WorkspaceSnapshot {
  profile: UserProfile;
  buyBoxes: BuyBox[];
  pipelineDeals: PipelineDeal[];
  portfolioAssets: PortfolioAsset[];
  fieldRouteStops: FieldRouteStop[];
  people: PersonRecord[];
  propertyPeople: PropertyPersonLink[];
  engagements: EngagementRecord[];
  documents: DocumentRecord[];
}

export interface PlatformBootstrapData {
  users: RegisteredUserRecord[];
  promoCodes: PromoCode[];
  affiliates: AffiliateReferral[];
  customIntegrations: CustomIntegration[];
  paymentSettings: PaymentProcessorConfig;
  ledgerTransactions: LedgerTransaction[];
  stagedBatches: StagedAffiliateBatch[];
  partnerPortfolios: PartnerPortfolio[];
  integrationRequests: IntegrationRequest[];
  supportTickets: SupportTicket[];
  workspace: WorkspaceSnapshot | null;
}

export async function hydratePlatformBootstrap(userEmail?: string): Promise<PlatformBootstrapData | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  try {
    const qs = userEmail ? `?email=${encodeURIComponent(userEmail.trim().toLowerCase())}` : '';
    const resp = await fetch(`/api/workspace/bootstrap${qs}`, {
      headers: adminRequestHeaders(userEmail),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Partial<PlatformBootstrapData> & { ok?: boolean };
    if (Array.isArray(data.users) && data.users.length > 0) memoryUsersCache = data.users;
    if (Array.isArray(data.promoCodes)) memoryPromoCodesCache = data.promoCodes;
    if (Array.isArray(data.affiliates)) memoryAffiliatesCache = data.affiliates;
    if (Array.isArray(data.customIntegrations)) memoryCustomIntegrationsCache = data.customIntegrations;
    if (data.paymentSettings) memoryPaymentSettingsCache = data.paymentSettings;
    if (Array.isArray(data.ledgerTransactions)) memoryLedgerTransactionsCache = data.ledgerTransactions;
    if (Array.isArray(data.stagedBatches)) memoryStagedBatchesCache = data.stagedBatches;
    if (Array.isArray(data.partnerPortfolios)) memoryPartnerPortfoliosCache = data.partnerPortfolios;
    if (Array.isArray(data.integrationRequests)) memoryIntegrationRequestsCache = data.integrationRequests;
    if (Array.isArray(data.supportTickets)) memorySupportTicketsCache = data.supportTickets;
    if (userEmail && data.workspace) {
      memoryWorkspaceCache.set(userEmail.toLowerCase(), data.workspace);
    }
    return {
      users: memoryUsersCache || getSeededUsers(),
      promoCodes: memoryPromoCodesCache,
      affiliates: memoryAffiliatesCache,
      customIntegrations: memoryCustomIntegrationsCache,
      paymentSettings: memoryPaymentSettingsCache,
      ledgerTransactions: memoryLedgerTransactionsCache,
      stagedBatches: memoryStagedBatchesCache,
      partnerPortfolios: memoryPartnerPortfoliosCache,
      integrationRequests: memoryIntegrationRequestsCache,
      supportTickets: memorySupportTicketsCache,
      workspace: data.workspace ?? null,
    };
  } catch {
    return null;
  }
}

export function isFounderAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === FOUNDER_ADMIN_EMAIL);
}

export function getSeededUsers(): RegisteredUserRecord[] {
  const founder: RegisteredUserRecord = {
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
  };
  const testUser: RegisteredUserRecord = {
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
  };
  if (memoryUsersCache && memoryUsersCache.length > 0) {
    return memoryUsersCache;
  }
  return [founder, testUser];
}

export function saveRegisteredUsers(users: RegisteredUserRecord[]): void {
  memoryUsersCache = users;
  sendJson('/api/users', 'PUT', { users });
}

export function getActiveSessionEmail(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(ACTIVE_SESSION_KEY) || window.localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setActiveSessionEmail(email: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (email) {
      const normalized = email.toLowerCase();
      window.sessionStorage.setItem(ACTIVE_SESSION_KEY, normalized);
      window.localStorage.setItem(ACTIVE_SESSION_KEY, normalized);
    } else {
      window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
      window.localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  pushEnabled: true,
  emailDigestEnabled: true,
  buyBoxNewFilings: true,
  courthouseSyncSummary: true,
  purgedSoldAlerts: true,
  priceDropAndMao: true,
  taxDelinquencyAndPreFc: true,
  skipTraceComplete: true,
  emailRepliesAndFollowUps: true,
  courtHearingDeadlines: true,
  pipelineStageUpdates: true,
  fieldRouteNearbyLeads: false,
  affiliateAndSecurity: true,
};

export function createProfileForUser(user: RegisteredUserRecord, referredBy?: string): UserProfile {
  const founderAdmin = isFounderAdminEmail(user.email);
  const safeEmail = sanitizeEmail(user.email);
  const safeName = sanitizeText(user.fullName || safeEmail.split('@')[0], 120);
  return {
    id: user.id,
    email: safeEmail,
    fullName: safeName,
    partnerHandle: user.partnerHandle || buildPartnerHandle(safeName, safeEmail, user.id),
    homeState: user.homeState,
    subscriptionTier: founderAdmin ? 'vip_lifetime' : user.subscriptionTier,
    isAdmin: founderAdmin,
    forcePasswordChange: user.forcePasswordChange,
    mfaEnabled: user.mfaEnabled,
    aiConfig: {
      mode: 'built_in',
      provider: 'prob8_free',
      modelName: 'Prob8 Standard Templates',
      autoConfigured: true,
    },
    emailConfig: {
      provider: 'mailto',
      fromName: safeName,
      fromEmail: safeEmail,
      connected: true,
    },
    notificationPreferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
    affiliateCode: founderAdmin ? 'FOUNDER8' : `P8${user.id.slice(-5).toUpperCase()}`,
    referredBy: referredBy ? sanitizeText(referredBy, 32) : undefined,
    createdAt: user.signedUpAt,
  };
}

/**
 * Pipeline, People CRM, Portfolio, and Field Route MUST all start 100% empty.
 */
export function createCleanEmptyWorkspace(profile: UserProfile): WorkspaceSnapshot {
  return {
    profile,
    buyBoxes: [],
    pipelineDeals: [],
    portfolioAssets: [],
    fieldRouteStops: [],
    people: [],
    propertyPeople: [],
    engagements: [],
    documents: [],
  };
}

export function loadUserWorkspace(user: RegisteredUserRecord, referredBy?: string): WorkspaceSnapshot {
  const defaultProfile = createProfileForUser(user, referredBy);
  const cached = memoryWorkspaceCache.get(user.email.toLowerCase());
  if (!cached) return createCleanEmptyWorkspace(defaultProfile);
  const rawProfile = (cached.profile ?? {}) as Partial<UserProfile>;
  const founderAdmin = isFounderAdminEmail(user.email);
  return {
    profile: {
      ...defaultProfile,
      ...rawProfile,
      aiConfig: rawProfile.aiConfig ? { ...defaultProfile.aiConfig, ...rawProfile.aiConfig } : defaultProfile.aiConfig,
      emailConfig: rawProfile.emailConfig ? { ...defaultProfile.emailConfig, ...rawProfile.emailConfig } : defaultProfile.emailConfig,
      notificationPreferences: rawProfile.notificationPreferences
        ? { ...DEFAULT_NOTIFICATION_PREFERENCES, ...rawProfile.notificationPreferences }
        : { ...DEFAULT_NOTIFICATION_PREFERENCES },
      subscriptionTier: founderAdmin ? 'vip_lifetime' : user.subscriptionTier,
      isAdmin: founderAdmin,
      forcePasswordChange: user.forcePasswordChange,
    },
    buyBoxes: Array.isArray(cached.buyBoxes) ? cached.buyBoxes : [],
    pipelineDeals: Array.isArray(cached.pipelineDeals) ? cached.pipelineDeals : [],
    portfolioAssets: Array.isArray(cached.portfolioAssets) ? cached.portfolioAssets : [],
    fieldRouteStops: Array.isArray(cached.fieldRouteStops) ? cached.fieldRouteStops : [],
    people: Array.isArray(cached.people) ? cached.people : [],
    propertyPeople: Array.isArray(cached.propertyPeople) ? cached.propertyPeople : [],
    engagements: Array.isArray(cached.engagements) ? cached.engagements : [],
    documents: Array.isArray(cached.documents) ? cached.documents : [],
  };
}

export function saveUserWorkspace(email: string, snapshot: WorkspaceSnapshot): void {
  if (!email) return;
  const key = email.toLowerCase();
  memoryWorkspaceCache.set(key, snapshot);
  sendJson('/api/workspace/snapshot', 'PUT', { email: key, snapshot }, key);
}

export function loadPromoCodes(): PromoCode[] {
  return memoryPromoCodesCache;
}

export function savePromoCodes(codes: PromoCode[]): void {
  memoryPromoCodesCache = codes;
  sendJson('/api/promos', 'PUT', { promoCodes: codes });
}

export function loadAffiliates(): AffiliateReferral[] {
  if (memoryAffiliatesCache.length > 0) return memoryAffiliatesCache;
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

export function saveAffiliates(items: AffiliateReferral[]): void {
  memoryAffiliatesCache = items;
  sendJson('/api/affiliates', 'PUT', { affiliates: items });
}

export function loadCustomIntegrations(): CustomIntegration[] {
  return memoryCustomIntegrationsCache;
}

export function saveCustomIntegrations(items: CustomIntegration[]): void {
  memoryCustomIntegrationsCache = items;
  sendJson('/api/integrations/custom', 'PUT', { integrations: items });
}

export function loadPaymentSettings(): PaymentProcessorConfig {
  return memoryPaymentSettingsCache;
}

export function savePaymentSettings(cfg: PaymentProcessorConfig): void {
  memoryPaymentSettingsCache = cfg;
  sendJson('/api/billing/settings', 'PUT', cfg);
}

export function loadLedgerTransactions(): LedgerTransaction[] {
  return memoryLedgerTransactionsCache;
}

export function saveLedgerTransactions(txns: LedgerTransaction[]): void {
  memoryLedgerTransactionsCache = txns;
  sendJson('/api/ledger', 'PUT', { transactions: txns });
}

export function loadSupportTickets(): SupportTicket[] {
  return memorySupportTicketsCache;
}

export function saveSupportTickets(tickets: SupportTicket[]): void {
  memorySupportTicketsCache = tickets;
}

export function loadAdminIntegrations(): AdminIntegration[] {
  return [];
}

export function saveAdminIntegrations(_items: AdminIntegration[]): void {
  // Replaced by Universal Custom Integration & Webhook Builder
}

export function loadPartnerPortfolios(): PartnerPortfolio[] {
  return memoryPartnerPortfoliosCache;
}

export function savePartnerPortfolios(items: PartnerPortfolio[]): void {
  memoryPartnerPortfoliosCache = items;
  sendJson('/api/partner-portfolios', 'PUT', { portfolios: items });
}

export function loadIntegrationRequests(): IntegrationRequest[] {
  return memoryIntegrationRequestsCache;
}

export function saveIntegrationRequests(items: IntegrationRequest[]): void {
  memoryIntegrationRequestsCache = items;
}

export function loadStagedAffiliateBatches(): StagedAffiliateBatch[] {
  return memoryStagedBatchesCache;
}

export function saveStagedAffiliateBatches(batches: StagedAffiliateBatch[]): void {
  memoryStagedBatchesCache = batches;
  sendJson('/api/admin/payout-batches', 'PUT', { batches });
}

export async function updateUserTierRemote(userId: string, tier: SubscriptionTier): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.from('profiles').update({ subscription_tier: tier }).eq('id', userId);
}

export async function syncPropertyToSupabase(property: PropertyRecord): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await supabase.from('properties').upsert(
    {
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
      filing_date: property.filingDate,
      probate_price: property.probatePrice,
      court_name: property.courtName,
      decedent_name: property.decedentName,
      executor_name: property.executorName,
      probate_attorney: property.probateAttorney,
      assessor_data: property.assessorData,
      zillow_data: property.zillowData,
      redfin_data: property.redfinData,
      avm_value: property.avmValue,
      estimated_equity: property.estimatedEquity,
      equity_pct: property.equityPct,
      mortgage_balance: property.mortgageBalance,
      tax_delinquent: property.taxDelinquent,
      is_vacant: property.isVacant,
      pre_foreclosure_overlap: property.preForeclosureOverlap,
      comps: property.comps,
    },
    { onConflict: 'state,county,apn' }
  );
}

export async function upsertPipelineDealRemote(deal: PipelineDeal): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await syncPropertyToSupabase(deal.property);
  await supabase.from('pipeline_deals').upsert(
    {
      id: deal.id,
      user_id: sessionData.session.user.id,
      property_id: deal.propertyId,
      stage: deal.stage,
      offer_amount: deal.offerAmount ?? null,
      arv_estimate: deal.arvEstimate ?? null,
      rehab_estimate: deal.rehabEstimate ?? null,
      underwriting_summary: {
        maoEstimate: deal.maoEstimate,
        projectedCashFlow: deal.projectedCashFlow,
        strategyLabel: deal.strategyLabel,
      },
      next_follow_up: deal.nextFollowUp ?? null,
      task_title: deal.taskTitle ?? null,
      notes: deal.notes,
    },
    { onConflict: 'user_id,property_id' }
  );
}

export async function updateDealStageRemote(dealId: string, stage: PipelineStage): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await supabase.from('pipeline_deals').update({ stage }).eq('id', dealId).eq('user_id', sessionData.session.user.id);
}

export async function upsertBuyBoxRemote(box: BuyBox): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await supabase.from('buy_boxes').upsert({
    id: box.id,
    user_id: sessionData.session.user.id,
    name: box.name,
    is_active: box.isActive,
    filters: box.filters,
    alert_push: box.alertPush,
  });
}

export async function upsertPersonRemote(person: PersonRecord): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await supabase.from('people').upsert({
    id: person.id,
    user_id: sessionData.session.user.id,
    full_name: person.fullName,
    role: person.role,
    phones: person.phones,
    emails: person.emails,
    mailing_address: person.mailingAddress,
    notes: person.notes,
    skip_traced: person.skipTraced,
  });
}

export async function upsertPortfolioAssetRemote(asset: PortfolioAsset): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  await supabase.from('portfolio_assets').upsert({
    id: asset.id,
    user_id: sessionData.session.user.id,
    property_id: asset.propertyId ?? null,
    address: asset.address,
    city: asset.city,
    state: asset.state,
    asset_class: asset.assetClass,
    acquisition_date: asset.acquisitionDate,
    purchase_price: asset.purchasePrice,
    current_value: asset.currentValue,
    loan_balance: asset.loanBalance,
    monthly_rent: asset.monthlyRent,
    monthly_expenses: asset.monthlyExpenses,
    occupancy_pct: asset.occupancyPct,
    notes: asset.notes,
  });
}

export async function uploadDocumentToStorage(
  userId: string,
  propertyId: string,
  title: string,
  content: string
): Promise<string> {
  const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const storagePath = `${userId}/${propertyId}/${safeName}-${Date.now()}.txt`;
  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      await supabase.storage.from('dossier-documents').upload(storagePath, blob, { upsert: true });
    }
  }
  return storagePath;
}
