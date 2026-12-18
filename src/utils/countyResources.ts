import type { CountyResource, PropertyRecord } from '../types';

const STATE_PROBATE_RULES: Record<
  string,
  {
    administrationTypes: string;
    creditorClaimWindow: string;
    typicalTimelineMonths: string;
    smallEstateThreshold: string;
    homesteadNotes: string;
    courtSuffix: string;
    sheriffSchedule: string;
    sheriffRegistration: string;
    portalDomainHint?: (countySlug: string) => { portalUrl: string; registrationUrl: string; portalLabel: string };
  }
> = {
  OH: {
    administrationTypes: 'Full Administration, Summary Release, or Release from Administration',
    creditorClaimWindow: '6 months from date of death (ORC § 2117.06)',
    typicalTimelineMonths: '6–9 months',
    smallEstateThreshold: '$35,000 ($100,000 if surviving spouse)',
    homesteadNotes: 'Ohio allows Transfer-on-Death Designation Affidavits; spousal mansion house election applies.',
    courtSuffix: 'Court of Common Pleas — Probate Division',
    sheriffSchedule: 'Single-day online or courthouse county sheriff auction (typically Wednesdays/Fridays); property must bid at >= 2/3 appraised value on first offering.',
    sheriffRegistration: 'Register & wire/fund deposit ($2,000–$10,000 based on appraised value) prior to sale day on the county Realauction portal.',
    portalDomainHint: (slug) => ({
      portalUrl: `https://${slug}.sheriffsaleauction.ohio.gov/`,
      registrationUrl: `https://${slug}.sheriffsaleauction.ohio.gov/index.cfm?zaction=USER&zmethod=REGISTER`,
      portalLabel: 'Ohio County Sheriff Sale Portal (Realauction)',
    }),
  },
  FL: {
    administrationTypes: 'Formal Administration vs. Summary Administration',
    creditorClaimWindow: '3 months from first publication of Notice to Creditors',
    typicalTimelineMonths: '5–9 months (Formal) / 4–8 weeks (Summary)',
    smallEstateThreshold: '$75,000 non-exempt assets',
    homesteadNotes: 'Florida Constitutional Homestead passes outside probate administration with court order.',
    courtSuffix: 'Circuit Court — Probate Division',
    sheriffSchedule: 'Single-day electronic judicial auction starting at 9:00–11:00 AM Eastern on the scheduled sale date (no month-long open bidding).',
    sheriffRegistration: 'Create clerk bidder account & post 5% advance deposit by wire/ACH before auction day on the county Clerk RealForeclose site.',
    portalDomainHint: (slug) => ({
      portalUrl: `https://${slug}.realforeclose.com/`,
      registrationUrl: `https://${slug}.realforeclose.com/index.cfm?zaction=USER&zmethod=REGISTER`,
      portalLabel: 'Florida Clerk Judicial Sale Portal',
    }),
  },
  OK: {
    administrationTypes: 'Regular Probate Administration vs. Summary Administration (58 O.S. § 245)',
    creditorClaimWindow: '2 months after Notice to Creditors publication',
    typicalTimelineMonths: '4–8 months',
    smallEstateThreshold: '$50,000 small estate affidavit',
    homesteadNotes: 'Oklahoma homestead rights & 12 O.S. § 765 sheriff appraisals protect estate equity at judicial sale.',
    courtSuffix: 'District Court — Probate Division',
    sheriffSchedule: 'Single-day County Courthouse Sheriff Sale conducted at the advertised date & time (must sell for at least 2/3 of court-appraised value).',
    sheriffRegistration: 'Check in with the County Sheriff Civil Division prior to sale time; 10% cashier check / certified funds required immediately upon high bid.',
  },
  TX: {
    administrationTypes: 'Independent Administration (Standard) vs. Dependent Administration / Muniment of Title',
    creditorClaimWindow: '4 months after Notice to Creditors',
    typicalTimelineMonths: '3–6 months (Independent)',
    smallEstateThreshold: '$75,000 excluding homestead & exempt property',
    homesteadNotes: 'Texas Independent Executors with power of sale close cleanly without court auction.',
    courtSuffix: 'Statutory Probate / County Court at Law',
    sheriffSchedule: 'First Tuesday of the month only (10:00 AM – 4:00 PM local) at the designated County Courthouse steps.',
    sheriffRegistration: 'Most Texas counties require advance tax/constable bidder registration certificate showing zero delinquent property taxes.',
  },
  AZ: {
    administrationTypes: 'Informal Probate (Registrar) vs. Formal Probate (UPC State)',
    creditorClaimWindow: '4 months from first publication of Notice to Creditors',
    typicalTimelineMonths: '4–8 months',
    smallEstateThreshold: '$100,000 real property affidavit (6 months post-death)',
    homesteadNotes: 'Arizona community property with right of survivorship & Beneficiary Deeds are common.',
    courtSuffix: 'Superior Court — Probate Registrar',
    sheriffSchedule: 'Single-day County Sheriff execution sale at the county administration steps/portal at the scheduled time.',
    sheriffRegistration: 'Register with County Sheriff Civil Enforcement and bring certified cashier checks per published Notice of Sale.',
  },
  CA: {
    administrationTypes: 'IAEA (Independent Administration of Estates Act) vs. Court Confirmation',
    creditorClaimWindow: '4 months after Letters Testamentary/Administration issued',
    typicalTimelineMonths: '9–15 months',
    smallEstateThreshold: '$184,500 personal property / $61,500 real property summary',
    homesteadNotes: 'Full IAEA authority lets executor sell without court overbid auction (15-day Notice of Proposed Action).',
    courtSuffix: 'Superior Court — Probate Department',
    sheriffSchedule: 'Probate Court confirmation & overbid hearings happen on a single court calendar hearing date (min first overbid = 10% of first $10k + 5% of balance).',
    sheriffRegistration: 'Appear at the scheduled Probate Department hearing with certified cashier check (10% of bid) payable to the estate.',
  },
  IL: {
    administrationTypes: 'Independent Administration vs. Supervised Administration',
    creditorClaimWindow: '6 months from first publication of Notice',
    typicalTimelineMonths: '6–12 months',
    smallEstateThreshold: '$100,000 personal property (real property requires probate or Bond in Lieu)',
    homesteadNotes: 'Cook & collar counties require specific transfer tax stamps & municipal water certifications.',
    courtSuffix: 'Circuit Court — Probate Division',
    sheriffSchedule: 'Single-day judicial sale held on scheduled court auction date via judicial selling officer or online portal.',
    sheriffRegistration: 'Register with judicial sales officer (e.g., Intercounty/Judicial Sales Corp) and bring 10% certified funds deposit.',
  },
  GA: {
    administrationTypes: 'Solemn Form Probate (with Letters Testamentary) vs. Year’s Support',
    creditorClaimWindow: '3 months after final weekly Notice to Debtors and Creditors',
    typicalTimelineMonths: '4–8 months',
    smallEstateThreshold: 'No formal dollar cap if no will & all heirs consent (Order Declaring No Admin)',
    homesteadNotes: 'Georgia allows rapid closing once executor receives Letters Testamentary with power of sale.',
    courtSuffix: 'County Probate Court',
    sheriffSchedule: 'First Tuesday of the month only (10:00 AM – 4:00 PM) on the County Courthouse steps; single-day bidding.',
    sheriffRegistration: 'Verify county sheriff/tax commissioner registration deadline and bring certified funds immediately on sale day.',
  },
  WA: {
    administrationTypes: 'Nonintervention Probate (Standard) vs. Intervention Probate',
    creditorClaimWindow: '4 months from publication of Notice to Creditors',
    typicalTimelineMonths: '4–7 months',
    smallEstateThreshold: '$100,000 personal property (Lack of Probate Affidavit for title)',
    homesteadNotes: 'Nonintervention status allows executor to convey title immediately without court confirmation.',
    courtSuffix: 'Superior Court — Probate Department',
    sheriffSchedule: 'Single-day County Sheriff real property auction conducted Friday morning at the county courthouse lobby.',
    sheriffRegistration: 'Check in with Sheriff Civil Process 30 minutes prior to sale with certified funds / cashier check.',
  },
  NC: {
    administrationTypes: 'General Administration vs. Limited Personal Representative',
    creditorClaimWindow: '3 months from first publication of Notice to Creditors',
    typicalTimelineMonths: '6–10 months',
    smallEstateThreshold: '$20,000 ($30,000 spouse)',
    homesteadNotes: 'Clerk of Superior Court serves as ex-officio Judge of Probate; 10-day upset bid rules apply on judicial sales.',
    courtSuffix: 'Superior Court — Estates Division',
    sheriffSchedule: 'Single-day courthouse auction followed by statutory 10-day upset bid period (5% or $750 min increase at Clerk office).',
    sheriffRegistration: 'Deliver 5% (or min $750) certified upset-bid deposit directly to Clerk of Superior Court.',
  },
  CO: {
    administrationTypes: 'Informal Probate vs. Formal Probate (Uniform Probate Code)',
    creditorClaimWindow: '4 months from first publication (or 1 year from death)',
    typicalTimelineMonths: '6–9 months',
    smallEstateThreshold: '$82,000 personal property',
    homesteadNotes: 'Beneficiary deeds and informal registrar appointments streamline real estate conveyances.',
    courtSuffix: 'District Court — Probate Division',
    sheriffSchedule: 'Single-day weekly Public Trustee / County Sheriff sale held on designated weekday morning via county portal.',
    sheriffRegistration: 'Register via County Public Trustee / GovEase / Realauction portal before sale cutoff.',
  },
};

