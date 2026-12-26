"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  openBillingPortalAction,
  selectAgencyPlanAction,
  startBillingCheckoutAction,
} from "@/app/(app)/agency/billing/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass } from "@/components/ui";
import type { AgencyBillingView } from "@/lib/geekapi/agency-types";

function UsageMeter({ label, used, max }: { label: string; used: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const barColor = pct >= 90 ? "bg-red-600" : pct >= 75 ? "bg-amber-500" : "bg-navy";
  return (
    <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-soft">{label}</span>
        <span className="font-mono text-sm font-semibold text-navy">
          {used} / {max}
        </span>
      </div>
      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function BillingClient({ initial }: { initial: AgencyBillingView }) {
  const [billing, setBilling] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const onChoosePlan = (planCode: string) => {
    setError(null);
    setPendingPlan(planCode);
    startTransition(async () => {
      if (billing.stripeConfigured) {
        const res = await startBillingCheckoutAction(planCode);
        setPendingPlan(null);
        if (res.ok) {
          window.location.assign(res.data.url);
        } else {
          setError(res.error);
        }
        return;
      }

      const res = await selectAgencyPlanAction(planCode);
      setPendingPlan(null);
      if (res.ok) {
        setBilling(res.data);
        toast.success(res.message);
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  const onManageStripe = () => {
    setError(null);
    startTransition(async () => {
      const res = await openBillingPortalAction();
      if (res.ok) {
        window.location.assign(res.data.url);
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-lg font-bold text-navy">{billing.activeTier.displayName} plan</h2>
            <Badge tone={billing.subscriptionStatus === "active" ? "good" : "warn"}>
              {billing.subscriptionStatus}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-soft">
            ${billing.activeTier.monthlyPriceUsd}/mo tier limits: up to {billing.activeTier.maxWorkspaces} client
            workspace(s), {billing.activeTier.maxAccountsPerWorkspace} social accounts per workspace, and{" "}
            {billing.activeTier.maxTeamMembers} team seats.
          </p>
        </div>

        {billing.stripeConfigured && billing.hasStripeCustomer ? (
          <button type="button" disabled={busy} onClick={onManageStripe} className={buttonClass.secondary}>
            Manage billing in Stripe
          </button>
        ) : null}
      </div>

      {!billing.stripeConfigured ? (
        <Notice tone="info">
          Operator-managed billing mode is active (Stripe Checkout is not configured yet). Switching tiers updates your
          live quota limits immediately. Set STRIPE_SECRET_KEY and STRIPE_PRICE_* on GeekAPI to enable self-serve
          Stripe Checkout.
        </Notice>
      ) : null}

      {error ? <ErrorNote message={error} /> : null}

      <div className="grid gap-4 md:grid-cols-3">
        <UsageMeter
          label="Client workspaces"
          used={billing.usage.workspacesUsed}
          max={billing.usage.workspacesMax}
        />
        <UsageMeter
          label="Connected social accounts"
          used={billing.usage.accountsUsed}
          max={billing.usage.accountsMax}
        />
        <UsageMeter
          label="Team seats"
          used={billing.usage.teamMembersUsed}
          max={billing.usage.teamMembersMax}
        />
      </div>

      <Panel title="Available plans & white-label entitlements">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {billing.tiers.map((tier) => {
            const isCurrent = tier.planCode === billing.planCode;
            const isWorking = busy && pendingPlan === tier.planCode;
            return (
              <div
                key={tier.planCode}
                className={`flex flex-col justify-between rounded-xl border p-4 ${
                  isCurrent ? "border-navy bg-surface/60 ring-1 ring-navy/20" : "border-line bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-heading text-base font-bold text-navy">{tier.displayName}</h3>
                    {isCurrent ? <Badge tone="good">Active</Badge> : null}
                  </div>
                  <p className="mt-2 font-heading text-2xl font-bold text-navy">
                    ${tier.monthlyPriceUsd}
                    <span className="text-xs font-normal text-soft">/month</span>
                  </p>
                  <ul className="mt-4 space-y-2 text-xs text-ink">
                    <li>Up to {tier.maxWorkspaces} client workspace(s)</li>
                    <li>Up to {tier.maxAccountsPerWorkspace} accounts per workspace</li>
                    <li>Up to {tier.maxTeamMembers} team members</li>
                    <li>
                      {tier.allowHidePoweredBy
                        ? "Remove platform footer attribution"
                        : "Includes platform footer attribution"}
                    </li>
                    <li>
                      {tier.allowCustomDomain
                        ? "Custom white-label domain + SSL"
                        : "Standard hosted domain only"}
                    </li>
                  </ul>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    disabled={isCurrent || busy}
                    onClick={() => onChoosePlan(tier.planCode)}
                    className={`w-full ${isCurrent ? buttonClass.secondary : buttonClass.primary}`}
                  >
                    {isCurrent
                      ? "Current plan"
                      : isWorking
                        ? "Updating..."
                        : billing.stripeConfigured
                          ? `Upgrade to ${tier.displayName}`
                          : `Select ${tier.displayName}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
