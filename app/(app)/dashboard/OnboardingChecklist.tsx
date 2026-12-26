import Link from "next/link";

interface Step {
  id: string;
  label: string;
  detail: string;
  href: string;
  cta: string;
  done: boolean;
}

export async function OnboardingChecklist() {
  if (!process.env.GEEK_API_URL) return null;
  const { outcome, renderApi, requireWorkspace } = await import("@/lib/geekapi/server");
  const active = await requireWorkspace();
  if (!active.ok) return null;

  const [accountsRes, brandRes, draftsRes, membersRes, invitesRes] = await Promise.all([
    outcome(() => renderApi.accounts()),
    outcome(() => renderApi.brandSummary()),
    outcome(() => renderApi.drafts()),
    outcome(() => renderApi.members()),
    outcome(() => renderApi.workspaceInvites()),
  ]);

  const hasAccount = accountsRes.ok && accountsRes.value.accounts.some((a) => a.status === "connected");
  const hasBrand = Boolean(
    brandRes.ok && brandRes.value.baseProfile && brandRes.value.baseProfile.displayName.trim().length > 0,
  );
  const hasPost = draftsRes.ok && draftsRes.value.length > 0;
  const hasCollaboration =
    (membersRes.ok && membersRes.value.length > 1) ||
    (invitesRes.ok && invitesRes.value.length > 0);

  const steps: Step[] = [
    {
      id: "accounts",
      label: "Connect your first social account",
      detail: "Link LinkedIn, Facebook, Instagram, YouTube, or Google Business Profile to start publishing.",
      href: "/accounts",
      cta: "Connect accounts",
      done: hasAccount,
    },
    {
      id: "brand",
      label: "Set up Brand Brain",
      detail: "Add brand voice, colors, and compliance guardrails so every post stays on-brand.",
      href: "/brand",
      cta: "Configure Brand Brain",
      done: hasBrand,
    },
    {
      id: "post",
      label: "Create your first post",
      detail: "Write a post, attach uploaded media, and publish now, schedule, or add to a Smart Queue.",
      href: "/post",
      cta: "Create post",
      done: hasPost,
    },
    {
      id: "team",
      label: "Invite a teammate or reviewer",
      detail: "Send an email invitation so editors, reviewers, or clients can collaborate in this workspace.",
      href: "/team",
      cta: "Invite teammate",
      done: hasCollaboration,
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  if (completed === steps.length) return null;

  const pct = Math.round((completed / steps.length) * 100);

  return (
    <section
      aria-label="Workspace launch checklist"
      className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(11,22,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-orange">Getting started</p>
          <h2 className="mt-0.5 font-heading text-lg font-bold text-navy">
            Finish setting up {active.value.workspace.name}
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-navy">
          {completed} of {steps.length} complete
        </span>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full rounded-full bg-orange transition-all" style={{ width: `${pct}%` }} />
      </div>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {steps.map((step) => (
          <li
            key={step.id}
            className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 ${
              step.done ? "border-emerald-200/80 bg-emerald-50/40" : "border-line bg-slate-50/50"
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${step.done ? "text-emerald-900 line-through" : "text-navy"}`}>
                {step.label}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-soft">{step.detail}</p>
            </div>
            {step.done ? (
              <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Done
              </span>
            ) : (
              <Link
                href={step.href}
                className="shrink-0 rounded-md bg-navy px-2.5 py-1.5 text-xs font-semibold text-white no-underline hover:bg-navy/90"
              >
                {step.cta}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