export function getCountyPortalDirectory(location: {
  city: string;
  state: string;
  county: string;
  zip?: string;
  apn?: string;
}): CountyResource {
  const stateCode = (location.state || 'US').toUpperCase();
  const countyClean = (location.county || location.city || 'County').replace(/\s+County$/i, '').trim();
  const countySlug = countyClean.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const stateRule = STATE_PROBATE_RULES[stateCode] ?? {
    administrationTypes: 'Independent / Informal Administration vs. Supervised Court Administration',
    creditorClaimWindow: '3–6 months following statutory Notice to Creditors publication',
    typicalTimelineMonths: '6–10 months',
    smallEstateThreshold: 'Varies by state statute ($25,000–$100,000)',
    homesteadNotes: 'Verify Letters Testamentary / Letters of Administration power-of-sale clause with title company.',
    courtSuffix: 'County Probate & Surrogate Court',
    sheriffSchedule:
      'County Sheriff & judicial real estate sales occur on a single scheduled sale date and time per state statute (never month-long open bidding).',
    sheriffRegistration:
      'Confirm county-specific bidder enrollment & certified deposit deadline directly on the County Sheriff Civil Process / Auction portal prior to sale day.',
  };

  const portalHint = stateRule.portalDomainHint?.(countySlug);
  const sheriffPortalUrl =
    portalHint?.portalUrl ||
    `https://duckduckgo.com/?q=${encodeURIComponent(`${location.county} ${stateCode} Sheriff Sale real estate auction schedule`)}`;
  const sheriffRegUrl =
    portalHint?.registrationUrl ||
    `https://duckduckgo.com/?q=${encodeURIComponent(`${location.county} ${stateCode} Sheriff sale bidder registration`)}`;

  return {
    state: stateCode,
    county: location.county || `${location.city} County`,
    probateCourtClerk: {
      officeName: `${location.county || countyClean} ${stateRule.courtSuffix}`,
      phone: `Official ${countyClean} Clerk Directory`,
      address: `${location.county || countyClean} Courthouse, ${location.city}, ${stateCode}`,
      portalUrl: `https://duckduckgo.com/?q=${encodeURIComponent(`${location.county} ${stateCode} Probate Court Clerk docket search`)}`,
      filingFeeEstimate: 'Check county clerk schedule ($150–$400 typical)',
    },
    taxAssessor: {
      officeName: `${location.county || countyClean} Tax Assessor / Auditor`,
      phone: `Official ${countyClean} Assessor Office`,
      portalUrl: `https://duckduckgo.com/?q=${encodeURIComponent(`${location.county} ${stateCode} Tax Assessor parcel lookup ${location.apn || ''}`.trim())}`,
      millageSummary: `Public parcel tax & deed history search for ${location.county || location.city}, ${stateCode}`,
    },
    sheriffSale: {
      officeName: portalHint?.portalLabel || `${location.county || countyClean} Sheriff Civil / Real Estate Sales`,
      portalUrl: sheriffPortalUrl,
      registrationUrl: sheriffRegUrl,
      statutorySchedule: stateRule.sheriffSchedule,
      typicalSaleDuration: 'Single-Day Scheduled Auction',
      registrationRequirement: stateRule.sheriffRegistration,
    },
    stateProbateRules: {
      administrationTypes: stateRule.administrationTypes,
      creditorClaimWindow: stateRule.creditorClaimWindow,
      typicalTimelineMonths: stateRule.typicalTimelineMonths,
      smallEstateThreshold: stateRule.smallEstateThreshold,
      homesteadNotes: stateRule.homesteadNotes,
    },
    countyMarketMetrics: {
      medianDaysOnMarket: 0,
      medianSalePrice: 0,
      yoyAppreciationPct: 0,
      investorSharePct: 0,
    },
    localForms: [
      {
        title: `${stateCode} Letters Testamentary / Authority Verification Checklist`,
        formCode: `${stateCode}-PR-101`,
        description: `Verify whether Personal Representative holds Independent Power of Sale under ${location.county} Probate Court authority.`,
      },
      {
        title: `${location.county} As-Is Probate Real Estate Purchase Agreement`,
        formCode: `${countySlug.toUpperCase().slice(0, 6) || 'US'}-PSA`,
        description: `Contract template incorporating ${stateCode} statutory disclosures and probate court contingency language.`,
      },
    ],
  };
}

