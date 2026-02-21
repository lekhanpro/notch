// ── Billing Plans & Entitlements ──

export enum Plan {
  FREE = 'free',
  PRO = 'pro',
  BUSINESS = 'business',
  ENTERPRISE = 'enterprise',
}

export enum Feature {
  MAX_MEMBERS = 'max_members',
  MAX_PROJECTS = 'max_projects',
  MAX_BOARDS_PER_PROJECT = 'max_boards_per_project',
  MAX_STORAGE_MB = 'max_storage_mb',
  CUSTOM_ROLES = 'custom_roles',
  AUDIT_LOG = 'audit_log',
  AUDIT_EXPORT = 'audit_export',
  AI_QUERIES_PER_MONTH = 'ai_queries_per_month',
  SSO_OIDC = 'sso_oidc',
  SSO_SAML = 'sso_saml',
  IP_ALLOWLIST = 'ip_allowlist',
  DATA_EXPORT = 'data_export',
  PRIORITY_SUPPORT = 'priority_support',
  CUSTOM_FIELDS = 'custom_fields',
  AUTOMATION_RULES = 'automation_rules',
  GUEST_ACCESS = 'guest_access',
  ADVANCED_SEARCH = 'advanced_search',
  DEDICATED_DB = 'dedicated_db',
}

type FeatureValue = number | boolean;

export const PLAN_LIMITS: Record<Plan, Record<Feature, FeatureValue>> = {
  [Plan.FREE]: {
    [Feature.MAX_MEMBERS]: 5,
    [Feature.MAX_PROJECTS]: 3,
    [Feature.MAX_BOARDS_PER_PROJECT]: 3,
    [Feature.MAX_STORAGE_MB]: 100,
    [Feature.CUSTOM_ROLES]: false,
    [Feature.AUDIT_LOG]: false,
    [Feature.AUDIT_EXPORT]: false,
    [Feature.AI_QUERIES_PER_MONTH]: 50,
    [Feature.SSO_OIDC]: false,
    [Feature.SSO_SAML]: false,
    [Feature.IP_ALLOWLIST]: false,
    [Feature.DATA_EXPORT]: false,
    [Feature.PRIORITY_SUPPORT]: false,
    [Feature.CUSTOM_FIELDS]: false,
    [Feature.AUTOMATION_RULES]: false,
    [Feature.GUEST_ACCESS]: false,
    [Feature.ADVANCED_SEARCH]: false,
    [Feature.DEDICATED_DB]: false,
  },

  [Plan.PRO]: {
    [Feature.MAX_MEMBERS]: 25,
    [Feature.MAX_PROJECTS]: 20,
    [Feature.MAX_BOARDS_PER_PROJECT]: 10,
    [Feature.MAX_STORAGE_MB]: 5_000,
    [Feature.CUSTOM_ROLES]: false,
    [Feature.AUDIT_LOG]: true,
    [Feature.AUDIT_EXPORT]: false,
    [Feature.AI_QUERIES_PER_MONTH]: 500,
    [Feature.SSO_OIDC]: false,
    [Feature.SSO_SAML]: false,
    [Feature.IP_ALLOWLIST]: false,
    [Feature.DATA_EXPORT]: true,
    [Feature.PRIORITY_SUPPORT]: false,
    [Feature.CUSTOM_FIELDS]: true,
    [Feature.AUTOMATION_RULES]: true,
    [Feature.GUEST_ACCESS]: true,
    [Feature.ADVANCED_SEARCH]: true,
    [Feature.DEDICATED_DB]: false,
  },

  [Plan.BUSINESS]: {
    [Feature.MAX_MEMBERS]: 100,
    [Feature.MAX_PROJECTS]: 100,
    [Feature.MAX_BOARDS_PER_PROJECT]: 50,
    [Feature.MAX_STORAGE_MB]: 50_000,
    [Feature.CUSTOM_ROLES]: true,
    [Feature.AUDIT_LOG]: true,
    [Feature.AUDIT_EXPORT]: true,
    [Feature.AI_QUERIES_PER_MONTH]: 5_000,
    [Feature.SSO_OIDC]: true,
    [Feature.SSO_SAML]: false,
    [Feature.IP_ALLOWLIST]: false,
    [Feature.DATA_EXPORT]: true,
    [Feature.PRIORITY_SUPPORT]: true,
    [Feature.CUSTOM_FIELDS]: true,
    [Feature.AUTOMATION_RULES]: true,
    [Feature.GUEST_ACCESS]: true,
    [Feature.ADVANCED_SEARCH]: true,
    [Feature.DEDICATED_DB]: false,
  },

  [Plan.ENTERPRISE]: {
    [Feature.MAX_MEMBERS]: Infinity,
    [Feature.MAX_PROJECTS]: Infinity,
    [Feature.MAX_BOARDS_PER_PROJECT]: Infinity,
    [Feature.MAX_STORAGE_MB]: Infinity,
    [Feature.CUSTOM_ROLES]: true,
    [Feature.AUDIT_LOG]: true,
    [Feature.AUDIT_EXPORT]: true,
    [Feature.AI_QUERIES_PER_MONTH]: Infinity,
    [Feature.SSO_OIDC]: true,
    [Feature.SSO_SAML]: true,
    [Feature.IP_ALLOWLIST]: true,
    [Feature.DATA_EXPORT]: true,
    [Feature.PRIORITY_SUPPORT]: true,
    [Feature.CUSTOM_FIELDS]: true,
    [Feature.AUTOMATION_RULES]: true,
    [Feature.GUEST_ACCESS]: true,
    [Feature.ADVANCED_SEARCH]: true,
    [Feature.DEDICATED_DB]: true,
  },
};

export interface EntitlementResult {
  allowed: boolean;
  reason?: string;
  limit?: number;
  currentUsage?: number;
}

export function checkEntitlement(
  plan: Plan,
  feature: Feature,
  currentUsage?: number,
): EntitlementResult {
  const limit = PLAN_LIMITS[plan]?.[feature];

  if (limit === undefined) {
    return { allowed: false, reason: `Unknown feature: ${feature}` };
  }

  if (typeof limit === 'boolean') {
    return limit
      ? { allowed: true }
      : { allowed: false, reason: `${feature} is not available on the ${plan} plan` };
  }

  if (limit === Infinity) {
    return { allowed: true };
  }

  if (currentUsage !== undefined && currentUsage >= limit) {
    return {
      allowed: false,
      reason: `${feature} limit reached (${currentUsage}/${limit}) on the ${plan} plan`,
      limit,
      currentUsage,
    };
  }

  return { allowed: true, limit, currentUsage };
}

export function getPlanFeatures(plan: Plan): Record<Feature, FeatureValue> {
  return PLAN_LIMITS[plan];
}
