import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import Stripe from 'stripe';
import crypto from 'crypto';
import { getTestPrisma, getTestRedis } from '../setup';
import {
  createTestUser,
  createTestWorkspace,
  cleanupAll,
  TestUser,
  TestWorkspace,
} from '../helpers';

// ---------------------------------------------------------------------------
// Stripe Webhook Test Utilities
// ---------------------------------------------------------------------------

const WEBHOOK_SECRET = 'whsec_test_secret_for_testing_only';

/**
 * Generates a valid Stripe webhook signature for a payload.
 */
function generateStripeSignature(payload: string, secret: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${payload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

/**
 * Creates a mock Stripe event object.
 */
function createMockStripeEvent(
  type: string,
  data: Record<string, unknown>,
  eventId?: string,
): Stripe.Event {
  return {
    id: eventId || `evt_test_${crypto.randomUUID().replace(/-/g, '')}`,
    object: 'event',
    api_version: '2024-12-18',
    created: Math.floor(Date.now() / 1000),
    type,
    data: {
      object: data,
      previous_attributes: {},
    },
    livemode: false,
    pending_webhooks: 0,
    request: {
      id: `req_test_${crypto.randomUUID().slice(0, 8)}`,
      idempotency_key: null,
    },
  } as unknown as Stripe.Event;
}

/**
 * Creates a mock Stripe subscription object.
 */
function createMockSubscription(
  overrides: Partial<{
    id: string;
    customer: string;
    status: string;
    priceId: string;
    quantity: number;
    cancelAtPeriodEnd: boolean;
  }> = {},
): Record<string, unknown> {
  return {
    id: overrides.id || `sub_test_${crypto.randomUUID().slice(0, 12)}`,
    object: 'subscription',
    customer: overrides.customer || `cus_test_${crypto.randomUUID().slice(0, 12)}`,
    status: overrides.status || 'active',
    current_period_start: Math.floor(Date.now() / 1000),
    current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
    cancel_at_period_end: overrides.cancelAtPeriodEnd || false,
    items: {
      data: [
        {
          price: { id: overrides.priceId || 'price_pro_monthly' },
          quantity: overrides.quantity || 1,
        },
      ],
    },
    metadata: {},
  };
}

// ---------------------------------------------------------------------------
// Billing Webhook Processing (simplified service for testing)
// ---------------------------------------------------------------------------

interface BillingService {
  processWebhookEvent(event: Stripe.Event): Promise<void>;
}

function createBillingService(prisma: PrismaClient): BillingService {
  const mapPlan = (priceId: string): string => {
    const planMap: Record<string, string> = {
      price_free: 'free',
      price_pro_monthly: 'pro',
      price_business_monthly: 'business',
      price_enterprise: 'enterprise',
    };
    return planMap[priceId] || 'free';
  };

  const mapStatus = (stripeStatus: string): string => {
    const statusMap: Record<string, string> = {
      trialing: 'trialing',
      active: 'active',
      past_due: 'past_due',
      canceled: 'canceled',
      paused: 'paused',
    };
    return statusMap[stripeStatus] || 'active';
  };

  return {
    async processWebhookEvent(event: Stripe.Event): Promise<void> {
      // Idempotency check
      const existing = await prisma.stripeEvent.findUnique({
        where: { eventId: event.id },
      });

      if (existing) {
        return; // Duplicate, skip
      }

      await prisma.$transaction(async (tx) => {
        // Record event for idempotency
        await tx.stripeEvent.create({
          data: {
            eventId: event.id,
            eventType: event.type,
            payload: event.data as any,
          },
        });

        const eventData = event.data.object as Record<string, any>;

        switch (event.type) {
          case 'customer.subscription.created':
          case 'customer.subscription.updated': {
            const customerId = eventData.customer as string;
            const subscription = await tx.subscription.findFirst({
              where: { stripeCustomerId: customerId },
            });

            if (!subscription) return;

            const priceId = eventData.items?.data?.[0]?.price?.id || 'price_free';
            const plan = mapPlan(priceId);
            const status = mapStatus(eventData.status as string);

            await tx.subscription.update({
              where: { id: subscription.id },
              data: {
                stripeSubscriptionId: eventData.id as string,
                plan,
                status,
                seatCount: eventData.items?.data?.[0]?.quantity ?? 1,
                currentPeriodStart: new Date((eventData.current_period_start as number) * 1000),
                currentPeriodEnd: new Date((eventData.current_period_end as number) * 1000),
                cancelAtPeriodEnd: eventData.cancel_at_period_end as boolean,
                updatedAt: new Date(),
              },
            });

            // Update entitlements
            const limits: Record<string, { tasks: number; members: number; ai: number; storage: number }> = {
              free: { tasks: 100, members: 3, ai: 10, storage: 104857600 },
              pro: { tasks: 10000, members: 25, ai: 500, storage: 10737418240 },
              business: { tasks: 999999, members: 100, ai: 5000, storage: 107374182400 },
              enterprise: { tasks: 999999, members: 999999, ai: 999999, storage: 1099511627776 },
            };

            const planLimits = limits[plan] || limits.free;

            await tx.entitlement.upsert({
              where: { workspaceId: subscription.workspaceId },
              create: {
                workspaceId: subscription.workspaceId,
                plan,
                taskLimit: planLimits.tasks,
                memberLimit: planLimits.members,
                aiQueryLimit: planLimits.ai,
                storageLimitBytes: planLimits.storage,
              },
              update: {
                plan,
                taskLimit: planLimits.tasks,
                memberLimit: planLimits.members,
                aiQueryLimit: planLimits.ai,
                storageLimitBytes: planLimits.storage,
                updatedAt: new Date(),
              },
            });

            break;
          }

          case 'customer.subscription.deleted': {
            const customerId = eventData.customer as string;
            const subscription = await tx.subscription.findFirst({
              where: { stripeCustomerId: customerId },
            });

            if (!subscription) return;

            await tx.subscription.update({
              where: { id: subscription.id },
              data: {
                status: 'canceled',
                updatedAt: new Date(),
              },
            });

            break;
          }

          case 'invoice.payment_failed': {
            const customerId = eventData.customer as string;
            const subscription = await tx.subscription.findFirst({
              where: { stripeCustomerId: customerId },
            });

            if (!subscription) return;

            await tx.subscription.update({
              where: { id: subscription.id },
              data: {
                status: 'past_due',
                updatedAt: new Date(),
              },
            });

            break;
          }
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Billing Webhook Processing', () => {
  let prisma: PrismaClient;
  let billingService: BillingService;
  let user: TestUser;
  let workspace: TestWorkspace;
  let stripeCustomerId: string;

  beforeAll(async () => {
    prisma = getTestPrisma();
    billingService = createBillingService(prisma);
  });

  beforeEach(async () => {
    await cleanupAll();

    user = await createTestUser({ email: 'billing@acme.com', name: 'Billing Admin' });
    workspace = await createTestWorkspace(user.id, { name: 'Billing Test Corp', slug: 'billing-test' });

    // Get the Stripe customer ID created by the workspace factory
    const subscription = await prisma.subscription.findUnique({
      where: { workspaceId: workspace.id },
    });
    stripeCustomerId = subscription!.stripeCustomerId;
  });

  afterAll(async () => {
    await cleanupAll();
  });

  // ---------------------------------------------------------------------------
  // Stripe Signature Verification
  // ---------------------------------------------------------------------------

  describe('Stripe signature verification', () => {
    it('should generate a valid signature that matches Stripe format', () => {
      const payload = JSON.stringify({ id: 'evt_test', type: 'test' });
      const signature = generateStripeSignature(payload, WEBHOOK_SECRET);

      expect(signature).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);
    });

    it('should produce different signatures for different payloads', () => {
      const sig1 = generateStripeSignature('payload-1', WEBHOOK_SECRET);
      const sig2 = generateStripeSignature('payload-2', WEBHOOK_SECRET);

      const hash1 = sig1.split('v1=')[1];
      const hash2 = sig2.split('v1=')[1];

      expect(hash1).not.toBe(hash2);
    });

    it('should produce different signatures for different secrets', () => {
      const payload = 'same-payload';
      const sig1 = generateStripeSignature(payload, 'secret-1');
      const sig2 = generateStripeSignature(payload, 'secret-2');

      const hash1 = sig1.split('v1=')[1];
      const hash2 = sig2.split('v1=')[1];

      expect(hash1).not.toBe(hash2);
    });
  });

  // ---------------------------------------------------------------------------
  // Idempotency
  // ---------------------------------------------------------------------------

  describe('Idempotency', () => {
    it('should process a new event successfully', async () => {
      const mockSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
        quantity: 10,
      });

      const event = createMockStripeEvent('customer.subscription.updated', mockSub);

      await billingService.processWebhookEvent(event);

      // Verify event was recorded
      const recorded = await prisma.stripeEvent.findUnique({
        where: { eventId: event.id },
      });
      expect(recorded).not.toBeNull();
      expect(recorded?.eventType).toBe('customer.subscription.updated');
    });

    it('should reject duplicate events (same event_id processed twice)', async () => {
      const eventId = 'evt_duplicate_test_001';
      const mockSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
        quantity: 5,
      });

      const event = createMockStripeEvent('customer.subscription.updated', mockSub, eventId);

      // Process first time
      await billingService.processWebhookEvent(event);

      const subAfterFirst = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });
      expect(subAfterFirst?.plan).toBe('pro');
      expect(subAfterFirst?.seatCount).toBe(5);

      // Modify the event data (simulating a different state) but keep the same event ID
      const modifiedSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_business_monthly',
        quantity: 50,
      });
      const duplicateEvent = createMockStripeEvent('customer.subscription.updated', modifiedSub, eventId);

      // Process second time with same event_id
      await billingService.processWebhookEvent(duplicateEvent);

      // Subscription should still reflect the FIRST event, not the duplicate
      const subAfterDuplicate = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });
      expect(subAfterDuplicate?.plan).toBe('pro');
      expect(subAfterDuplicate?.seatCount).toBe(5);
    });

    it('should process different events with different event_ids independently', async () => {
      const mockSub1 = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
      });
      const event1 = createMockStripeEvent('customer.subscription.updated', mockSub1);

      const mockSub2 = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_business_monthly',
      });
      const event2 = createMockStripeEvent('customer.subscription.updated', mockSub2);

      await billingService.processWebhookEvent(event1);
      await billingService.processWebhookEvent(event2);

      // Both events should be recorded
      const events = await prisma.stripeEvent.findMany();
      expect(events).toHaveLength(2);

      // Subscription should reflect the latest event
      const sub = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });
      expect(sub?.plan).toBe('business');
    });
  });

  // ---------------------------------------------------------------------------
  // Subscription Lifecycle State Transitions
  // ---------------------------------------------------------------------------

  describe('Subscription lifecycle', () => {
    it('should transition from free to pro on subscription.created', async () => {
      const mockSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
        quantity: 10,
      });

      const event = createMockStripeEvent('customer.subscription.created', mockSub);
      await billingService.processWebhookEvent(event);

      const subscription = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });

      expect(subscription?.plan).toBe('pro');
      expect(subscription?.status).toBe('active');
      expect(subscription?.seatCount).toBe(10);
    });

    it('should update entitlements when plan changes', async () => {
      const mockSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
      });

      const event = createMockStripeEvent('customer.subscription.updated', mockSub);
      await billingService.processWebhookEvent(event);

      const entitlement = await prisma.entitlement.findUnique({
        where: { workspaceId: workspace.id },
      });

      expect(entitlement?.plan).toBe('pro');
      expect(entitlement?.taskLimit).toBe(10000);
      expect(entitlement?.memberLimit).toBe(25);
      expect(entitlement?.aiQueryLimit).toBe(500);
    });

    it('should transition to past_due on payment failure', async () => {
      // First, set to active/pro
      const activeSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
      });
      await billingService.processWebhookEvent(
        createMockStripeEvent('customer.subscription.updated', activeSub),
      );

      // Then, simulate payment failure
      const failedInvoice = {
        id: `in_test_${crypto.randomUUID().slice(0, 12)}`,
        object: 'invoice',
        customer: stripeCustomerId,
        status: 'open',
        amount_due: 1200,
      };
      const failEvent = createMockStripeEvent('invoice.payment_failed', failedInvoice);
      await billingService.processWebhookEvent(failEvent);

      const subscription = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });

      expect(subscription?.status).toBe('past_due');
    });

    it('should transition to canceled on subscription.deleted', async () => {
      // First, set to active/pro
      const activeSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
      });
      await billingService.processWebhookEvent(
        createMockStripeEvent('customer.subscription.updated', activeSub),
      );

      // Then, simulate cancellation
      const canceledSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'canceled',
      });
      const cancelEvent = createMockStripeEvent('customer.subscription.deleted', canceledSub);
      await billingService.processWebhookEvent(cancelEvent);

      const subscription = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });

      expect(subscription?.status).toBe('canceled');
    });

    it('should upgrade from pro to business', async () => {
      // Start with pro
      const proSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_pro_monthly',
        quantity: 10,
      });
      await billingService.processWebhookEvent(
        createMockStripeEvent('customer.subscription.updated', proSub),
      );

      // Upgrade to business
      const businessSub = createMockSubscription({
        customer: stripeCustomerId,
        status: 'active',
        priceId: 'price_business_monthly',
        quantity: 50,
      });
      await billingService.processWebhookEvent(
        createMockStripeEvent('customer.subscription.updated', businessSub),
      );

      const subscription = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
      });
      const entitlement = await prisma.entitlement.findUnique({
        where: { workspaceId: workspace.id },
      });

      expect(subscription?.plan).toBe('business');
      expect(subscription?.seatCount).toBe(50);
      expect(entitlement?.plan).toBe('business');
      expect(entitlement?.memberLimit).toBe(100);
      expect(entitlement?.aiQueryLimit).toBe(5000);
    });

    it('should handle events for unknown customers gracefully', async () => {
      const mockSub = createMockSubscription({
        customer: 'cus_nonexistent_customer',
        status: 'active',
        priceId: 'price_pro_monthly',
      });

      const event = createMockStripeEvent('customer.subscription.updated', mockSub);

      // Should not throw, just silently skip
      await expect(billingService.processWebhookEvent(event)).resolves.not.toThrow();

      // Event should still be recorded for idempotency
      const recorded = await prisma.stripeEvent.findUnique({
        where: { eventId: event.id },
      });
      expect(recorded).not.toBeNull();
    });
  });
});
