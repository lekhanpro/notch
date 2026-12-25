# ADR-003: Billing Integration via Stripe with Idempotent Webhooks

## Status

Accepted

> **What was built.** This record predates the code, and its samples are design sketches. Implemented on `customer.subscription.*` events. The entitlement cache and the reconciliation job are not.
> See [architecture.md](../architecture.md) for the current state.

## Context

Notch operates a subscription-based SaaS model with multiple pricing tiers. Billing must handle:

1. **Subscription lifecycle**: Trial, active, past due, canceled, paused states
2. **Plan tiers**: Free, Pro, Business, Enterprise with different feature limits
3. **Usage-based metering**: Task limits, storage quotas, AI query limits per billing period
4. **Self-service**: Customers manage their own subscriptions via Stripe Customer Portal
5. **Webhook reliability**: Stripe sends webhook events for billing state changes. These must be processed exactly once, even if Stripe retries delivery.

Key challenges:

- Stripe webhooks can be delivered out of order
- Stripe retries failed webhooks up to 3 times over 72 hours
- Network failures can cause duplicate deliveries
- Billing state must be eventually consistent with Stripe as the source of truth

## Decision

We adopt **Stripe** as the sole payment processor with the following architecture:

### Subscription Plans

| Plan       | Price       | Task Limit | Members | AI Queries/mo | Storage |
| ---------- | ----------- | ---------- | ------- | ------------- | ------- |
| Free       | $0          | 100        | 3       | 10            | 100 MB  |
| Pro        | $12/user/mo | 10,000     | 25      | 500           | 10 GB   |
| Business   | $24/user/mo | Unlimited  | 100     | 5,000         | 100 GB  |
| Enterprise | Custom      | Unlimited  | Unlimited | Unlimited   | 1 TB    |

### Billing State Machine

```
  +----------+     subscribe      +--------+
  |  TRIALING | ----------------> | ACTIVE |
  +----------+                    +--------+
       |                            |    |
       | trial_end (no payment)     |    | payment_failed
       |                            |    |
       v                            |    v
  +----------+                    +----------+
  | CANCELED |  <----- cancel --- | PAST_DUE |
  +----------+                    +----------+
       ^                            |
       |   grace_period_expired     |
       +----------------------------+
       |
       |   resubscribe
       v
  +--------+
  | ACTIVE |
  +--------+
```

### Database Schema

```sql
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id),
  stripe_customer_id TEXT NOT NULL UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro', 'business', 'enterprise')),
  status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'paused')),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  trial_end TIMESTAMPTZ,
  seat_count INTEGER NOT NULL DEFAULT 1,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_subscriptions_workspace ON subscriptions(workspace_id);
CREATE INDEX idx_subscriptions_stripe_customer ON subscriptions(stripe_customer_id);
CREATE INDEX idx_subscriptions_stripe_sub ON subscriptions(stripe_subscription_id);
```

### Entitlement Model

