import { z } from "zod";

/**
 * The outputs a run stores, read into the shapes the agents' records give them (GeekAPI's RepurposingOutputs.cs, written
 * camelCase). A stored output that does not match is said to be unreadable, with what did not match; it is never shown as
 * if the run had produced nothing.
 */

const optional = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

export const citationSchema = z.object({
  id: z.string(),
  runId: z.string(),
  pageId: z.string(),
  url: z.string(),
  quote: z.string(),
});

export const briefSchema = z.object({
  brief: z.object({
    angle: z.string(),
    audience: z.string(),
    keyPoints: z.array(z.string()),
    citations: z.array(citationSchema),
    quotableMoments: z.array(z.object({ quote: z.string(), startMs: optional(z.number()), endMs: optional(z.number()) })),
  }),
  page: optional(z.object({ pageId: z.string(), title: z.string(), text: z.string() })),
  transcript: optional(
    z.object({
      segments: z.array(z.object({ startMs: z.number(), endMs: z.number(), text: z.string() })),
      language: optional(z.string()),
      mediaDurationMs: optional(z.number()),
    }),
  ),
});
export type StoredBrief = z.infer<typeof briefSchema>;

export const slideSchema = z.object({ heading: z.string(), body: z.string() });

export const editorialSchema = z.object({
  cta: optional(z.object({ id: z.string(), label: z.string(), targetUrl: z.string() })),
  post: optional(z.object({ text: z.string(), hashtags: z.array(z.string()) })),
  carousel: optional(z.object({ title: z.string(), slides: z.array(slideSchema) })),
});
export type StoredEditorial = z.infer<typeof editorialSchema>;

export const videoSchema = z.object({
  script: optional(
    z.object({
      hook: z.string(),
      beats: z.array(z.object({ spoken: z.string(), bRoll: z.string() })),
      close: z.string(),
    }),
  ),
  shorts: optional(
    z.object({
      cuts: z.array(z.object({ firstSegment: z.number(), lastSegment: z.number(), title: z.string(), caption: z.string() })),
    }),
  ),
});
export type StoredVideo = z.infer<typeof videoSchema>;

const violationSchema = z.object({ agent: z.string(), rule: z.string(), detail: z.string(), text: optional(z.string()) });
export type Violation = z.infer<typeof violationSchema>;

export const qaReportSchema = z.object({
  passed: z.boolean(),
  first: z.array(violationSchema),
  revisions: z.array(z.object({ agent: z.string(), instructions: z.string() })),
  final: z.array(violationSchema),
});
export type StoredQaReport = z.infer<typeof qaReportSchema>;

export const toolCallsSchema = z.array(z.object({ name: z.string(), outcome: z.string(), ms: z.number() }));
export type ToolCall = z.infer<typeof toolCallsSchema>[number];

/** A judge's step log output: its verdict and the violations it found. */
export const verdictSchema = z.object({ passed: z.boolean(), violations: z.array(violationSchema) });
export type StoredVerdict = z.infer<typeof verdictSchema>;

export const hashtagsSchema = z.array(z.string());
export const slidesSchema = z.array(slideSchema);

export type Read<T> = { ok: true; value: T } | { ok: false; error: string };

/** The stored value read as `schema`; null and absent stay null. `what` names it in the sentence when it cannot be read. */
export function readStored<T>(schema: z.ZodType<T>, value: unknown, what: string): Read<T | null> {
  if (value === null || value === undefined) return { ok: true, value: null };
  const parsed = schema.safeParse(value);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue && issue.path.length > 0 ? ` at ${issue.path.join(".")}` : "";
  return { ok: false, error: `${what} could not be read${where}: ${issue?.message ?? "it is not the shape this app expects"}.` };
}
