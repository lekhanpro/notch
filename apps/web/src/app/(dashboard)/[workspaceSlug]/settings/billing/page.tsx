'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Check, CreditCard, Zap } from 'lucide-react';

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    features: ['5 members', '3 projects', '100MB storage', '50 AI queries/mo'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 12,
    popular: true,
    features: ['25 members', '20 projects', '5GB storage', '500 AI queries/mo', 'Advanced search'],
  },
  {
    id: 'business',
    name: 'Business',
    price: 24,
    features: [
      '100 members',
      'Unlimited projects',
      '50GB storage',
      '5,000 AI queries/mo',
      'Custom roles',
      'SSO (OIDC)',
      'Audit export',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: null,
    features: [
      'Unlimited everything',
      'SAML SSO',
      'Dedicated database',
      'SLA',
      'Priority support',
      'IP allowlist',
    ],
  },
];

export default function BillingPage() {
  const [currentPlan] = useState('free');

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold">Billing & Plans</h1>
        <p className="text-muted-foreground">Manage your subscription and billing details.</p>
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Current Plan</h2>
            <p className="text-muted-foreground text-sm">
              You are on the <span className="font-medium capitalize">{currentPlan}</span> plan.
            </p>
          </div>
          <Badge variant="outline" className="text-sm capitalize">
            {currentPlan}
          </Badge>
        </div>

        <Separator className="my-4" />

        <div className="flex gap-3">
          <Button variant="outline">
            <CreditCard className="mr-2 h-4 w-4" />
            Manage Payment Method
          </Button>
          <Button variant="outline">View Invoices</Button>
        </div>
      </Card>

      <div>
        <h2 className="mb-4 text-xl font-bold">Available Plans</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => (
            <Card
              key={plan.id}
              className={`relative p-6 ${plan.popular ? 'ring-primary ring-2' : ''}`}
            >
              {plan.popular && (
                <Badge className="bg-primary absolute -top-3 left-1/2 -translate-x-1/2">
                  <Zap className="mr-1 h-3 w-3" /> Popular
                </Badge>
              )}
              <h3 className="text-lg font-bold">{plan.name}</h3>
              <div className="mt-2">
                {plan.price !== null ? (
                  <span className="text-3xl font-bold">${plan.price}</span>
                ) : (
                  <span className="text-lg font-medium">Custom</span>
                )}
                {plan.price !== null && (
                  <span className="text-muted-foreground">/user/mo</span>
                )}
              </div>
              <ul className="mt-4 space-y-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-center gap-2 text-sm">
                    <Check className="text-primary h-4 w-4 shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Button
                className="mt-6 w-full"
                variant={plan.id === currentPlan ? 'outline' : 'default'}
                disabled={plan.id === currentPlan}
              >
                {plan.id === currentPlan
                  ? 'Current Plan'
                  : plan.price === null
                    ? 'Contact Sales'
                    : 'Upgrade'}
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