```sql
CREATE TABLE entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) UNIQUE,
  plan TEXT NOT NULL,
  task_limit INTEGER NOT NULL,
  member_limit INTEGER NOT NULL,
  ai_query_limit INTEGER NOT NULL,
  storage_limit_bytes BIGINT NOT NULL,
  features JSONB NOT NULL DEFAULT '{}',
  cached_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

### Webhook Processing

**Stripe Signature Verification:**

```typescript
// stripe-webhook.controller.ts
@Post('webhooks/stripe')
async handleStripeWebhook(
  @Req() req: RawBodyRequest<Request>,
  @Headers('stripe-signature') signature: string,
) {
  let event: Stripe.Event;

  try {
    event = this.stripe.webhooks.constructEvent(
      req.rawBody,
      signature,
      this.configService.get('STRIPE_WEBHOOK_SECRET'),
    );
  } catch (err) {
    this.logger.error('Stripe signature verification failed', { error: err.message });
    throw new BadRequestException('Invalid signature');
  }

  await this.billingService.processWebhookEvent(event);
  return { received: true };
}
```

**Idempotency via Event Deduplication:**

```sql
CREATE TABLE stripe_events (
  event_id TEXT PRIMARY KEY,           -- Stripe event ID (evt_xxx)
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT now(),
  payload JSONB NOT NULL
);
```

```typescript
// billing.service.ts
async processWebhookEvent(event: Stripe.Event): Promise<void> {
  // Idempotency check: reject duplicate events
  const existing = await this.prisma.stripeEvent.findUnique({
    where: { eventId: event.id },
  });

  if (existing) {
    this.logger.info('Duplicate Stripe event, skipping', { eventId: event.id });
    return;
  }

  // Process within a transaction for atomicity
  await this.prisma.$transaction(async (tx) => {
    // Record the event first (idempotency key)
    await tx.stripeEvent.create({
      data: {
        eventId: event.id,
        eventType: event.type,
        payload: event.data as any,
      },
    });

    // Route to handler based on event type
    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdate(tx, event);
        break;
      case 'customer.subscription.deleted':
        await this.handleSubscriptionCanceled(tx, event);
        break;
      case 'invoice.payment_succeeded':
        await this.handlePaymentSucceeded(tx, event);
        break;
      case 'invoice.payment_failed':
        await this.handlePaymentFailed(tx, event);
        break;
      default:
        this.logger.info('Unhandled Stripe event type', { type: event.type });
    }
  });

  // Invalidate entitlement cache after successful processing
  const customerId = this.extractCustomerId(event);
  if (customerId) {
    await this.invalidateEntitlementCache(customerId);
  }
}
```

**Subscription State Transition Handler:**

```typescript
private async handleSubscriptionUpdate(
  tx: PrismaTransactionClient,
  event: Stripe.Event,
): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const stripeCustomerId = subscription.customer as string;

  const workspace = await tx.subscription.findFirst({
    where: { stripeCustomerId },
  });

  if (!workspace) {
    this.logger.error('No workspace found for Stripe customer', { stripeCustomerId });
    return;
  }

  const plan = this.mapStripePriceToPlan(subscription.items.data[0]?.price.id);
  const status = this.mapStripeStatus(subscription.status);

  // Update subscription record
  await tx.subscription.update({
    where: { stripeCustomerId },
    data: {
      stripeSubscriptionId: subscription.id,
      plan,
      status,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      seatCount: subscription.items.data[0]?.quantity ?? 1,
      updatedAt: new Date(),
    },
  });

  // Update entitlements
  await this.syncEntitlements(tx, workspace.workspaceId, plan);

  // Audit log
  await tx.auditLog.create({
    data: {
      workspaceId: workspace.workspaceId,
      actorId: 'system:stripe-webhook',
      action: 'subscription.updated',
      resourceType: 'subscription',
      resourceId: subscription.id,
      afterState: { plan, status, seatCount: subscription.items.data[0]?.quantity },
      ipAddress: '0.0.0.0',
      requestId: event.id,
    },
  });
}
```

### Entitlement Caching

```typescript
// entitlement.service.ts
private readonly CACHE_TTL = 300; // 5 minutes

async getEntitlements(workspaceId: string): Promise<Entitlements> {
  const cacheKey = `notch:${workspaceId}:entitlements`;

  // Check cache first
  const cached = await this.redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  // Cache miss: load from database
  const entitlement = await this.prisma.entitlement.findUnique({
    where: { workspaceId },
  });

  if (!entitlement) {
    return FREE_TIER_DEFAULTS;
  }

  const result: Entitlements = {
    plan: entitlement.plan,
    taskLimit: entitlement.taskLimit,
    memberLimit: entitlement.memberLimit,
    aiQueryLimit: entitlement.aiQueryLimit,
    storageLimitBytes: entitlement.storageLimitBytes,
    features: entitlement.features as FeatureFlags,
  };

  await this.redis.set(cacheKey, JSON.stringify(result), 'EX', this.CACHE_TTL);
  return result;
}

