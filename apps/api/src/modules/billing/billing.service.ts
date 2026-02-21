import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import Stripe from 'stripe';
import { PrismaService } from '../../common/prisma/prisma.service';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-12-18.acacia',
});

const PLAN_PRICE_MAP: Record<string, string> = {
  pro: process.env.STRIPE_PRO_PRICE_ID || 'price_pro',
  business: process.env.STRIPE_BUSINESS_PRICE_ID || 'price_business',
  enterprise: process.env.STRIPE_ENTERPRISE_PRICE_ID || 'price_enterprise',
};

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async createCheckoutSession(workspaceId: string, userId: string): Promise<string> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { billingCustomer: true },
    });
    if (!workspace) throw new NotFoundException('Workspace not found');

    let customerId = workspace.billingCustomer?.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { workspaceId, userId },
      });
      customerId = customer.id;

      await this.prisma.billingCustomer.create({
        data: {
          workspaceId,
          stripeCustomerId: customerId,
          plan: 'free',
          status: 'active',
        },
      });
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: PLAN_PRICE_MAP['pro'], quantity: 1 }],
      success_url: `${process.env.APP_URL}/${workspace.slug}/settings/billing?success=true`,
      cancel_url: `${process.env.APP_URL}/${workspace.slug}/settings/billing?canceled=true`,
      metadata: { workspaceId },
      subscription_data: { trial_period_days: 14 },
    });

    return session.url!;
  }

  async createPortalSession(workspaceId: string): Promise<string> {
    const billing = await this.prisma.billingCustomer.findUnique({
      where: { workspaceId },
    });
    if (!billing) throw new NotFoundException('No billing customer found');

    const session = await stripe.billingPortal.sessions.create({
      customer: billing.stripeCustomerId,
      return_url: `${process.env.APP_URL}/settings/billing`,
    });

    return session.url;
  }

  async getPlans() {
    return [
      { id: 'free', name: 'Free', price: 0, interval: 'month', features: ['5 members', '3 projects', '100MB storage'] },
      { id: 'pro', name: 'Pro', price: 12, interval: 'month', features: ['25 members', '20 projects', '5GB storage', 'AI queries'] },
      { id: 'business', name: 'Business', price: 24, interval: 'month', features: ['100 members', 'Unlimited projects', '50GB storage', 'Custom roles', 'SSO'] },
      { id: 'enterprise', name: 'Enterprise', price: null, interval: 'month', features: ['Unlimited everything', 'SAML SSO', 'Dedicated DB', 'SLA'] },
    ];
  }

  async getSubscription(workspaceId: string) {
    const billing = await this.prisma.billingCustomer.findUnique({
      where: { workspaceId },
    });
    return billing ?? { plan: 'free', status: 'active' };
  }

  async getUsage(workspaceId: string) {
    const [memberCount, projectCount, taskCount] = await Promise.all([
      this.prisma.workspaceMember.count({ where: { workspaceId } }),
      this.prisma.project.count({ where: { workspaceId, deletedAt: null } }),
      this.prisma.task.count({ where: { workspaceId, deletedAt: null } }),
    ]);
    return { members: memberCount, projects: projectCount, tasks: taskCount };
  }

  async handleWebhookEvent(event: Stripe.Event): Promise<void> {
    // Idempotency check
    const existing = await this.prisma.processedWebhookEvent.findUnique({
      where: { stripeEventId: event.id },
    });
    if (existing) return;

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const workspaceId = session.metadata?.workspaceId;
        if (workspaceId && session.subscription) {
          await this.prisma.billingCustomer.upsert({
            where: { workspaceId },
            update: {
              stripeSubscriptionId: session.subscription as string,
              plan: 'pro',
              status: 'active',
            },
            create: {
              workspaceId,
              stripeCustomerId: session.customer as string,
              stripeSubscriptionId: session.subscription as string,
              plan: 'pro',
              status: 'active',
            },
          });
        }
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        await this.prisma.billingCustomer.updateMany({
          where: { stripeSubscriptionId: subscription.id },
          data: {
            status: subscription.status === 'active' ? 'active' : 'past_due',
            currentPeriodEnd: new Date(subscription.current_period_end * 1000),
          },
        });
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        await this.prisma.billingCustomer.updateMany({
          where: { stripeSubscriptionId: subscription.id },
          data: { status: 'canceled', plan: 'free' },
        });
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        if (invoice.subscription) {
          await this.prisma.billingCustomer.updateMany({
            where: { stripeSubscriptionId: invoice.subscription as string },
            data: { status: 'past_due' },
          });
        }
        break;
      }
    }

    // Record processed event for idempotency
    await this.prisma.processedWebhookEvent.create({
      data: {
        stripeEventId: event.id,
        eventType: event.type,
        processedAt: new Date(),
      },
    });
  }
}
