// ── Billing plans and the limits the API enforces for each ──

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
  AI_QUERIES_PER_MONTH = 'ai_queries_per_month',
  GUEST_ACCESS = 'guest_access',
  AUDIT_LOG = 'audit_log',
}

type FeatureValue = number | boolean;

export const PLAN_LIMITS: Record<Plan, Record<Feature, FeatureValue>> = {
  [Plan.FREE]: {
    [Feature.MAX_MEMBERS]: 5,
    [Feature.MAX_PROJECTS]: 3,
    [Feature.MAX_BOARDS_PER_PROJECT]: 3,
    [Feature.AI_QUERIES_PER_MONTH]: 50,
    [Feature.GUEST_ACCESS]: false,
    [Feature.AUDIT_LOG]: false,
  },
  [Plan.PRO]: {
    [Feature.MAX_MEMBERS]: 25,
    [Feature.MAX_PROJECTS]: 20,
    [Feature.MAX_BOARDS_PER_PROJECT]: 10,
    [Feature.AI_QUERIES_PER_MONTH]: 500,
    [Feature.GUEST_ACCESS]: true,
    [Feature.AUDIT_LOG]: true,
  },
  [Plan.BUSINESS]: {
    [Feature.MAX_MEMBERS]: 100,
    [Feature.MAX_PROJECTS]: 100,
    [Feature.MAX_BOARDS_PER_PROJECT]: 50,
    [Feature.AI_QUERIES_PER_MONTH]: 5_000,
    [Feature.GUEST_ACCESS]: true,
    [Feature.AUDIT_LOG]: true,
  },
  [Plan.ENTERPRISE]: {
    [Feature.MAX_MEMBERS]: Infinity,
    [Feature.MAX_PROJECTS]: Infinity,
    [Feature.MAX_BOARDS_PER_PROJECT]: Infinity,
    [Feature.AI_QUERIES_PER_MONTH]: Infinity,
    [Feature.GUEST_ACCESS]: true,
    [Feature.AUDIT_LOG]: true,
  },
};

export interface PlanInfo {
  id: Plan;
  name: string;
  /** US dollars per user per month. Null means the plan is not sold online. */
  price: number | null;
}

export const PLANS: PlanInfo[] = [
  { id: Plan.FREE, name: 'Free', price: 0 },
  { id: Plan.PRO, name: 'Pro', price: 12 },
  { id: Plan.BUSINESS, name: 'Business', price: 24 },
  { id: Plan.ENTERPRISE, name: 'Enterprise', price: null },
];

export interface EntitlementResult {
  allowed: boolean;
  reason?: string;
}

/** `currentUsage` is the count before the action that is being checked. */
export function checkEntitlement(
  plan: Plan,
  feature: Feature,
  currentUsage = 0,
): EntitlementResult {
  const limit = PLAN_LIMITS[plan]?.[feature];
  const name = feature.replaceAll('_', ' ');

  if (limit === undefined) return { allowed: false, reason: `Unknown plan or feature: ${plan}` };
  if (limit === false) return { allowed: false, reason: `${name} is not part of the ${plan} plan` };
  if (typeof limit === 'number' && currentUsage >= limit) {
    return { allowed: false, reason: `${name} limit of the ${plan} plan reached (${limit})` };
  }
  return { allowed: true };
}