async invalidateEntitlementCache(stripeCustomerId: string): Promise<void> {
  const subscription = await this.prisma.subscription.findFirst({
    where: { stripeCustomerId },
    select: { workspaceId: true },
  });

  if (subscription) {
    await this.redis.del(`notch:${subscription.workspaceId}:entitlements`);
  }
}
```

### Entitlement Enforcement Guard

```typescript
// entitlement.guard.ts
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(
    private readonly entitlementService: EntitlementService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.get<EntitlementRequirement>(
      'entitlement',
      context.getHandler(),
    );

    if (!requirement) return true;

    const request = context.switchToHttp().getRequest();
    const workspaceId = request.tenantId;
    const entitlements = await this.entitlementService.getEntitlements(workspaceId);

    switch (requirement.type) {
      case 'task_limit': {
        const currentCount = await this.entitlementService.getCurrentTaskCount(workspaceId);
        if (currentCount >= entitlements.taskLimit) {
          throw new ForbiddenException(
            `Task limit reached (${entitlements.taskLimit}). Upgrade your plan.`,
          );
        }
        return true;
      }
      case 'feature': {
        if (!entitlements.features[requirement.feature]) {
          throw new ForbiddenException(
            `Feature "${requirement.feature}" requires a higher plan.`,
          );
        }
        return true;
      }
      default:
        return true;
    }
  }
}
```

### Checkout Session Creation

```typescript
// billing.controller.ts
@Post('billing/checkout')
@UseGuards(AuthGuard, RbacGuard)
@Roles('owner', 'admin')
async createCheckoutSession(
  @Body() dto: CreateCheckoutDto,
  @Req() req: AuthenticatedRequest,
) {
  const subscription = await this.prisma.subscription.findUnique({
    where: { workspaceId: req.tenantId },
  });

  const session = await this.stripe.checkout.sessions.create({
    customer: subscription.stripeCustomerId,
    mode: 'subscription',
    line_items: [{
      price: this.getPriceId(dto.plan),
      quantity: dto.seatCount,
    }],
    success_url: `${this.configService.get('APP_URL')}/settings/billing?success=true`,
    cancel_url: `${this.configService.get('APP_URL')}/settings/billing?canceled=true`,
    subscription_data: {
      metadata: {
        workspaceId: req.tenantId,
      },
    },
  });

  return { checkoutUrl: session.url };
}
```

## Consequences

### Positive

- **Idempotent webhook processing**: Duplicate Stripe events are safely rejected via the `stripe_events` table, preventing double billing state changes.
- **Signature verification**: Every webhook is cryptographically verified, preventing forged events.
- **Cached entitlements**: 5-minute Redis cache reduces database load for entitlement checks on every API request.
- **Immediate cache invalidation**: Stripe webhook processing invalidates the cache, ensuring entitlement changes propagate within seconds.
- **Self-service billing**: Stripe Customer Portal handles payment method updates, invoice history, and plan changes without custom UI.
- **Explicit state machine**: Subscription status transitions are well-defined and enforced at the database level via CHECK constraints.

### Negative

- **Stripe vendor lock-in**: Deeply integrating with Stripe's API, webhooks, and Customer Portal makes switching payment processors expensive. Mitigated by abstracting billing behind a service interface.
- **Eventual consistency**: Entitlements may be stale for up to 5 minutes (cache TTL). This is acceptable for task limits but could cause brief over-provisioning.
- **Webhook ordering**: Stripe does not guarantee webhook delivery order. The handler must be tolerant of out-of-order events by always reading the latest state from the Stripe event payload, not applying deltas.

### Risks

- **Risk: Webhook endpoint goes down for extended period.** Mitigation: Stripe retries for 72 hours. Additionally, a daily reconciliation job compares Stripe subscription state with local database state and fixes drift.
- **Risk: Race condition between webhook and user action.** Mitigation: Database transactions with SELECT FOR UPDATE on the subscription row during webhook processing.
- **Risk: Stripe API rate limits during high-volume operations.** Mitigation: Bulk operations use Stripe's batch APIs. Checkout sessions are created on-demand, not pre-created.

## Implementation Notes

### Webhook Events to Handle

| Event Type                         | Action                                   |
| ---------------------------------- | ---------------------------------------- |
| `customer.subscription.created`    | Create/update local subscription record  |
| `customer.subscription.updated`    | Update plan, status, period dates        |
| `customer.subscription.deleted`    | Mark subscription as canceled            |
| `invoice.payment_succeeded`        | Confirm payment, reset past_due if any   |
| `invoice.payment_failed`           | Mark as past_due, send notification      |
| `customer.subscription.trial_will_end` | Send trial ending notification (3 days) |

### Daily Reconciliation Job

```typescript
// reconciliation.job.ts (BullMQ)
async reconcileSubscriptions(): Promise<void> {
  const localSubscriptions = await this.prisma.subscription.findMany({
    where: { status: { not: 'canceled' } },
  });

  for (const local of localSubscriptions) {
    if (!local.stripeSubscriptionId) continue;

    const stripe = await this.stripe.subscriptions.retrieve(local.stripeSubscriptionId);
    const stripeStatus = this.mapStripeStatus(stripe.status);

    if (local.status !== stripeStatus || local.plan !== this.mapPlan(stripe)) {
      this.logger.warn('Subscription drift detected', {
        workspaceId: local.workspaceId,
        localStatus: local.status,
        stripeStatus,
      });

      await this.prisma.subscription.update({
        where: { id: local.id },
        data: {
          status: stripeStatus,
          plan: this.mapPlan(stripe),
          updatedAt: new Date(),
        },
      });

      await this.entitlementService.invalidateEntitlementCache(local.stripeCustomerId);
    }
  }
}
```

### Testing Strategy

1. **Unit tests**: Mock Stripe SDK, verify handler logic for each event type
2. **Integration tests**: Use Stripe test mode with test clock for subscription lifecycle
3. **Idempotency tests**: Send the same event ID twice, verify no duplicate processing
4. **Signature tests**: Send webhook with invalid/missing signature, verify rejection
