import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  IntegrationRequest,
  PartnerPortfolio,
  SupportTicket,
} from '../types';
import type { WorkspaceSnapshot } from './dataService';

/**
 * Supabase PostgreSQL Sync & Hydration Adapter
 * Runs seamlessly when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured
 * and an authenticated Supabase user session exists. Never blocks local preview mode.
 */
export async function hydrateWorkspaceFromSupabase(
  fallback: WorkspaceSnapshot
): Promise<WorkspaceSnapshot> {
  if (!isSupabaseConfigured || !supabase) return fallback;
  const { data: sessionRes } = await supabase.auth.getSession();
  const sessionUser = sessionRes.session?.user;
  if (!sessionUser) return fallback;

  try {
    const [
      { data: profileRow },
      { data: buyBoxRows },
      { data: dealRows },
      { data: peopleRows },
      { data: portfolioRows },
    ] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', sessionUser.id).maybeSingle(),
      supabase.from('buy_boxes').select('*').eq('user_id', sessionUser.id),
      supabase.from('pipeline_deals').select('*, properties(*)').eq('user_id', sessionUser.id),
      supabase.from('people').select('*').eq('user_id', sessionUser.id),
      supabase.from('portfolio_assets').select('*').eq('user_id', sessionUser.id),
    ]);

    const next: WorkspaceSnapshot = { ...fallback };

    if (profileRow) {
      next.profile = {
        ...next.profile,
        id: profileRow.id,
        fullName: profileRow.full_name || next.profile.fullName,
        partnerHandle: profileRow.partner_handle || next.profile.partnerHandle,
        subscriptionTier: profileRow.subscription_tier || next.profile.subscriptionTier,
        trialEndsAt: profileRow.trial_ends_at || next.profile.trialEndsAt,
        affiliateCode: profileRow.affiliate_code || next.profile.affiliateCode,
        referredBy: profileRow.referred_by || next.profile.referredBy,
        aiConfig: profileRow.ai_config || next.profile.aiConfig,
      };
    }

    if (Array.isArray(buyBoxRows) && buyBoxRows.length > 0) {
      next.buyBoxes = buyBoxRows.map((b) => ({
        id: String(b.id),
        userId: String(b.user_id),
        name: String(b.name || 'Buy Box'),
        isActive: Boolean(b.is_active),
        filters: (b.filters as WorkspaceSnapshot['buyBoxes'][number]['filters']) || {},
        alertPush: Boolean(b.alert_push),
        createdAt: String(b.created_at || new Date().toISOString()),
      }));
    }

    if (Array.isArray(peopleRows) && peopleRows.length > 0) {
      next.people = peopleRows.map((p) => ({
        id: String(p.id),
        userId: String(p.user_id),
        fullName: String(p.full_name || 'Contact'),
        role: p.role,
        phones: Array.isArray(p.phones) ? p.phones : [],
        emails: Array.isArray(p.emails) ? p.emails : [],
        mailingAddress: String(p.mailing_address || ''),
        notes: String(p.notes || ''),
        skipTraced: Boolean(p.skip_traced),
        createdAt: String(p.created_at || new Date().toISOString()),
      }));
    }

    if (Array.isArray(portfolioRows) && portfolioRows.length > 0) {
      next.portfolioAssets = portfolioRows.map((a) => ({
        id: String(a.id),
        userId: String(a.user_id),
        propertyId: a.property_id ? String(a.property_id) : undefined,
        address: String(a.address || ''),
        city: String(a.city || ''),
        state: String(a.state || ''),
        assetClass: a.asset_class,
        acquisitionDate: String(a.acquisition_date || ''),
        purchasePrice: Number(a.purchase_price || 0),
        currentValue: Number(a.current_value || 0),
        loanBalance: Number(a.loan_balance || 0),
        monthlyRent: Number(a.monthly_rent || 0),
        monthlyExpenses: Number(a.monthly_expenses || 0),
        occupancyPct: Number(a.occupancy_pct || 100),
        notes: String(a.notes || ''),
        createdAt: String(a.created_at || new Date().toISOString()),
      }));
    }

    if (Array.isArray(dealRows) && dealRows.length > 0) {
      const localDealsByPropId = new Map(fallback.pipelineDeals.map((d) => [d.propertyId, d]));
      const hydratedDeals = dealRows
        .map((d) => {
          const propRow = d.properties as Record<string, unknown> | null;
          const localMatch = localDealsByPropId.get(String(d.property_id));
          const resolvedProperty = propRow
            ? {
                ...(localMatch?.property || {}),
                id: String(propRow.id),
                apn: String(propRow.apn || ''),
                address: String(propRow.address || ''),
                city: String(propRow.city || ''),
                state: String(propRow.state || ''),
                county: String(propRow.county || ''),
                zip: String(propRow.zip || ''),
                lat: Number(propRow.lat || 0),
                lng: Number(propRow.lng || 0),
                status: (propRow.status as 'active' | 'purged_sold' | 'no_longer_available' | 'reentered_probate') || 'active',
                propertyType: (propRow.property_type as WorkspaceSnapshot['pipelineDeals'][number]['property']['propertyType']) || 'Single-Family',
                beds: Number(propRow.beds || 3),
                baths: Number(propRow.baths || 2),
                sqft: Number(propRow.sqft || 1500),
                lotSqft: Number(propRow.lot_sqft || 6000),
                yearBuilt: Number(propRow.year_built || 1965),
                probateCaseNumber: String(propRow.probate_case_number || ''),
                filingDate: String(propRow.filing_date || ''),
                probatePrice: Number(propRow.probate_price || 0),
                courtName: String(propRow.court_name || ''),
                decedentName: String(propRow.decedent_name || ''),
                executorName: String(propRow.executor_name || ''),
                executorMailingAddress: String(propRow.city || '') + ', ' + String(propRow.state || ''),
                probateAttorney: String(propRow.probate_attorney || ''),
                assessorData: (propRow.assessor_data as WorkspaceSnapshot['pipelineDeals'][number]['property']['assessorData']) || {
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
                },
                zillowData: (propRow.zillow_data as WorkspaceSnapshot['pipelineDeals'][number]['property']['zillowData']) || {
                  sourceUrl: '',
                  estimate: 0,
                  status: 'Off Market',
                  photos: [],
                },
                redfinData: (propRow.redfin_data as WorkspaceSnapshot['pipelineDeals'][number]['property']['redfinData']) || {
                  sourceUrl: '',
                  estimate: 0,
                  status: 'Off Market',
                  photos: [],
                },
                avmValue: Number(propRow.avm_value || 0),
                estimatedEquity: Number(propRow.estimated_equity || 0),
                equityPct: Number(propRow.equity_pct || 0),
                mortgageBalance: Number(propRow.mortgage_balance || 0),
                taxDelinquent: Boolean(propRow.tax_delinquent),
                isVacant: Boolean(propRow.is_vacant),
                preForeclosureOverlap: Boolean(propRow.pre_foreclosure_overlap),
                comps: Array.isArray(propRow.comps) ? propRow.comps : [],
                courtClerkNotes: Array.isArray(propRow.court_clerk_notes) ? propRow.court_clerk_notes : [],
                lastSyncedAt: String(propRow.last_synced_at || new Date().toISOString()),
              }
            : localMatch?.property;
          if (!resolvedProperty) return null;
          const summary = (d.underwriting_summary || {}) as Record<string, unknown>;
          return {
            id: String(d.id),
            userId: String(d.user_id),
            propertyId: String(d.property_id),
            stage: d.stage,
            offerAmount: d.offer_amount ? Number(d.offer_amount) : undefined,
            arvEstimate: d.arv_estimate ? Number(d.arv_estimate) : undefined,
            rehabEstimate: d.rehab_estimate ? Number(d.rehab_estimate) : undefined,
            maoEstimate: summary.maoEstimate ? Number(summary.maoEstimate) : undefined,
            projectedCashFlow: summary.projectedCashFlow ? Number(summary.projectedCashFlow) : undefined,
            strategyLabel: summary.strategyLabel ? String(summary.strategyLabel) : undefined,
            nextFollowUp: d.next_follow_up ? String(d.next_follow_up) : undefined,
            taskTitle: d.task_title ? String(d.task_title) : undefined,
            notes: String(d.notes || ''),
            isNoLongerAvailable: Boolean(d.is_no_longer_available),
            unavailableReason: d.unavailable_reason ? String(d.unavailable_reason) : undefined,
            unavailableDetectedAt: d.unavailable_detected_at ? String(d.unavailable_detected_at) : undefined,
            isArchived: Boolean(d.is_archived),
            reenteredProbateAt: d.reentered_probate_at ? String(d.reentered_probate_at) : undefined,
            partners: Array.isArray(d.partners) ? d.partners : [],
            partnerPortfolioId: d.partner_portfolio_id ? String(d.partner_portfolio_id) : undefined,
            lastPartnerUpdatedBy: d.last_partner_updated_by ? String(d.last_partner_updated_by) : undefined,
            property: resolvedProperty,
            createdAt: String(d.created_at || new Date().toISOString()),
            updatedAt: String(d.updated_at || new Date().toISOString()),
          };
        })
        .filter(Boolean) as WorkspaceSnapshot['pipelineDeals'];

      if (hydratedDeals.length > 0) {
        next.pipelineDeals = hydratedDeals;
      }
    }

    return next;
  } catch {
    return fallback;
  }
}

