import { ErrorNote, Notice, ReadOnlyField, buttonClass } from "@/components/ui";
import { briefAddress } from "@/lib/content-creator";
import type { ProjectBriefView } from "@/lib/geekapi/runs/types";

/**
 * A Content Creator project's brief and research as the run screens show them: read-only, each field by its label on Content Creator's
 * form, in the brief's own words as GeekAPI read them. The brief is edited in Content Creator alone, so each place that shows it links
 * there. Holds no state, so the run screen renders it on the server and the New run form in the browser.
 */

/** The choice fields shown two to a row, as Content Creator's form lays them out; every other field takes the whole row. */
const PAIRED = new Set(["Primary intent", "Secondary intent", "Buying stage", "Audience segment", "Angle for SEO", "Tone of voice"]);

export function EditBriefLink({ projectId, tone = "onNavy" }: { projectId: string; tone?: "onNavy" | "secondary" }) {
  return (
    <a href={briefAddress(projectId)} target="_blank" rel="noreferrer" className={buttonClass[tone]}>
      Edit in Content Creator
    </a>
  );
}

/** The brief's fields, its E-E-A-T and the operator's evidence rows. An unreadable brief shows its refusal and nothing else. */
export function BriefFields({ view }: { view: ProjectBriefView }) {
  if (!view.readable) {
    return (
      <ErrorNote message={view.refusal ?? "This project's brief cannot be read."}>
        <a href={briefAddress(view.id)} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold underline">
          Open it in Content Creator
        </a>
      </ErrorNote>
    );
  }

  const unfinished = new Set(view.unfinished);
  return (
    <div className="grid gap-3.5">
      <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        {view.fields.map((field) => (
          <ReadOnlyField
            key={field.label}
            label={field.label}
            missing={unfinished.has(field.label)}
            className={PAIRED.has(field.label) ? "col-span-2 sm:col-span-1" : "col-span-2"}
          >
            {field.value ?? <span className="text-soft">Not filled in</span>}
          </ReadOnlyField>
        ))}
      </div>
      <div>
        <div className="mb-1.5 flex justify-between gap-2 text-sm font-semibold text-navy">
          <span>E-E-A-T</span>
          {unfinished.has("E-E-A-T") ? <span className="text-xs text-status-bad">To fill in</span> : null}
        </div>
        {view.eeat.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {view.eeat.map((signal) => (
              <span key={signal} className="rounded-xl border border-field px-2.5 py-px text-[13px] first-letter:uppercase">
                {signal}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-soft">None chosen.</p>
        )}
      </div>
      {view.failures.length > 0 ? (
        <div>
          <div className="mb-1.5 text-sm font-semibold text-navy">Where the reader&apos;s work goes wrong, and the fix</div>
          <ol className="grid gap-2">
            {view.failures.map((failure, i) => (
              <li key={i} className="rounded-[3px] border border-field bg-white px-3 py-2 text-sm">
                <p>{failure.problem}</p>
                <p className="mt-1 text-soft">Fix: {failure.remedy}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <p className="text-[13px] text-soft">As saved in Content Creator now. A run keeps the brief it started with.</p>
    </div>
  );
}

/** The research a project's run quotes: its own site, its partners' and its competitors', each crawled into the RAG library. */
export function ProjectResearch({ view }: { view: ProjectBriefView }) {
  const sites = [
    ...(view.siteUrl ? [{ url: view.siteUrl, role: "Your site" }] : []),
    ...view.partnerUrls.map((url) => ({ url, role: "Partner" })),
    ...view.competitorUrls.map((url) => ({ url, role: "Competitor" })),
  ];
  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold text-navy">Research this run quotes</div>
      {sites.length === 0 ? (
        <Notice tone="warn">This project names no site, partner or competitor, so the run has no crawled research to quote.</Notice>
      ) : (
        <ul className="grid gap-2 text-sm">
          {sites.map((site) => (
            <li key={`${site.role}:${site.url}`}>
              <span className="block break-all font-semibold">{site.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
              <span className="text-soft">{site.role}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[13px] text-soft">Every quote a run uses is confirmed on its page by the RAG library.</p>
    </div>
  );
}
