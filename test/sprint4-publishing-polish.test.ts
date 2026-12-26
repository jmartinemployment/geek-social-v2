import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isInstagramCarousel, isPublishable, PUBLISHABLE_POST_TYPES, supportsFirstComment } from "@/lib/accounts";
import { firstCommentCount, firstCommentHints } from "@/lib/draft-edit";
import { publishingApi } from "@/lib/geekapi/publishing/api";
import { QUOTA_REFUSAL_CODES } from "@/lib/geekapi/publishing/types";
import { buildUtmPreview, normalizeUtmParams, normalizeUtmValue, parseUtmParams } from "@/lib/utm";
import { firstCommentStatusWords, formatPublishingRefusal, postTypeWords } from "@/lib/words";

describe("Sprint 4: first comments, UTM preview, IG carousels, and Zod contract parsing", () => {
  it("supports Instagram carousel_images scheduling eligibility and labels", () => {
    assert.ok((PUBLISHABLE_POST_TYPES as readonly string[]).includes("carousel_images"));
    assert.equal(isPublishable("carousel_images"), true);
    assert.equal(isInstagramCarousel("carousel_images", "instagram"), true);
    assert.equal(isInstagramCarousel("carousel_images", "linkedin"), false);
    assert.equal(postTypeWords("carousel_images"), "Photo carousel");
  });

  it("validates first-comment support, live guardrail hints, and character count", () => {
    assert.equal(supportsFirstComment("linkedin"), true);
    assert.equal(supportsFirstComment("facebook"), true);
    assert.equal(supportsFirstComment("instagram"), false);
    assert.equal(supportsFirstComment("youtube"), false);

    assert.deepEqual(firstCommentHints("", "linkedin"), []);
    assert.deepEqual(firstCommentHints("Full guide is linked in the post above.", "linkedin"), []);
    assert.deepEqual(firstCommentHints("Read this - now", "facebook"), [
      "It uses a hyphen as a dash. Use a comma, a colon or a full stop instead.",
    ]);
    assert.deepEqual(firstCommentHints("Built for SMBs.", "linkedin"), ["It says SMB. Say small businesses."]);
    assert.equal(firstCommentCount("Hello", "linkedin"), "5 / 3000 characters");
    assert.equal(firstCommentStatusWords("published"), "First comment posted");
    assert.equal(firstCommentStatusWords("failed"), "First comment failed");
    assert.equal(firstCommentStatusWords("pending"), "First comment pending");
  });

  it("builds deterministic standardized UTM previews, parses canonical/short keys, and excludes Instagram", () => {
    const draftId = "44444444-4444-4444-4444-444444444444";
    const built = buildUtmPreview("https://geekatyourspot.com/pricing?ref=nav&utm_source=old#plans", "linkedin", draftId, {
      campaign: "  Q4 Launch  ",
      term: "Small Business",
    });

    assert.ok(built);
    assert.ok(built.startsWith("https://geekatyourspot.com/pricing?"));
    assert.ok(built.includes("ref=nav"));
    assert.ok(built.includes("utm_source=linkedin"));
    assert.ok(built.includes("utm_medium=social"));
    assert.ok(built.includes("utm_campaign=q4-launch"));
    assert.ok(built.includes(`utm_content=${draftId}`));
    assert.ok(built.includes("utm_term=small-business"));
    assert.ok(!built.includes("utm_source=old"));
    assert.ok(built.endsWith("#plans"));

    assert.equal(normalizeUtmValue("  Spring  Promo "), "spring-promo");
    assert.deepEqual(
      parseUtmParams({ utm_source: "LinkedIn Page", utm_medium: "Organic Social", utm_campaign: "Q4 Launch" }),
      { source: "linkedin-page", medium: "organic-social", campaign: "q4-launch" },
    );
    assert.deepEqual(normalizeUtmParams({ campaign: "  Launch Day ", source: "  " }), { campaign: "launch-day" });
    assert.equal(normalizeUtmParams({ campaign: "   " }), null);

    // Instagram must never receive a caption URL preview.
    assert.equal(buildUtmPreview("https://geekatyourspot.com/pricing", "instagram", draftId), null);
    assert.equal(buildUtmPreview(null, "linkedin", draftId), null);
  });

  it("formats quota and pre-publish refusal codes cleanly", () => {
    assert.deepEqual([...QUOTA_REFUSAL_CODES], ["PLATFORM_DAILY_QUOTA_REACHED", "QUOTA_EXCEEDED"]);
    assert.ok(formatPublishingRefusal("PLATFORM_DAILY_QUOTA_REACHED: cap hit").includes("YouTube daily quota reached"));
    assert.ok(formatPublishingRefusal("QUOTA_EXCEEDED: 50/50").includes("Instagram 24-hour publishing limit reached"));
    assert.ok(formatPublishingRefusal("CONTENT_HASH_MISMATCH").includes("pre-publish hash verification"));
  });

  it("parses Sprint 4 post fields via publishingApi Zod schema", async () => {
    const payload = {
      id: "post-1",
      workspaceId: "ws-1",
      draftId: "draft-1",
      platform: "linkedin",
      postType: "authority_post",
      title: null,
      bodyText: "Clean post text.",
      mediaId: null,
      carouselSlides: null,
      hashtags: ["Accounting", "Payroll", "Taxes"],
      status: "published",
      scheduledFor: "2026-12-12T14:00:00Z",
      publishedAt: "2026-12-12T14:00:02Z",
      errorMessage: null,
      failureKind: null,
      createdAt: "2026-12-11T14:00:00Z",
      updatedAt: "2026-12-12T14:00:02Z",
      accountId: "acc-1",
      platformPostId: "urn:li:share:123",
      preparedAt: null,
      youTubePrivacy: null,
      youTubeMadeForKids: null,
      youTubeAlteredContent: null,
      linkUrl: "https://geekatyourspot.com/guide",
      firstCommentText: "Template link in post.",
      firstCommentPlatformId: "urn:li:comment:999",
      firstCommentStatus: "published",
      utmParamsJson: { utm_source: "linkedin", utm_medium: "social", utm_campaign: "q4" },
      validationContentHash: "sha256:abcdef0123456789",
      mediaPreflightJson: {
        passed: true,
        platform: "linkedin",
        postType: "authority_post",
        checkedAtUtc: "2026-12-11T14:00:00Z",
        checksRun: ["linkedin_text_present"],
        violations: [],
      },
    };

    const api = publishingApi(async () => new Response(JSON.stringify([payload]), { status: 200 }));
    const posts = await api.posts(10);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].firstCommentStatus, "published");
    assert.equal(posts[0].firstCommentPlatformId, "urn:li:comment:999");
    assert.equal(posts[0].utmParamsJson?.utm_campaign, "q4");
    assert.equal(posts[0].validationContentHash, "sha256:abcdef0123456789");
    assert.equal(posts[0].mediaPreflightJson?.passed, true);
  });
});
