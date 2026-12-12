import "@/test/set-env";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { readDraftPreflightMeta } from "@/app/(app)/planner/ScheduleControls";
import {
  isPublishable,
  isReel,
  isYouTubeShort,
  isYouTubeVideo,
  publishedAddress,
  supportsFirstComment,
} from "@/lib/accounts";
import { publishingApi } from "@/lib/geekapi/publishing/api";
import { draftSchema } from "@/lib/geekapi/runs/api";
import { plannedShortsResultSchema, videoShortSchema } from "@/lib/geekapi/video/types";
import { formatPublishingRefusal, postTypeWords } from "@/lib/words";

const ROOT = process.cwd();

const SPRINT_2_FILES = [
  "components/videos/ShortsStudioPanel.tsx",
  "components/videos/ShortDraftsModal.tsx",
  "components/videos/VideoStudioClient.tsx",
  "components/videos/YouTubeDraftModal.tsx",
  "app/(app)/planner/DraftCard.tsx",
  "app/(app)/planner/PlannerListBoard.tsx",
  "app/(app)/planner/ScheduleControls.tsx",
  "app/(app)/planner/page.tsx",
  "lib/accounts.ts",
  "lib/words.ts",
];

describe("Sprint 2: Video Shorts, Planner YouTube URL Gate & Multi-Platform Scheduling", () => {
  test("validates videoShortSchema and plannedShortsResultSchema payloads and rejects invalid fields", () => {
    const nativeShort = videoShortSchema.parse({
      id: "short-1",
      workspaceId: "ws-1",
      videoProjectId: "proj-1",
      title: "Stop chasing late invoices",
      hookText: "One checklist fixes month-end.",
      sourceMode: "native_scenes",
      sceneIds: ["scene-1", "scene-2"],
      startMs: null,
      endMs: null,
      cropMode: "native_vertical",
      captionStyle: "bold_brand",
      ctaText: "Watch the full guide on YouTube",
      localProjectPath: null,
      outputMediaId: "media-short-1",
      thumbnailMediaId: "media-thumb-1",
      status: "rendered",
      createdAt: "2026-12-12T10:00:00Z",
      updatedAt: "2026-12-12T10:05:00Z",
    });
    assert.equal(nativeShort.status, "rendered");
    assert.equal(nativeShort.cropMode, "native_vertical");

    const croppedShort = videoShortSchema.parse({
      id: "short-2",
      workspaceId: "ws-1",
      videoProjectId: "proj-1",
      title: "Split highlight clip",
      hookText: "Watch how fast this runs.",
      sourceMode: "video_crop",
      sceneIds: [],
      startMs: 12000,
      endMs: 42000,
      cropMode: "branded_split",
      captionStyle: "clean_lower_third",
      ctaText: null,
      outputMediaId: null,
      thumbnailMediaId: null,
      status: "source_changed",
      createdAt: "2026-12-12T10:00:00Z",
      updatedAt: "2026-12-12T10:06:00Z",
    });
    assert.equal(croppedShort.status, "source_changed");
    assert.equal(croppedShort.startMs, 12000);

    const planned = plannedShortsResultSchema.parse({
      projectId: "proj-1",
      aspectRatio: "9:16",
      scenePadMs: 250,
      shorts: [nativeShort, croppedShort],
    });
    assert.equal(planned.shorts.length, 2);
    assert.equal(planned.aspectRatio, "9:16");

    assert.equal(
      videoShortSchema.safeParse({
        ...nativeShort,
        cropMode: "stretch_fill",
      }).success,
      false,
    );
    assert.equal(
      videoShortSchema.safeParse({
        ...nativeShort,
        startMs: -10,
      }).success,
      false,
    );
    assert.equal(
      plannedShortsResultSchema.safeParse({
        ...planned,
        aspectRatio: "21:9",
      }).success,
      false,
    );
  });

  test("validates draftSchema with sourceVideoProjectId and awaitingYouTubeUrl fields", () => {
    const baseDraft = {
      id: "draft-s2-1",
      workspaceId: "ws-1",
      runId: null,
      method: "video_short",
      platform: "linkedin",
      postType: "short_video",
      title: "Close your books faster",
      bodyText: "Three checks small businesses can run every Friday.",
      mediaId: "media-short-1",
      carouselSlides: null,
      hashtags: null,
      createdAt: "2026-12-12T11:00:00Z",
      updatedAt: "2026-12-12T11:00:00Z",
      linkUrl: null,
      sourceVideoProjectId: "proj-1",
      awaitingYouTubeUrl: true,
      renderPreflightJson: {
        videoShortId: "short-1",
        firstCommentText: "Full guide: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
    };

    const parsed = draftSchema.parse(baseDraft);
    assert.equal(parsed.sourceVideoProjectId, "proj-1");
    assert.equal(parsed.awaitingYouTubeUrl, true);

    const unlocked = draftSchema.parse({
      ...baseDraft,
      awaitingYouTubeUrl: false,
    });
    assert.equal(unlocked.awaitingYouTubeUrl, false);

    // Backwards-compatible when omitted by older endpoints.
    const legacy = draftSchema.parse({
      ...baseDraft,
      sourceVideoProjectId: undefined,
      awaitingYouTubeUrl: undefined,
    });
    assert.equal(legacy.sourceVideoProjectId, undefined);
    assert.equal(legacy.awaitingYouTubeUrl, undefined);

    assert.equal(draftSchema.safeParse({ ...baseDraft, awaitingYouTubeUrl: "yes" }).success, false);
    assert.equal(draftSchema.safeParse({ ...baseDraft, sourceVideoProjectId: "" }).success, false);
  });

  test("enforces Sprint 2 copy rules: zero em dashes and zero en dashes across Sprint 2 files", () => {
    const emDash = String.fromCharCode(0x2014);
    const enDash = String.fromCharCode(0x2013);

    for (const relPath of SPRINT_2_FILES) {
      const content = readFileSync(join(ROOT, relPath), "utf8");
      assert.equal(content.includes(emDash), false, `${relPath} must not contain an em dash`);
      assert.equal(content.includes(enDash), false, `${relPath} must not contain an en dash`);
    }
  });

  test("verifies multi-platform publishing contracts, preflight parsing, and LiveRefresh wiring", async () => {
    assert.equal(postTypeWords("video_long_form"), "Long-form video");
    assert.equal(isPublishable("video_long_form"), true);
    assert.equal(isPublishable("short_video"), true);
    assert.equal(isPublishable("graphic"), true);

    assert.equal(isYouTubeVideo("video_long_form", "youtube"), true);
    assert.equal(isYouTubeVideo("short_video", "youtube"), true);
    assert.equal(isYouTubeVideo("short_video", "linkedin"), false);
    assert.equal(isYouTubeShort("video_long_form", "youtube"), false);

    assert.equal(supportsFirstComment("linkedin"), true);
    assert.equal(supportsFirstComment("facebook"), true);
    assert.equal(supportsFirstComment("instagram"), false);
    assert.equal(supportsFirstComment("google_business"), false);
    assert.equal(supportsFirstComment("youtube"), false);

    assert.equal(isReel("short_video", "facebook"), true);
    assert.equal(isReel("short_video", "instagram"), true);
    assert.equal(isReel("short_video", "linkedin"), false);
    assert.equal(isReel("video_long_form", "youtube"), false);

    assert.equal(
      publishedAddress("youtube", "dQw4w9WgXcQ", "video_long_form"),
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    assert.equal(
      publishedAddress("youtube", "dQw4w9WgXcQ", "short_video"),
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    );

    const ytMeta = readDraftPreflightMeta({
      youtubePrivacy: "public",
      youtubeMadeForKids: false,
      youtubeAlteredContent: false,
    });
    assert.deepEqual(ytMeta, {
      firstCommentText: null,
      youTubePrivacy: "public",
      youTubeMadeForKids: false,
      youTubeAlteredContent: false,
    });

    const liMeta = readDraftPreflightMeta(
      JSON.stringify({
        videoShortId: "short-1",
        firstCommentText: "Watch the full walkthrough: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      }),
    );
    assert.equal(liMeta.firstCommentText, "Watch the full walkthrough: https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.equal(liMeta.youTubePrivacy, "");
    assert.equal(liMeta.youTubeMadeForKids, null);
    assert.equal(liMeta.youTubeAlteredContent, null);

    assert.deepEqual(readDraftPreflightMeta("not-json"), {
      firstCommentText: null,
      youTubePrivacy: "",
      youTubeMadeForKids: null,
      youTubeAlteredContent: null,
    });

    const refusal = formatPublishingRefusal("awaiting_youtube_url");
    assert.match(refusal, /parent YouTube video URL/i);
    assert.equal(refusal.includes(String.fromCharCode(0x2014)), false);
    assert.equal(refusal.includes(String.fromCharCode(0x2013)), false);

    // Planner subscribes to ProjectUpdated in both calendar and list views for live YouTube URL backfill.
    const plannerPage = readFileSync(join(ROOT, "app/(app)/planner/page.tsx"), "utf8");
    const liveRefreshMatches = plannerPage.match(/<LiveRefresh\s+events=\{\[[^\]]*"ProjectUpdated"[^\]]*\]\}\s*\/>/g) ?? [];
    assert.equal(liveRefreshMatches.length, 2, "Planner calendar and list views must both subscribe to ProjectUpdated");

    // publishingApi forwards allowWithoutYouTubeUrl, firstCommentText, and youTube disclosures verbatim.
    const captured: Array<{ path: string; body: Record<string, unknown> }> = [];
    const api = publishingApi(async (path, init) => {
      captured.push({ path, body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
      return new Response(
        JSON.stringify({
          id: "post-1",
          workspaceId: "ws-1",
          draftId: "draft-1",
          platform: "linkedin",
          postType: "short_video",
          title: "Clip",
          bodyText: "Caption",
          mediaId: "media-1",
          carouselSlides: null,
          hashtags: null,
          status: "scheduled",
          scheduledFor: "2026-12-14T15:00:00Z",
          publishedAt: null,
          errorMessage: null,
          createdAt: "2026-12-12T12:00:00Z",
          updatedAt: "2026-12-12T12:00:00Z",
          accountId: "acc-li",
          platformPostId: null,
          preparedAt: null,
          youTubePrivacy: null,
          youTubeMadeForKids: null,
          youTubeAlteredContent: null,
          linkUrl: null,
          failureKind: null,
          firstCommentText: "Full video: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    await api.schedule({
      draftId: "draft-1",
      accountId: "acc-li",
      scheduledFor: "2026-12-14T15:00:00Z",
      firstCommentText: "Full video: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      allowWithoutYouTubeUrl: true,
    });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].path, "/api/publishing/posts");
    assert.equal(captured[0].body.allowWithoutYouTubeUrl, true);
    assert.equal(captured[0].body.firstCommentText, "Full video: https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });
});
