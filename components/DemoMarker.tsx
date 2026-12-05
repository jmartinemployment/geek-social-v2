/**
 * The demo account's mark (plans/screens.md, Stage 1 item 7): a pill in the navbar, so whoever is looking knows this is the demo
 * account. Outside the demo account it is not drawn. The bar under the navbar that said nothing the demo schedules is published was
 * removed (Jeff, 5 Dec 2026).
 */

export function DemoPill({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return <span className="whitespace-nowrap rounded-full bg-orange px-3 py-1 text-xs font-bold text-white">Demo account</span>;
}
