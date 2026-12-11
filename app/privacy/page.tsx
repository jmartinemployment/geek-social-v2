import type { Metadata } from "next";
import Link from "next/link";
import { SiteNavbar } from "@/components/SiteNavbar";
import { PageFrame, Panel } from "@/components/ui";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Geek-Social by Geek @ Your Spot LLC accesses, stores, protects, and deletes connected social media account data for Google/YouTube, Meta (Facebook and Instagram), and LinkedIn.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="flex flex-1 flex-col font-(family-name:--font-figtree)">
      <SiteNavbar />
      <main className="flex-1 bg-ground">
        <PageFrame
          title="Privacy Policy"
          intro="Geek-Social (including Geek-Social-v2) is operated by Geek @ Your Spot LLC. Effective date: December 11, 2026."
          actions={
            <Link href="/terms" className="inline-flex items-center rounded-[4px] border border-white/40 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10">
              Terms of Service
            </Link>
          }
        >
          <div className="mx-auto max-w-4xl space-y-6">
            <Panel title="1. Scope and Operator">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  This Privacy Policy explains how <strong>Geek @ Your Spot LLC</strong> (&quot;we&quot;, &quot;our&quot;,
                  or &quot;us&quot;) collects, uses, stores, protects, and deletes information when you use{" "}
                  <strong>Geek-Social</strong> to plan, review, approve, and publish content to connected social media
                  accounts on LinkedIn, Facebook Pages, Instagram Professional accounts, and YouTube.
                </p>
                <p>
                  If you have questions about this policy or wish to exercise your privacy rights, contact us at{" "}
                  <a href="mailto:privacy@geekatyourspot.com" className="font-semibold text-brand-ocean-blue underline">
                    privacy@geekatyourspot.com
                  </a>{" "}
                  or{" "}
                  <a href="mailto:support@geekatyourspot.com" className="font-semibold text-brand-ocean-blue underline">
                    support@geekatyourspot.com
                  </a>
                  .
                </p>
              </div>
            </Panel>

            <Panel title="2. Data Accessed, Collected, and Used">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>We access and store only the information required to operate the features you explicitly authorize:</p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>
                    <strong>Workspace and Identity Data:</strong> Your account identifier, name, email address (provided
                    via GeekOAuth), workspace membership role, Brand Brain profile, copy policy rules, and approved brand
                    facts.
                  </li>
                  <li>
                    <strong>Connected Platform Accounts and Tokens:</strong> Platform account IDs, display names,
                    authorized OAuth scopes, token expiration timestamps, and encrypted OAuth access/refresh tokens for
                    LinkedIn Pages and Profiles, Facebook Pages, Instagram Professional accounts, and YouTube channels.
                    Tokens are encrypted at rest with key-versioned AES-256-GCM bound to your workspace and account ID.
                  </li>
                  <li>
                    <strong>Drafts, Approvals, and Scheduled Posts:</strong> Post captions, titles, media references,
                    first comments, UTM parameters, review comments, approval audit trails, and publishing outcomes.
                  </li>
                  <li>
                    <strong>Platform Engagement Records:</strong> When engagement features are active, incoming comments,
                    reply drafts, and action logs needed for human-approved responses.
                  </li>
                </ul>
              </div>
            </Panel>

            <Panel title="3. Google API Services and YouTube API Services Disclosure">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Geek-Social uses <strong>YouTube API Services</strong> to connect YouTube channels you own or manage,
                  upload user-approved videos and Shorts, set scheduled publish times, and upload custom thumbnails via
                  the <code className="font-mono text-xs">https://www.googleapis.com/auth/youtube.force-ssl</code> scope.
                </p>
                <p className="rounded-[3px] border border-line bg-ground p-3 font-medium">
                  Geek-Social&apos;s use and transfer of information received from Google APIs to any other app will
                  adhere to the{" "}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-brand-ocean-blue underline"
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements.
                </p>
                <p>
                  By connecting a YouTube channel or using YouTube features in Geek-Social, you acknowledge the following
                  Google and YouTube policies and controls:
                </p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>
                    <strong>Google Privacy Policy:</strong>{" "}
                    <a
                      href="https://policies.google.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ocean-blue underline"
                    >
                      https://policies.google.com/privacy
                    </a>
                  </li>
                  <li>
                    <strong>YouTube Terms of Service:</strong>{" "}
                    <a
                      href="https://www.youtube.com/t/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ocean-blue underline"
                    >
                      https://www.youtube.com/t/terms
                    </a>
                  </li>
                  <li>
                    <strong>Revoking Google Permissions:</strong> You can revoke Geek-Social&apos;s access to your Google
                    account at any time via{" "}
                    <a
                      href="https://security.google.com/settings/security/permissions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ocean-blue underline"
                    >
                      Google Security Settings (https://security.google.com/settings/security/permissions)
                    </a>
                    , or by disconnecting the channel on the Geek-Social Accounts page (which automatically calls
                    Google&apos;s token revocation endpoint before deleting stored tokens and scheduled posts).
                  </li>
                </ul>
                <p>
                  <strong>Important note on YouTube deletion:</strong> Deleting or disconnecting your channel or data in
                  Geek-Social removes Geek-Social&apos;s stored tokens, drafts, and scheduling records, and does not
                  delete videos, comments, or other data already published on YouTube.
                </p>
              </div>
            </Panel>

            <Panel title="4. Meta (Facebook Pages & Instagram Professional) Data Deletion">
              <div id="delete" className="scroll-mt-24 space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Geek-Social connects Facebook Pages and linked Instagram Professional accounts through Facebook Login
                  for Business. You can delete your Meta data from Geek-Social at any time using either method below:
                </p>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    <strong>Inside Geek-Social:</strong> Open <code className="font-mono text-xs">/accounts</code> and
                    select <strong>Disconnect</strong> next to your Facebook Page or Instagram Professional account.
                    Geek-Social unsubscribes Page webhooks and immediately deletes the connected account record,
                    encrypted OAuth token, un-sent scheduled posts, comments, reply drafts, and action logs.
                  </li>
                  <li>
                    <strong>From Facebook Settings (Automated Data Deletion &amp; Deauthorize Callbacks):</strong> Open
                    Facebook Settings &gt; Security and Login &gt; Business Integrations (or Apps and Websites), select{" "}
                    <strong>Geek-Social</strong>, and choose <strong>Remove</strong> or request data deletion. Meta calls
                    our live automated webhooks:
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      <li>
                        Data Deletion Callback:{" "}
                        <code className="font-mono text-xs">
                          POST https://geek-api.geekatyourspot.com/api/social/webhooks/meta/data-deletion
                        </code>
                      </li>
                      <li>
                        Deauthorize Callback:{" "}
                        <code className="font-mono text-xs">
                          POST https://geek-api.geekatyourspot.com/api/social/webhooks/meta/deauthorize
                        </code>
                      </li>
                      <li>
                        Deletion Confirmation Status:{" "}
                        <code className="font-mono text-xs">
                          GET https://geek-api.geekatyourspot.com/api/social/webhooks/meta/data-deletion-status?code=&lt;confirmation_code&gt;
                        </code>
                      </li>
                    </ul>
                  </li>
                </ol>
                <p>
                  Every incoming Meta callback is verified with HMAC-SHA256 against our Meta App Secret before any action
                  is taken. When verified, Geek-Social removes all Facebook Page and Instagram records associated with
                  that Meta user ID across both legacy and current publishing tables, and returns a confirmation code
                  that you can use at the status endpoint above to verify completion. Confirmation status records contain
                  no personal identifiers and are automatically purged after 30 days.
                </p>
                <p>
                  If you no longer have access to your account and need manual verification of deletion, email{" "}
                  <a href="mailto:privacy@geekatyourspot.com" className="font-semibold text-brand-ocean-blue underline">
                    privacy@geekatyourspot.com
                  </a>{" "}
                  with your workspace name or Meta confirmation code.
                </p>
              </div>
            </Panel>

            <Panel title="5. Data Retention, Workspace Isolation, and AI Commitments">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>Geek @ Your Spot LLC enforces strict, automated retention and isolation rules in production code:</p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>
                    <strong>30-Day Rolling Engagement Purge:</strong> Connected platform engagement records, comments,
                    reply drafts, action logs, completed held posts, Meta deletion status receipts, and diagnostic step
                    failures are automatically purged on a rolling 30-day schedule.
                  </li>
                  <li>
                    <strong>LinkedIn 48-Hour / 24-Hour Retention Purge:</strong> LinkedIn comment text is automatically
                    purged within 48 hours of retrieval, and LinkedIn commenter profile metadata is purged within 24
                    hours in accordance with LinkedIn API terms.
                  </li>
                  <li>
                    <strong>Zero Cross-Tenant Aggregation:</strong> Every workspace is isolated by workspace ID in
                    authentication, storage queries, token encryption associated data, and real-time updates. We never
                    pool, benchmark, or aggregate one customer&apos;s social data across other tenants.
                  </li>
                  <li>
                    <strong>Zero AI Model Training on Customer Social Data:</strong> We never use your connected social
                    media posts, comments, tokens, analytics, Brand Brain rules, or workspace files to train or fine-tune
                    foundation or third-party AI models. Where you choose to run AI-assisted drafting inside a workspace,
                    requests are sent only under zero-training API agreements and every output requires human review
                    before publishing.
                  </li>
                </ul>
              </div>
            </Panel>

            <Panel title="6. Security and Changes to This Policy">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  We protect credentials and customer data using HTTPS/TLS in transit, ES256 signed service-to-service
                  tokens, persistent Data Protection key storage for OAuth state integrity, key-versioned AES-256-GCM
                  encryption for stored platform tokens, and role-based access control for workspace members.
                </p>
                <p>
                  We may update this Privacy Policy as platform requirements or product capabilities evolve. Material
                  updates will be reflected by the effective date at the top of this page.
                </p>
              </div>
            </Panel>
          </div>
        </PageFrame>
      </main>
    </div>
  );
}
