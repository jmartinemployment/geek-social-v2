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

export const chosenCtaSchema = z.object({ id: z.string(), label: z.string(), targetUrl: z.string() });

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
  /**
   * The address the run's text posts and social graphics link to, found at ingestion: null when the run has none. Absent on a run
   * stored before pieces carried a link.
   */
  link: optional(z.string()),
  /** Each graphic's violator, in order, chosen by code at ingestion. */
  violators: optional(z.array(z.string())),
  /** The CTA the run's ads point to, as the library held it at ingestion. */
  adsCta: optional(chosenCtaSchema),
  /** Whose mark the run's graphics carry: its project's, or Geek @ Your Spot's for the RAG owner's runs from text or a video. */
  brand: optional(z.object({ projectId: z.string().nullable(), name: z.string(), siteUrl: z.string().nullable() })),
});
export type StoredBrief = z.infer<typeof briefSchema>;

export const slideSchema = z.object({ heading: z.string(), body: z.string() });

const linkedInVersionSchema = z.object({ text: z.string(), hashtags: z.array(z.string()) });
const carouselSchema = z.object({ title: z.string(), slides: z.array(slideSchema) });

/** One text post: its LinkedIn version (words and tags) and its Facebook version (plain words), null for a place not ticked. */
export const textPostSchema = z.object({
  linkedin: linkedInVersionSchema.nullable(),
  facebook: z.object({ text: z.string() }).nullable(),
});
export type StoredTextPost = z.infer<typeof textPostSchema>;

/**
 * One graphic: the words drawn on it, its violator (code's) and the violator's words (none on a check mark), the prompt its picture is
 * made from, a caption for each ticked social place and ad words for each ticked ad place, null where not ticked.
 */
export const graphicSchema = z.object({
  headline: z.string(),
  orangeWords: z.string(),
  line: z.string(),
  violator: z.string().nullable(),
  violatorWords: z.string().nullable(),
  picturePrompt: z.string(),
  captions: z.object({ linkedin: z.string().nullable(), facebook: z.string().nullable(), instagram: z.string().nullable() }).nullable(),
  ads: z
    .object({
      meta_ads: z.object({ primaryText: z.string(), headline: z.string() }).nullable(),
      google_ads: z.object({ headline: z.string(), longHeadline: z.string(), description: z.string() }).nullable(),
    })
    .nullable(),
});
export type StoredGraphic = z.infer<typeof graphicSchema>;

/**
 * The editorial outputs. A run asked for counts keeps lists (`textPosts`, `graphics`, `carousels`); a run stored before kept one
 * LinkedIn `post` and one `carousel`, still read here.
 */
export const editorialSchema = z.object({
  cta: optional(chosenCtaSchema),
  textPosts: optional(z.array(textPostSchema)),
  graphics: optional(z.array(graphicSchema)),
  carousels: optional(z.array(carouselSchema)),
  post: optional(linkedInVersionSchema),
  carousel: optional(carouselSchema),
});
export type StoredEditorial = z.infer<typeof editorialSchema>;
export type StoredCarousel = z.infer<typeof carouselSchema>;

const scriptSchema = z.object({
  hook: z.string(),
  beats: z.array(z.object({ spoken: z.string(), bRoll: z.string() })),
  close: z.string(),
});
export type StoredScript = z.infer<typeof scriptSchema>;

/** The video outputs: the scripts as a list, or the one `script` a run stored before the lists; and a video run's Shorts. */
export const videoSchema = z.object({
  scripts: optional(z.array(scriptSchema)),
  script: optional(scriptSchema),
  shorts: optional(
    z.object({
      cuts: z.array(z.object({ firstSegment: z.number(), lastSegment: z.number(), title: z.string(), caption: z.string() })),
    }),
  ),
});
export type StoredVideo = z.infer<typeof videoSchema>;
export type StoredShort = NonNullable<StoredVideo["shorts"]>["cuts"][number];

/**
 * The pieces a run has written, as lists, the way GeekAPI's RepurposeOutputs.From reads them: a run stored before the lists reads
 * its one LinkedIn post as one text post with no Facebook version, its one carousel and its one script as lists of one. Null where the
 * run has none yet.
 */
export interface WrittenPieces {
  textPosts: StoredTextPost[] | null;
  graphics: StoredGraphic[] | null;
  carousels: StoredCarousel[] | null;
  scripts: StoredScript[] | null;
  shorts: StoredShort[] | null;
}

export function writtenPieces(editorial: StoredEditorial | null, video: StoredVideo | null): WrittenPieces {
  return {
    textPosts: editorial?.textPosts ?? (editorial?.post ? [{ linkedin: editorial.post, facebook: null }] : null),
    graphics: editorial?.graphics ?? null,
    carousels: editorial?.carousels ?? (editorial?.carousel ? [editorial.carousel] : null),
    scripts: video?.scripts ?? (video?.script ? [video.script] : null),
    shorts: video?.shorts?.cuts ?? null,
  };
}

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
