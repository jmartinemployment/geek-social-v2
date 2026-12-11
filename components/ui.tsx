import Link from "next/link";

/**
 * Core UI primitives for Geek-Social-v2 in the Modern Geek Brand design system:
 * Geek @ Your Spot signature navy (#0b162a), burnt orange (#c83803), Sora headings, Figtree body,
 * cool-neutral canvas (#f5f7fb), and crisp elevated white cards with clean typography and contrast.
 * None of these hold client state, so Server and Client Components render them identically.
 */

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-orange bg-orange px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-all hover:border-[#a92f02] hover:bg-[#a92f02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange/35 disabled:cursor-not-allowed disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy shadow-2xs transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/25 disabled:cursor-not-allowed disabled:opacity-60",
  /** High-contrast header action button (works cleanly on both light card/page headers and dark accents). */
  onNavy:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-navy shadow-2xs transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/25 disabled:cursor-not-allowed disabled:opacity-60",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-status-bad/35 bg-white px-3.5 py-1.5 text-sm font-semibold text-status-bad shadow-2xs transition-colors hover:border-status-bad hover:bg-status-bad-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-bad/30 disabled:cursor-not-allowed disabled:opacity-60",
  quiet:
    "inline-flex items-center text-sm font-semibold text-brand-ocean-blue underline-offset-4 transition-colors hover:text-navy hover:underline disabled:opacity-60",
} as const;

export const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-navy shadow-2xs transition placeholder:text-slate-400 focus-visible:border-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange/20";

export const labelClass = "block text-sm font-semibold text-navy";

/** Clean SaaS data table inside a panel. */
export const tableClass = {
  table: "w-full border-collapse text-left text-sm",
  head: "border-b border-line bg-slate-50/80 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-soft",
  cell: "border-b border-line/80 px-5 py-3.5 align-top text-navy",
} as const;

const cardShellClass =
  "overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(11,22,42,0.04),0_4px_12px_rgba(11,22,42,0.03)]";

/**
 * Refined light page header bar with subtle burnt-orange brand accent and right-aligned actions,
 * over the cool-neutral canvas holding the page's cards.
 */
