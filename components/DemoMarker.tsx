/**
 * The demo account's marks (plans/screens.md, Stage 1 item 7): a pill in the navbar and a bar under it, so whoever is looking knows
 * this is the demo account and that nothing it schedules is published. Outside the demo account neither is drawn.
 */

export function DemoPill({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return <span className="whitespace-nowrap rounded-full bg-orange px-3 py-1 text-xs font-bold text-white">Demo account</span>;
}

export function DemoBar({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return (
    <div role="note" aria-label="Demo account" className="bg-navy text-white">
      <p className="container py-2 text-sm">
        This is the demo account. Nothing it schedules is published: each post ends as <b>Not sent</b>, and its accounts are demo connections
        with no sign-in at any network.
      </p>
    </div>
  );
}
