'use client';

import { useQuery } from '@tanstack/react-query';
import { Feature, Plan, PLAN_LIMITS, PLANS } from '@notch/shared/entitlements';
import type { BillingDto } from '@notch/shared/types';
import { Check } from 'lucide-react';
import { LoadError, LoadingCards, PageHeader } from '@/components/status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAction, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function BillingPage() {
  const { path, key } = useWorkspace();
  const {
    data: billing,
    error,
    refetch,
  } = useQuery({
    queryKey: key('billing'),
    queryFn: () => api.get<BillingDto>(`${path}/billing`),
  });
  // Both answer with the address of a page at Stripe.
  const open = useAction(
    ({ to, plan }: { to: 'checkout' | 'portal'; plan?: Plan }) =>
      api.post<{ url: string }>(`${path}/billing/${to}`, plan && { plan }),
    { refresh: [], onSuccess: ({ url }) => window.location.assign(url) },
  );

  if (error) return <LoadError error={error} retry={refetch} />;
  if (!billing) {
    return (
      <div className="p-6">
        <LoadingCards />
      </div>
    );
  }
  const { configured, plan: current, hasSubscription, usage } = billing;
  const limits = PLAN_LIMITS[current];
  const usageRows = [
    { label: 'Members', used: usage.members, limit: limits[Feature.MAX_MEMBERS] },
    { label: 'Projects', used: usage.projects, limit: limits[Feature.MAX_PROJECTS] },
    {
      label: 'AI queries this month',
      used: usage.aiQueriesThisMonth,
      limit: limits[Feature.AI_QUERIES_PER_MONTH],
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6">
      <PageHeader title="Billing" text="Your plan and what you use of it." />

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            You are on the <strong className="capitalize">{current}</strong> plan
            {billing.status === 'past_due' && (
              <Badge variant="warning" className="ml-2">
                Payment failed
              </Badge>
            )}
            {hasSubscription && billing.currentPeriodEnd && (
              <span className="text-muted-foreground block text-sm">
                Current period ends on {new Date(billing.currentPeriodEnd).toLocaleDateString()}
              </span>
            )}
          </p>
          {hasSubscription && (
            <Button
              variant="outline"
              disabled={open.isPending}
              onClick={() => open.mutate({ to: 'portal' })}
            >
              Manage subscription
            </Button>
          )}
        </div>
        <dl className="grid gap-4 sm:grid-cols-3">
          {usageRows.map(({ label, used, limit }) => (
            <div key={label}>
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="font-medium">
                {used} of {formatLimit(limit)}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      {!configured && (
        <p className="text-muted-foreground text-sm">
          Payments are not set up on this server, so plans cannot be bought here.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map(({ id, name, price }) => {
          const isCurrent = id === current;
          const buyable =
            configured && !hasSubscription && !isCurrent && price !== null && price > 0;
          return (
            <Card key={id} className={cn('flex flex-col p-6', isCurrent && 'ring-primary ring-2')}>
              <h2 className="font-bold">{name}</h2>
              <p className="mt-2 min-h-9">
                {price === null ? (
                  <span className="text-lg font-medium">Not sold online</span>
                ) : (
                  <>
                    <span className="text-3xl font-bold">${price}</span>
                    <span className="text-muted-foreground text-sm"> per user and month</span>
                  </>
                )}
              </p>
              <ul className="my-4 space-y-2 text-sm">
                {planFeatures(id).map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
              {isCurrent && <p className="mt-auto text-sm font-medium">Your plan</p>}
              {buyable && (
                <Button
                  className="mt-auto"
                  disabled={open.isPending}
                  onClick={() => open.mutate({ to: 'checkout', plan: id })}
                >
                  Choose {name}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function formatLimit(limit: number | boolean): string {
  return limit === Infinity ? 'unlimited' : Number(limit).toLocaleString('en');
}

/** Read from the table the server enforces, so the page cannot promise anything else. */
function planFeatures(plan: Plan): string[] {
  const limits = PLAN_LIMITS[plan];
  return [
    `${formatLimit(limits[Feature.MAX_MEMBERS])} members`,
    `${formatLimit(limits[Feature.MAX_PROJECTS])} projects`,
    `${formatLimit(limits[Feature.MAX_BOARDS_PER_PROJECT])} boards per project`,
    `${formatLimit(limits[Feature.AI_QUERIES_PER_MONTH])} AI queries per month`,
    ...(limits[Feature.GUEST_ACCESS] ? ['Guests'] : []),
    ...(limits[Feature.AUDIT_LOG] ? ['Audit log'] : []),
  ];
}