export function getCountyResourcesForProperty(property: PropertyRecord): CountyResource {
  const base = getCountyPortalDirectory({
    city: property.city,
    state: property.state,
    county: property.county,
    zip: property.zip,
    apn: property.apn,
  });

  if (property.assessorData.assessedValue > 0 || property.assessorData.annualTaxes > 0) {
    base.taxAssessor.millageSummary = `Assessed at $${property.assessorData.assessedValue.toLocaleString()} · Annual Taxes $${property.assessorData.annualTaxes.toLocaleString()} (${property.assessorData.taxYear})`;
  }
  return base;
}

export function buildLocalizedLoiTemplate(property: PropertyRecord, offerPrice: number, earnestMoney = 2500, closingDays = 21): string {
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return `LETTER OF INTENT TO PURCHASE REAL ESTATE (PROBATE ESTATE)

Date: ${today}
To: ${property.executorName || 'Personal Representative'}, Personal Representative / Executor of ${property.decedentName || 'Estate'}
Probate Case Reference: ${property.courtName || `${property.county} Probate Court`} — Case #${property.probateCaseNumber || 'TBD'}
Subject Property: ${property.address}, ${property.city}, ${property.state} ${property.zip}
County Assessor APN: ${property.apn || 'Verify Parcel ID'} (${property.county})

1. PURCHASE PRICE & TERMS
Buyer proposes an all-cash purchase price of $${offerPrice.toLocaleString()} USD, payable via wire transfer at closing, with no financing or appraisal contingencies.

2. CONDITION OF PROPERTY (AS-IS)
Property shall be conveyed in strict "As-Is, Where-Is" condition. Seller/Estate is not required to perform any repairs, cleanout, or debris removal prior to closing.

3. EARNEST MONEY & TITLE
Buyer will deposit $${earnestMoney.toLocaleString()} earnest money with a licensed ${property.state} title and escrow company within 3 business days of mutual execution.

4. CLOSING TIMELINE & PROBATE CONTINGENCY
Closing to occur within ${closingDays} calendar days, or immediately upon issuance of Court Order / Letters Testamentary confirming Personal Representative authority in ${property.county}, ${property.state}.

5. CLOSING COSTS
Buyer agrees to pay standard title policy premiums and escrow settlement fees so the Estate nets the stated proceeds (subject only to prorated property taxes and existing liens of record).

Submitted Respectfully,
Buyer / Acquisition Partner`;
}
