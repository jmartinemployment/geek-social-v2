import type { Metadata } from "next";
import Link from "next/link";
import { SiteNavbar } from "@/components/SiteNavbar";
import { PageFrame, Panel, buttonClass } from "@/components/ui";
import { getTenantBrand } from "@/lib/tenant/brand-config";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms of Service governing platform access and social publishing integrations.",
};

export default function TermsOfServicePage() {
  const brand = getTenantBrand();
  const appLabel = brand.slug === "default" && !brand.hidePoweredBy ? "Geek-Social" : brand.appName;
  return (
    <div className="flex flex-1 flex-col font-(family-name:--font-figtree)">
      <SiteNavbar />
      <main className="flex-1 bg-ground">
        <PageFrame
          title="Terms of Service"
          intro={`Terms governing access to and use of ${appLabel} by ${brand.companyLegalName}. Effective date: December 11, 2026.`}
          actions={
            <Link href="/privacy" className={`${buttonClass.secondary} no-underline`}>
              Privacy Policy
            </Link>
          }
        >
          <div className="mx-auto max-w-4xl space-y-6">
            <Panel title="1. Agreement to Terms">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  These Terms of Service (&quot;Terms&quot;) form a binding agreement between you (or the organization
                  you represent) and <strong>{brand.companyLegalName}</strong> (&quot;we&quot;, &quot;our&quot;, or
                  &quot;us&quot;) governing your use of <strong>{appLabel}</strong> and its
                  related APIs and services. By creating a workspace, connecting a social media account, or using{" "}
                  {appLabel}, you agree to these Terms and our{" "}
                  <Link href="/privacy" className="font-semibold text-brand-ocean-blue underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            </Panel>

            <Panel title="2. Accounts, Workspaces, and Role Permissions">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Access to Geek-Social requires an authenticated GeekOAuth account. Workspace owners and administrators
                  are responsible for managing workspace roles (owner, admin, editor, reviewer, client guest), protecting
                  external client review links, and ensuring that every connected social media account is authorized by
                  an account administrator with valid platform permissions.
                </p>
                <p>
                  You are responsible for maintaining the confidentiality of your login credentials and for all actions
                  taken under your workspace.
                </p>
              </div>
            </Panel>

            <Panel title="3. Human Approval and Content Responsibility">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Geek-Social is designed as a human-in-the-loop publishing system. A human reviewer in your workspace
                  must review and explicitly approve every post, media upload, first comment, and reply before it is
                  published to an external network. Editing an approved draft invalidates prior approval and cancels
                  un-sent scheduled posts until re-approved.
                </p>
                <p>
                  You retain ownership of the content, brand rules, and media you provide to Geek-Social, and you are
                  solely responsible for ensuring that your published content complies with applicable laws, intellectual
                  property rights, advertising disclosures, and each target platform&apos;s community and commercial
                  policies.
                </p>
              </div>
            </Panel>

            <Panel title="4. Third-Party Platform Terms (YouTube, Meta, LinkedIn)">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Geek-Social integrates with third-party social networks through their official APIs. Your use of those
                  integrations is subject to each network&apos;s terms and developer policies:
                </p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>
                    <strong>YouTube:</strong> By connecting a YouTube channel or using YouTube upload features in
                    Geek-Social, you agree to be bound by the{" "}
                    <a
                      href="https://www.youtube.com/t/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ocean-blue underline"
                    >
                      YouTube Terms of Service (https://www.youtube.com/t/terms)
                    </a>{" "}
                    and acknowledge the{" "}
                    <a
                      href="https://policies.google.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ocean-blue underline"
                    >
                      Google Privacy Policy
                    </a>
                    .
                  </li>
                  <li>
                    <strong>Meta (Facebook Pages and Instagram Professional):</strong> Your use of Facebook and
                    Instagram integrations is subject to Meta&apos;s Terms of Service, Commercial Terms, and Platform
                    Terms.
                  </li>
                  <li>
                    <strong>LinkedIn (Company Pages and Member Profiles):</strong> Your use of LinkedIn integrations is
                    subject to the LinkedIn User Agreement and LinkedIn Marketing API Terms.
                  </li>
                </ul>
                <p>
                  External networks enforce API rate limits, daily publishing quotas (including shared Google Cloud
                  project YouTube Data API daily quotas), and access permissions. Geek-Social may refuse or defer a
                  scheduled upload when a platform quota or permission check fails closed.
                </p>
              </div>
            </Panel>

            <Panel title="5. Acceptable Use">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>You agree not to use Geek-Social to:</p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>
                    Send spam, deceptive content, unauthorized automation, or artificial engagement manipulation on any
                    network;
                  </li>
                  <li>
                    Circumvent platform rate limits, API terms, content policies, or workspace isolation boundaries;
                  </li>
                  <li>
                    Upload unlawful, infringing, malicious, or deceptive media, or misrepresent altered/synthetic media
                    or made-for-kids disclosures required by YouTube.
                  </li>
                </ul>
              </div>
            </Panel>

            <Panel title="6. Disconnection, Suspension, and Termination">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  You may disconnect any social media account at any time from the Accounts page or via the respective
                  platform&apos;s security settings. Disconnecting removes stored tokens and cancels un-sent scheduled
                  posts in Geek-Social. We may suspend or terminate access to Geek-Social if your use violates these
                  Terms, creates security risk, or threatens platform API standing for other workspaces.
                </p>
              </div>
            </Panel>

            <Panel title="7. Disclaimers and Limitation of Liability">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Geek-Social is provided on an &quot;as is&quot; and &quot;as available&quot; basis. Because delivery
                  depends on third-party social network APIs, review status, and quotas outside our control, we do not
                  guarantee uninterrupted availability of external platform APIs. To the maximum extent permitted by
                  applicable law, Geek @ Your Spot LLC is not liable for indirect, incidental, consequential, or lost
                  profit damages arising from your use of the service or third-party platform outages.
                </p>
              </div>
            </Panel>

            <Panel title="8. Contact">
              <div className="space-y-3 text-sm leading-relaxed text-navy">
                <p>
                  Questions regarding these Terms may be sent to <strong>Geek @ Your Spot LLC</strong> at{" "}
                  <a href="mailto:support@geekatyourspot.com" className="font-semibold text-brand-ocean-blue underline">
                    support@geekatyourspot.com
                  </a>
                  .
                </p>
              </div>
            </Panel>
          </div>
        </PageFrame>
      </main>
    </div>
  );
}