export function PageFrame({
  title,
  intro,
  actions,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full">
      <div className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-end justify-between gap-4 px-4 py-6 sm:px-8">
          <div className="min-w-0 border-l-[3px] border-orange pl-4">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-[28px]">{title}</h1>
            {intro ? <div className="mt-1.5 max-w-3xl text-sm leading-relaxed text-soft">{intro}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </div>
      <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-8">{children}</div>
    </div>
  );
}

/** A page of columns with no top title band: the run screens and Planner, which title their own columns. */
export function Workspace({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8">
      <div className={cardShellClass}>
        {children}
        {footer ? (
          <div className="flex flex-wrap items-center gap-4 border-t border-line/80 bg-slate-50/60 px-5 py-3.5 text-sm text-soft">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Refined modern card/column header: Sora bold navy title on tinted slate header surface with right-aligned actions. */
export function NavyHeader({
  title,
  actions,
  as = "h2",
}: {
  title: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2";
}) {
  const Heading = as;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/80 bg-slate-50/70 px-5 py-3.5">
      <Heading className="font-heading text-base font-bold tracking-tight text-navy">{title}</Heading>
      {actions ? <div className="flex flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
    </div>
  );
}

/** One column of a multi-column workspace: sticky refined header over balanced content spacing. */
export function Column({
  title,
  actions,
  className = "",
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`flex min-w-0 flex-col border-line/80 max-lg:border-b lg:border-r lg:last:border-r-0 ${className}`}>
      <div className="lg:sticky lg:top-16 lg:z-10">
        <NavyHeader title={title} actions={actions} />
      </div>
      <div className="grid content-start gap-4 px-5 py-5">{children}</div>
    </section>
  );
}

/**
 * An elevated white card. With a title it renders a refined light card header; `flush` removes body padding for
 * full-bleed data tables, and `help` renders a subtle guidance footer strip.
 */
export function Panel({
  title,
  actions,
  flush = false,
  help,
  children,
}: {
  title?: string;
  actions?: React.ReactNode;
  flush?: boolean;
  help?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={cardShellClass}>
      {title ? <NavyHeader title={title} actions={actions} /> : null}
      {!title && actions ? <div className="flex flex-wrap justify-end gap-2 border-b border-line/60 px-5 py-3">{actions}</div> : null}
      <div className={flush ? "overflow-x-auto" : "p-5"}>{children}</div>
      {help ? (
        <div className="border-t border-line/80 bg-slate-50/60 px-5 py-3 text-xs leading-relaxed text-soft">{help}</div>
      ) : null}
    </section>
  );
}

/**
 * A field's label over its read-only value. `missing` highlights a field that still needs input.
 */
export function ReadOnlyField({
  label,
  missing = false,
  className = "",
  children,
}: {
  label: string;
  missing?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className="mb-1.5 flex justify-between gap-2 text-sm font-semibold text-navy">
        <span>{label}</span>
        {missing ? <span className="text-xs font-semibold text-status-bad">To fill in</span> : null}
      </div>
      <div
        className={`whitespace-pre-wrap rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${
          missing ? "border-status-bad/50 bg-status-bad-bg/40 text-status-bad" : "border-slate-200 bg-slate-50/70 text-navy"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** A failure banner shown with its own message. Never replaced by an empty list. */
export function ErrorNote({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-status-bad/25 border-l-[3px] border-l-status-bad bg-status-bad-bg px-4 py-3 text-sm text-status-bad"
    >
      <p className="m-0 whitespace-pre-wrap break-words font-medium">{message}</p>
      {children}
    </div>
  );
}

/** A failed read, with sign-in offered when the refusal was the sign-in itself. */
export function ReadFailed({ what, error }: { what: string; error: { message: string; status: number } }) {
  return (
    <ErrorNote message={`${what} could not be read: ${error.message}`}>
      {error.status === 401 ? (
        <a href="/api/auth/login" className="mt-2 inline-block font-semibold underline">
          Sign in again
        </a>
      ) : null}
    </ErrorNote>
  );
}

export function Notice({ tone, children }: { tone: "good" | "warn" | "info"; children: React.ReactNode }) {
  const toneClass =
    tone === "good"
      ? "border-status-good/25 border-l-status-good bg-status-good-bg text-status-good"
      : tone === "warn"
        ? "border-status-wait/30 border-l-status-wait bg-status-wait-bg text-[#744200]"
        : "border-slate-200 border-l-brand-ocean-blue bg-slate-50/90 text-navy";
  return <div className={`rounded-lg border border-l-[3px] px-4 py-3 text-sm leading-relaxed ${toneClass}`}>{children}</div>;
}

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "busy";

/** A refined pill status badge with subtle inset ring. */
export function Badge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  const toneClass = {
    neutral: "bg-slate-100 text-slate-700 ring-slate-200/80",
    good: "bg-status-good-bg text-status-good ring-status-good/20",
    warn: "bg-status-wait-bg text-status-wait ring-status-wait/25",
    bad: "bg-status-bad-bg text-status-bad ring-status-bad/20",
    busy: "bg-sky-50 text-brand-ocean-blue ring-brand-ocean-blue/20",
  }[tone];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${toneClass}`}>
      {children}
    </span>
  );
}

/** A subtle loading placeholder block. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-2.5">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded-md bg-slate-200/70" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function ButtonLink({
  href,
  tone = "primary",
  children,
}: {
  href: string;
  tone?: keyof typeof buttonClass;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`${buttonClass[tone]} no-underline`}>
      {children}
    </Link>
  );
}

/** A count with its noun, singular or plural. */
export function counted(count: number, noun: string, plural = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : plural}`;
}
