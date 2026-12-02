import Link from "next/link";

/**
 * The screens' building blocks. None of them holds state or a handler, so a Server Component renders them as they are and
 * a Client Component can use them too. Colour comes from the theme's tokens (globals.css): orange is kept for primary
 * actions, and status colours for statuses.
 */

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-md bg-[#c83803] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-teak disabled:cursor-not-allowed disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60",
  quiet: "text-sm font-semibold text-brand-ocean-blue underline-offset-2 hover:underline disabled:opacity-60",
} as const;

export const fieldClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-ring";

export const labelClass = "block text-sm font-semibold text-foreground";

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
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-brand-maastricht-blue">{title}</h1>
          {intro ? <div className="mt-1 max-w-3xl text-sm text-muted-foreground">{intro}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}

export function Panel({ title, actions, children }: { title?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="text-lg font-semibold text-brand-maastricht-blue">{title}</h2> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A failure, shown with its own message. Never replaced by an empty list. */
export function ErrorNote({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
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
      ? "border-green-200 bg-green-50 text-green-800"
      : tone === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-border bg-muted text-foreground";
  return <div className={`rounded-lg border px-4 py-3 text-sm ${toneClass}`}>{children}</div>;
}

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "busy";

export function Badge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  const toneClass = {
    neutral: "bg-muted text-foreground",
    good: "bg-green-100 text-green-800",
    warn: "bg-amber-100 text-amber-800",
    bad: "bg-red-100 text-red-700",
    busy: "bg-brand-frost-aqua text-brand-maastricht-blue",
  }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${toneClass}`}>{children}</span>;
}

/** A block standing in for content that is still being read. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-muted" style={{ width: `${90 - i * 12}%` }} />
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
