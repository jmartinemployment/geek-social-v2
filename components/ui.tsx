import Link from "next/link";

/**
 * The screens' building blocks, in Geek-Social-v1's look (Geek @ Your Spot style guide, /development/geek-style-guide.html): the light
 * grey ground, white panels under navy headers, orange for primary actions, Sora for headings and Figtree for the rest. None of them
 * holds state or a handler, so a Server Component renders them as they are and a Client Component can use them too. Colour comes from
 * the theme's tokens (globals.css): orange is kept for primary actions, and status colours for statuses.
 */

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-orange bg-orange px-4 py-2 text-[15px] font-semibold text-white transition-colors hover:border-brand-teak hover:bg-brand-teak disabled:cursor-not-allowed disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-navy bg-white px-4 py-2 text-[15px] font-medium text-navy transition-colors hover:bg-ground disabled:cursor-not-allowed disabled:opacity-60",
  /** A button on a navy header: white, so it reads against the navy. */
  onNavy:
    "inline-flex items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-white bg-white px-4 py-2 text-sm font-medium text-navy transition-colors hover:bg-ground disabled:cursor-not-allowed disabled:opacity-60",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-[4px] border-[1.5px] border-status-bad bg-white px-3 py-1.5 text-sm font-semibold text-status-bad transition-colors hover:bg-status-bad-bg disabled:cursor-not-allowed disabled:opacity-60",
  quiet: "text-sm font-semibold text-brand-ocean-blue underline-offset-2 hover:underline disabled:opacity-60",
} as const;

export const fieldClass =
  "w-full rounded-[3px] border border-field bg-white px-3 py-2 text-[15px] text-navy focus-visible:outline-2 focus-visible:outline-ring";

export const labelClass = "block text-sm font-semibold text-navy";

/** A table inside a panel: soft small headings, rows divided by the panel's line. */
export const tableClass = {
  table: "w-full border-collapse text-left text-sm",
  head: "border-b border-line px-[22px] py-2.5 text-xs font-semibold tracking-[.02em] text-soft",
  cell: "border-b border-line px-[22px] py-3 align-top",
} as const;

/**
 * A page with a title: a navy band across the page carrying the title and what the page is for, then the page's panels on the grey
 * ground below it.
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
      <div className="bg-navy px-4 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-heading text-[34px] font-extrabold leading-tight">{title}</h1>
            {intro ? <div className="mt-1.5 max-w-4xl text-[15px] text-white">{intro}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
      <div className="space-y-6 p-4 sm:p-6">{children}</div>
    </div>
  );
}

/** A page of columns with no title band: the run screens and the Planner, which say what they are in their columns' headers. */
export function Workspace({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="w-full p-4 sm:p-6">
      <div className="border border-line bg-white">
        {children}
        {footer ? <div className="flex flex-wrap items-center gap-4 border-t border-line px-[22px] py-3.5 text-sm">{footer}</div> : null}
      </div>
    </div>
  );
}

/** A navy header: Sora, white, with its actions at the end. */
export function NavyHeader({ title, actions, as = "h2" }: { title: React.ReactNode; actions?: React.ReactNode; as?: "h1" | "h2" }) {
  const Heading = as;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-navy px-[22px] py-[18px] text-white">
      <Heading className="font-heading text-xl font-extrabold">{title}</Heading>
      {actions ? <div className="flex flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
    </div>
  );
}

/** One column of a run screen: a navy header over its own content. */
export function Column({ title, actions, className = "", children }: { title: string; actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col border-line max-lg:border-b lg:border-r lg:last:border-r-0 ${className}`}>
      <NavyHeader title={title} actions={actions} />
      <div className="grid content-start gap-3.5 px-5 py-[18px]">{children}</div>
    </section>
  );
}

/**
 * A white panel. With a title it carries a navy header; `flush` drops the inner padding for a table that runs to the panel's edges,
 * and `help` is the grey line under it that says how the panel works.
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
    <section className="border border-line bg-white">
      {title ? <NavyHeader title={title} actions={actions} /> : null}
      {!title && actions ? <div className="flex flex-wrap justify-end gap-2 px-5 pt-4">{actions}</div> : null}
      <div className={flush ? "overflow-x-auto" : "p-5"}>{children}</div>
      {help ? <div className="border-t border-line bg-[#fafbfd] px-[22px] py-2.5 text-[13px] text-soft">{help}</div> : null}
    </section>
  );
}

/**
 * A field's label over its value, read-only: how the Brief column shows Content Creator's brief. `missing` marks a field still to be
 * filled in, in the bad status colour, with the words that say so.
 */
export function ReadOnlyField({ label, missing = false, className = "", children }: { label: string; missing?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="mb-1.5 flex justify-between gap-2 text-sm font-semibold text-navy">
        <span>{label}</span>
        {missing ? <span className="text-xs text-status-bad">To fill in</span> : null}
      </div>
      <div
        className={`whitespace-pre-wrap rounded-[3px] border bg-white px-3 py-2 text-[15px] ${missing ? "border-status-bad text-status-bad" : "border-field text-navy"}`}
      >
        {children}
      </div>
    </div>
  );
}

/** A failure, shown with its own message. Never replaced by an empty list. */
export function ErrorNote({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-[3px] bg-status-bad-bg px-3 py-2 text-sm text-status-bad">
      <p className="whitespace-pre-wrap break-words">{message}</p>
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
      ? "bg-status-good-bg text-status-good"
      : tone === "warn"
        ? "bg-status-wait-bg text-[#6b4500]"
        : "border border-line bg-ground text-navy";
  return <div className={`rounded-[3px] px-3 py-2 text-sm ${toneClass}`}>{children}</div>;
}

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "busy";

/** A status pill. */
export function Badge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  const toneClass = {
    neutral: "bg-[#eef1f5] text-soft",
    good: "bg-status-good-bg text-status-good",
    warn: "bg-status-wait-bg text-status-wait",
    bad: "bg-status-bad-bg text-status-bad",
    busy: "bg-brand-frost-aqua text-brand-maastricht-blue",
  }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-[10px] px-[9px] py-px text-xs font-bold ${toneClass}`}>{children}</span>;
}

/** A block standing in for content that is still being read. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-ground" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function ButtonLink({ href, tone = "primary", children }: { href: string; tone?: keyof typeof buttonClass; children: React.ReactNode }) {
  return (
    <Link href={href} className={buttonClass[tone]}>
      {children}
    </Link>
  );
}

/** A count with its noun, singular or plural. */
export function counted(count: number, noun: string, plural = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : plural}`;
}
