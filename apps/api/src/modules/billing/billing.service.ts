import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Plan } from '@notch/shared/entitlements';
import Stripe from 'stripe';
import type { Tenant } from '../../common/access/access.decorators';
import { env } from '../../common/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { countAiQueriesThisMonth } from './entitlements';

const TRIAL_DAYS = 14;

const PRICES: Partial<Record<Plan, string>> = {
  [Plan.PRO]: env.stripeProPriceId,
  [Plan.BUSINESS]: env.stripeBusinessPriceId,
};

/** Statuses in which the customer gets what they pay for. past_due is Stripe's retry period. */
const ENTITLED = new Set<string>(['active', 'trialing', 'past_due']);

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly stripe = env.stripeSecretKey ? new Stripe(env.stripeSecretKey) : null;

  constructor(private readonly prisma: PrismaService) {}

  overview({ workspaceId }: Tenant) {
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const { plan } = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      const billing = await tx.billingCustomer.findUnique({ where: { workspaceId } });
      return {
        configured: this.stripe !== null,
        plan,
        status: billing?.status ?? 'active',
        currentPeriodEnd: billing?.currentPeriodEnd ?? null,
        hasSubscription: !!billing?.stripeSubscriptionId && billing.status !== 'canceled',
        usage: {
          members: await tx.workspaceMember.count({ where: { workspaceId } }),
          projects: await tx.project.count({ where: { workspaceId, deletedAt: null } }),
          aiQueriesThisMonth: await countAiQueriesThisMonth(tx, workspaceId),
        },
      };
    });
  }

  /** Starts a Stripe Checkout for a first subscription and returns its URL. */
  async checkout(tenant: Tenant, plan: Plan): Promise<{ url: string }> {
    const { workspaceId } = tenant;
    const stripe = this.requireStripe();
    const price = PRICES[plan];
    if (!price) throw notConfigured();

    const { slug, billing, members } = await this.prisma.withTenant(workspaceId, async (tx) => ({
      slug: (await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } })).slug,
      billing: await tx.billingCustomer.findUnique({ where: { workspaceId } }),
      members: await tx.workspaceMember.count({ where: { workspaceId } }),
    }));
    if (billing?.stripeSubscriptionId && billing.status !== 'canceled') {
      throw new ConflictException({
        code: 'ALREADY_SUBSCRIBED',
        message: 'Change the plan in the customer portal',
      });
    }

    let customer = billing?.stripeCustomerId;
    if (!customer) {
      // The key makes parallel requests get the same customer.
      const created = await stripe.customers.create(
        { metadata: { workspaceId } },
        { idempotencyKey: `customer-${workspaceId}` },
      );
      customer = created.id;
      // Webhooks find the workspace through this row, so it exists before the checkout does.
      const stripeCustomerId = customer;
      await this.prisma.withTenant(workspaceId, (tx) =>
        tx.billingCustomer.createMany({
          data: [{ workspaceId, stripeCustomerId }],
          skipDuplicates: true,
        }),
      );
    }

    const back = `${env.appUrl}/${slug}/settings/billing`;
    const session = await stripe.checkout.sessions.create({
      customer,
      mode: 'subscription',
      line_items: [{ price, quantity: members }],
      success_url: `${back}?checkout=success`,
      cancel_url: back,
      // One trial per workspace, not one per checkout.
      subscription_data: billing?.stripeSubscriptionId ? {} : { trial_period_days: TRIAL_DAYS },
    });
    if (!session.url) throw new Error('Stripe returned a checkout session without a URL');
    return { url: session.url };
  }

  /** Opens the Stripe customer portal: payment method, invoices, plan and cancellation. */
  async portal({ workspaceId }: Tenant): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const { slug, billing } = await this.prisma.withTenant(workspaceId, async (tx) => ({
      slug: (await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } })).slug,
      billing: await tx.billingCustomer.findUnique({ where: { workspaceId } }),
    }));
    if (!billing) throw new NotFoundException('This workspace has no billing account yet');
    const session = await stripe.billingPortal.sessions.create({
      customer: billing.stripeCustomerId,
      return_url: `${env.appUrl}/${slug}/settings/billing`,
    });
    return { url: session.url };
  }

  /** Checks the signature over the raw body. Throws if it does not match. */
  verifyEvent(rawBody: Buffer, signature: string): Stripe.Event {
    if (!env.stripeWebhookSecret) throw notConfigured();
    return this.requireStripe().webhooks.constructEvent(
      rawBody,
      signature,
      env.stripeWebhookSecret,
    );
  }

  /**
   * Applies a verified event at most once. The event id is recorded in the same
   * transaction as its effect, so a failure leaves neither and Stripe's retry works.
   */
  async handleEvent(event: Stripe.Event): Promise<void> {
    if (
      event.type !== 'customer.subscription.created' &&
      event.type !== 'customer.subscription.updated' &&
      event.type !== 'customer.subscription.deleted'
    ) {
      return;
    }
    const subscription = event.data.object;
    const customerId =
      typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
    const known = await this.prisma.withStripeCustomer(customerId, (tx) =>
      tx.billingCustomer.findUnique({ where: { stripeCustomerId: customerId } }),
    );
    if (!known) {
      this.logger.warn(`Ignored ${event.type}: customer belongs to no workspace`);
      return;
    }

    const { workspaceId } = known;
    const eventAt = new Date(event.created * 1000);
    await this.prisma.withTenant(workspaceId, async (tx) => {
      const { count } = await tx.processedWebhookEvent.createMany({
        data: [{ stripeEventId: event.id, eventType: event.type }],
        skipDuplicates: true,
      });
      if (count === 0) return;

      // Events for one workspace are applied one after the other.
      await tx.$queryRaw`SELECT id FROM workspaces WHERE id = ${workspaceId}::uuid FOR UPDATE`;
      const billing = await tx.billingCustomer.findUniqueOrThrow({ where: { workspaceId } });
      if (isStale(event, billing)) return;

      const item = subscription.items.data[0];
      const entitled = ENTITLED.has(subscription.status);
      const plan = entitled ? planOf(item?.price.id) : Plan.FREE;
      await tx.billingCustomer.update({
        where: { workspaceId },
        data: {
          stripeSubscriptionId: subscription.id,
          plan,
          status: subscription.status,
          lastEventAt: eventAt,
          trialEndsAt: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
          currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : null,
        },
      });
      await tx.workspace.update({ where: { id: workspaceId }, data: { plan } });
    });
  }

  private requireStripe(): Stripe {
    if (!this.stripe) throw notConfigured();
    return this.stripe;
  }
}

/** Stripe does not deliver events in order. */
function isStale(
  event: Stripe.Event & { data: { object: { id: string } } },
  billing: { lastEventAt: Date | null; stripeSubscriptionId: string | null; status: string },
): boolean {
  const { lastEventAt } = billing;
  if (!lastEventAt) return false;
  const age = event.created * 1000 - lastEventAt.getTime();
  // "created" and "updated" often share a second; "created" always comes first.
  if (age < 0 || (age === 0 && event.type === 'customer.subscription.created')) return true;
  // The end of an old subscription must not touch the one that replaced it.
  return (
    event.type === 'customer.subscription.deleted' &&
    billing.stripeSubscriptionId !== event.data.object.id
  );
}

function planOf(priceId: string | undefined): Plan {
  const match = Object.entries(PRICES).find(([, price]) => price && price === priceId);
  // Failing makes Stripe retry, so nothing is lost once the price id is configured.
  if (!match) throw new Error(`No plan is configured for Stripe price ${priceId}`);
  return match[0] as Plan;
}

const notConfigured = () =>
  new ServiceUnavailableException({
    code: 'BILLING_NOT_CONFIGURED',
    message: 'Billing is not set up on this server',
  });
