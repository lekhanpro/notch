import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, type Workspace } from './support';

const stripe = new Stripe('sk_test_dummy');
let server: TestServer;
let ws: Workspace;
let customer: string;
let subscription: string;

beforeAll(async () => {
  server = await TestServer.start();
});
afterAll(() => server.close());

beforeEach(async () => {
  ws = await server.owner('Billing', 'free');
  customer = `cus_${randomUUID()}`;
  subscription = `sub_${randomUUID()}`;
  await server.prisma.withTenant(ws.id, (tx) =>
    tx.billingCustomer.create({ data: { workspaceId: ws.id, stripeCustomerId: customer } }),
  );
});

interface EventInput {
  id?: string;
  type?: 'created' | 'updated' | 'deleted';
  status?: string;
  price?: string;
  created?: number;
  subscription?: string;
}

function eventBody(input: EventInput = {}): string {
  return JSON.stringify({
    id: input.id ?? `evt_${randomUUID()}`,
    object: 'event',
    type: `customer.subscription.${input.type ?? 'updated'}`,
    created: input.created ?? 1_000,
    data: {
      object: {
        id: input.subscription ?? subscription,
        customer,
        status: input.status ?? 'active',
        trial_end: null,
        items: { data: [{ price: { id: input.price ?? 'price_pro' }, current_period_end: 2_000 }] },
      },
    },
  });
}

function deliver(payload: string, secret = 'whsec_dummy') {
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return server.visitor().send('POST', '/webhooks/stripe', payload, {
    'content-type': 'application/json',
    'stripe-signature': signature,
  });
}

const billing = async () =>
  (await ws.owner.get(`${ws.path}/billing`)).body.data as Record<string, unknown>;

describe('Stripe webhook', () => {
  it('refuses unsigned, wrongly signed and altered events', async () => {
    const payload = eventBody();
    expect((await server.visitor().post('/webhooks/stripe', payload)).status).toBe(400);
    expect((await deliver(payload, 'whsec_wrong')).status).toBe(400);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_dummy' });
    const altered = await server
      .visitor()
      .send('POST', '/webhooks/stripe', payload.replace('price_pro', 'price_business'), {
        'content-type': 'application/json',
        'stripe-signature': signature,
      });
    expect(altered.status).toBe(400);
    expect((await billing()).plan).toBe('free');
  });

  it('sets the plan that belongs to the price, for this workspace only', async () => {
    const other = await server.owner('Bystander', 'free');
    expect((await deliver(eventBody({ price: 'price_business' }))).status).toBe(200);
    expect(await billing()).toMatchObject({
      plan: 'business',
      status: 'active',
      hasSubscription: true,
      currentPeriodEnd: new Date(2_000_000).toISOString(),
    });
    expect((await other.owner.get(`${other.path}/billing`)).body.data.plan).toBe('free');
  });

  it('applies an event once, however often and however parallel it arrives', async () => {
    const payload = eventBody({ id: `evt_${randomUUID()}` });
    const replies = await Promise.all(Array.from({ length: 5 }, () => deliver(payload)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const eventId = (JSON.parse(payload) as { id: string }).id;
    const rows = await server.prisma.processedWebhookEvent.count({
      where: { stripeEventId: eventId },
    });
    expect(rows).toBe(1);

    await deliver(eventBody({ type: 'deleted', status: 'canceled', created: 1_000 }));
    await deliver(payload); // a late repeat must not bring the plan back
    expect((await billing()).plan).toBe('free');
  });

  it('ignores events that arrive after newer ones', async () => {
    await deliver(eventBody({ created: 3_000, price: 'price_business' }));
    await deliver(eventBody({ created: 2_000, price: 'price_pro' }));
    await deliver(eventBody({ created: 3_000, type: 'created', status: 'incomplete' }));
    expect((await billing()).plan).toBe('business');
  });

  it('keeps the plan while Stripe retries a payment and drops it when that fails', async () => {
    await deliver(eventBody({ created: 1_000 }));
    await deliver(eventBody({ created: 2_000, status: 'past_due' }));
    expect(await billing()).toMatchObject({ plan: 'pro', status: 'past_due' });
    await deliver(eventBody({ created: 3_000, status: 'unpaid' }));
    expect((await billing()).plan).toBe('free');
  });

  it('does not end a new subscription because an old one ended', async () => {
    await deliver(eventBody({ created: 1_000 }));
    const old = `sub_${randomUUID()}`;
    await deliver(
      eventBody({ created: 2_000, type: 'deleted', status: 'canceled', subscription: old }),
    );
    expect((await billing()).plan).toBe('pro');
  });

  it('leaves no trace of an event that failed, so that the retry works', async () => {
    const id = `evt_${randomUUID()}`;
    expect((await deliver(eventBody({ id, price: 'price_unknown' }))).status).toBe(500);
    expect((await deliver(eventBody({ id }))).status).toBe(200);
    expect((await billing()).plan).toBe('pro');
  });

  it('ignores customers it does not know', async () => {
    customer = 'cus_unknown';
    expect((await deliver(eventBody())).status).toBe(200);
  });
});

describe('subscriptions', () => {
  it('blocks a second checkout and deleting the workspace', async () => {
    await deliver(eventBody());
    const checkout = await ws.owner.post(`${ws.path}/billing/checkout`, { plan: 'pro' });
    expect(checkout.body.error.code).toBe('ALREADY_SUBSCRIBED');
    expect((await ws.owner.delete(ws.path)).body.error.code).toBe('SUBSCRIPTION_ACTIVE');
  });
});