export async function upsertPartnerPortfolioRemote(portfolio: PartnerPortfolio): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionRes } = await supabase.auth.getSession();
  const uid = sessionRes.session?.user?.id;
  if (!uid) return;
  await supabase.from('partner_portfolios').upsert({
    id: portfolio.id,
    name: portfolio.name,
    description: portfolio.description,
    owner_user_id: uid,
    owner_handle: portfolio.ownerHandle,
    default_equity_split_pct: portfolio.defaultEquitySplitPct,
  });
  for (const m of portfolio.members) {
    await supabase.from('portfolio_members').upsert(
      {
        portfolio_id: portfolio.id,
        handle: m.handle,
        full_name: m.fullName,
        role: m.role as PartnerPortfolio['members'][number]['role'],
      },
      { onConflict: 'portfolio_id,handle' }
    );
  }
}

export async function submitSupportTicketRemote(ticket: SupportTicket): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionRes } = await supabase.auth.getSession();
  const uid = sessionRes.session?.user?.id;
  if (!uid) return;
  await supabase.from('support_tickets').upsert({
    id: ticket.id,
    user_id: uid,
    user_email: ticket.userEmail,
    user_name: ticket.userName,
    subscription_tier: ticket.subscriptionTier,
    category: ticket.category,
    subject: ticket.subject,
    message: ticket.message,
    related_transaction_id: ticket.relatedTransactionId ?? null,
    related_order_id: ticket.relatedOrderId ?? null,
    requested_refund_usd: ticket.requestedRefundUsd ?? null,
    status: ticket.status,
  });
}

export async function submitIntegrationRequestRemote(req: IntegrationRequest): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionRes } = await supabase.auth.getSession();
  if (!sessionRes.session) return;
  await supabase.from('integration_requests').upsert({
    id: req.id,
    tool_name: req.toolName,
    category: req.category,
    use_case: req.useCase,
    requested_by_email: req.requestedByEmail,
    votes: req.votes,
    status: req.status,
  });
}
