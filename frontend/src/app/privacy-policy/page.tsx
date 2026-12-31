import type { Metadata } from "next";
import { LegalSection, PublicLegalPage } from "@/components/public-legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Learn how AdSyntra collects, uses, stores and protects account, Google Ads and Meta Ads data.",
  robots: { index: true, follow: true },
};

const lastUpdated = "29 December 2026";

export default function PrivacyPolicyPage() {
  return (
    <PublicLegalPage
      title="Privacy Policy"
      summary="This Privacy Policy explains how AdSyntra handles information when you visit our website, create an account, connect advertising platforms or use our workspace."
      lastUpdated={lastUpdated}
    >
      <LegalSection title="1. About this policy">
        <p>
          AdSyntra is a web-based workspace designed to help users connect and
          manage Google Ads and Meta Ads accounts and work with advertising
          campaigns, creative assets, audiences, conversions, reporting and
          related account information. In this policy, “AdSyntra”, “we”, “us”
          and “our” refer to the AdSyntra service.
        </p>
        <p>
          For privacy questions or requests concerning your information, contact
          us at{" "}
          <a href="mailto:adsyntra971@gmail.com">
            adsyntra971@gmail.com
          </a>
          . Please do not email passwords, access tokens, refresh tokens or other
          credentials.
        </p>
      </LegalSection>

      <LegalSection title="2. Information we collect">
        <p>Depending on the features you use, we may collect or process:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>
            <strong>Account and profile information:</strong> your sign-in
            identifier, email address, name, profile image and account
            preferences. Authentication is provided through Clerk.
          </li>
          <li>
            <strong>Google Ads information:</strong> the Google identity and
            permissions you authorize, accessible advertising account
            identifiers and names, account settings, campaign and ad
            information, performance metrics, creative and asset information,
            audience or conversion resources, and billing or spend information
            that you choose to view through AdSyntra.
          </li>
          <li>
            <strong>Meta Ads information:</strong> the Meta identity and
            permissions you authorize, accessible Business and advertising
            assets, ad account and Page details, campaigns, ad sets, ads,
            creatives, audiences, conversion resources and performance or
            billing information available to the connected account.
          </li>
          <li>
            <strong>Workspace content:</strong> business details, campaign
            settings, text, prompts, audience selections, conversion settings
            and other information you enter or create in AdSyntra.
          </li>
          <li>
            <strong>Uploaded files:</strong> images, logos and videos that you
            upload to the Asset Library or provide for an advertising workflow.
          </li>
          <li>
            <strong>Technical and diagnostic information:</strong> information
            that may be generated when you use a website or hosted application,
            such as IP address, browser and device details, request timestamps,
            security events and error diagnostics, depending on the hosting and
            infrastructure configuration.
          </li>
        </ul>
        <p>
          We request provider permissions for the features being connected.
          The actual information available to AdSyntra depends on the scopes
          granted by you, your provider account roles and the relevant
          provider's API.
        </p>
      </LegalSection>

      <LegalSection title="3. How we use information">
        <p>We use information for purposes related to operating AdSyntra, including:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>Creating and securing your AdSyntra account and maintaining your session.</li>
          <li>Connecting to Google Ads and Meta Ads after you authorize access.</li>
          <li>Discovering the advertising accounts and business assets available to you.</li>
          <li>Displaying account, campaign, ad, audience, conversion, performance, spend and billing information you request.</li>
          <li>Carrying out campaign, creative, asset or account actions that you initiate or expressly confirm.</li>
          <li>Storing workspace settings and files so that the relevant features can work.</li>
          <li>Providing support, investigating errors, protecting the service and complying with legal obligations.</li>
        </ul>
        <p>
          We do not sell personal information or use connected advertising
          account data to build advertising profiles for AdSyntra's own
          advertising.
        </p>
      </LegalSection>

      <LegalSection title="4. Google API data and Limited Use">
        <p>
          When you connect Google Ads, AdSyntra accesses Google API data only
          within the permissions you grant and to provide the advertising
          account, campaign, creative, audience, conversion, reporting and
          related features that are visible in the AdSyntra interface and that
          you choose to use.
        </p>
        <p>
          <strong>
            AdSyntra's use and transfer of information received from Google
            APIs will adhere to the Google API Services User Data Policy,
            including the Limited Use requirements.
          </strong>
        </p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>
            Google API data is used to provide or improve the user-facing
            features described in this policy and is not sold, used for
            third-party advertising, retargeting or credit-worthiness
            determinations.
          </li>
          <li>
            We do not use Google API data to train or improve general-purpose
            artificial intelligence or machine-learning models.
          </li>
          <li>
            We do not permit routine human access to Google API data. A
            person may access specific data only where you have given
            affirmative permission for a specific support request, where
            necessary to investigate a security issue or abuse, or where
            required by law.
          </li>
          <li>
            We do not transfer Google API data to third parties except where
            permitted by the Limited Use requirements, such as when necessary
            to provide a feature you requested with your consent, protect the
            service, or comply with law.
          </li>
        </ul>
        <p>
          Read the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noreferrer"
          >
            Google API Services User Data Policy
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="5. Meta platform information">
        <p>
          When you connect Meta, we use the access and business permissions
          granted during Meta authorization to provide the Meta-related
          features you select, such as discovering accounts and assets,
          managing advertising resources, and viewing available measurement
          information. Your access may depend on Meta's app mode, permission
          review, account status, business roles and API availability.
        </p>
        <p>
          AdSyntra does not sell Meta account information. Actions performed
          through Meta APIs remain subject to Meta's terms, developer policies
          and the permissions of the connected Meta identity.
        </p>
      </LegalSection>

      <LegalSection title="6. OAuth credentials and security">
        <p>
          Provider access and refresh tokens are stored in the backend in
          encrypted form using AES-256-GCM. The provider connection model
          excludes encrypted credential fields from ordinary database
          selection and removes them when a connection record is serialized
          through that model.
        </p>
        <p>
          We use technical and organizational safeguards intended to protect
          information, including server-side credential handling, access
          controls and diagnostic practices. No internet transmission or
          storage method can be guaranteed to be completely secure.
        </p>
      </LegalSection>

      <LegalSection title="7. When information may be shared">
        <p>We may share or transmit information only as needed for the purposes described here:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>
            <strong>At your direction:</strong> with Google or Meta when you
            connect an account or ask AdSyntra to read, create, update or
            publish an advertising resource through that platform.
          </li>
          <li>
            <strong>Service providers:</strong> with providers that support
            authentication, hosting, database, file storage, security or
            operation of AdSyntra, limited to the service they provide.
          </li>
          <li>
            <strong>AI features:</strong> depending on the feature, the
            configured text or image-generation provider may process the
            business-profile fields, advertiser-provided campaign brief or
            instructions, limited public website evidence excerpts, creative
            brief and image-generation prompt, selected product or style
            details, template facts or aggregated campaign-performance
            context needed to generate the requested result. AdSyntra does not
            intentionally include provider access/refresh tokens, API keys, passwords
            or raw customer/contact lists in AI prompt or task-payload content.
            Server-side provider credentials used to authenticate outbound
            requests are supplied only in provider authorization headers and
            are not included in prompts. Input screening rejects common
            credential fields, token formats and structured contact-list
            inputs before text or image requests. Text-AI responses containing prohibited
            credentials or raw contact-list data are discarded. These checks
            cannot identify every secret pasted into ordinary text.
            Do not submit passwords, credentials, customer contact lists or
            information you are not authorized to share. The configured model
            provider processes submitted inputs under its own applicable
            privacy, retention and service terms. Google API data is not used
            to train general-purpose AI models.
          </li>
          <li>
            <strong>Legal and safety reasons:</strong> where disclosure is
            required by law or reasonably necessary to protect users, the
            service, or the rights and safety of others.
          </li>
          <li>
            <strong>Business changes:</strong> in connection with a proposed
            merger, acquisition or transfer of service assets, only where
            permitted by applicable law and the relevant provider data
            policies, including any required user consent.
          </li>
        </ul>
        <p>
          We do not sell personal information, provider credentials or
          advertising account data.
        </p>
      </LegalSection>

      <LegalSection title="8. Storage and international processing">
        <p>
          AdSyntra's web application is hosted through Vercel. Account,
          provider-connection, advertising and workspace records are processed
          by the backend and database services configured for the application.
          Uploaded media is stored in the backend's configured asset storage.
          The service providers involved may process information in countries
          other than the country where you live.
        </p>
        <p>
          Storage locations and infrastructure providers may change as the
          service develops. Where required, we use appropriate safeguards for
          international processing.
        </p>
      </LegalSection>

      <LegalSection title="9. Retention">
        <p>
          We retain information for as long as it is needed to provide the
          features you use, maintain account and security records, resolve
          disputes, enforce agreements or meet legal obligations. Provider
          information may also remain in workspace records after a provider
          permission is revoked, where it is needed for historical context or
          lawful record keeping.
        </p>
        <p>
          Retention periods can differ by data type and provider. We do not
          promise that revoking a provider token automatically removes every
          previously stored account record or uploaded file.
        </p>
        <p>
          For registered text-AI features, AdSyntra's shared gateway does not
          store raw prompts or generated response text in its usage ledger or
          structured outcome logs. The ledger records task and prompt/schema
          identifiers, a hashed user identifier, request ID, model, request
          outcome, retry count, latency, token usage and an optional cost
          estimate. Its in-memory entries have a 30-day expiry cap and may be
          cleared earlier when the API process restarts. Operational log
          retention is controlled separately by the hosting/logging platform.
        </p>
        <p>
          Some temporary, owner-scoped caches may hold only extracted public
          website evidence (not raw HTML) for up to one hour by default, or a
          validated template-ranking result for up to one minute. These caches
          are held in process memory and may clear earlier on restart. The
          gateway itself does not save generated drafts, reports or creative
          outputs; the product feature that receives an output manages any
          saved workspace draft, report or asset under the applicable
          application-record retention rules.
        </p>
        <p>
          Model-provider processing and retention, including image-generation
          providers, are separate from AdSyntra's application-side caches and
          telemetry. Provider-side retention, deletion and model-training
          controls depend on the exact configured provider/model and its
          applicable terms and settings; AdSyntra does not represent that
          every provider immediately deletes submitted inputs.
        </p>
      </LegalSection>

      <LegalSection title="10. Your choices, revoking access and data requests">
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>
            You can stop using a connected provider and revoke AdSyntra's
            authorization through the security or connected-app settings of
            your Google or Meta account.
          </li>
          <li>
            You can request access to, correction of or deletion of your
            AdSyntra information by emailing{" "}
            <a href="mailto:adsyntra971@gmail.com">
              adsyntra971@gmail.com
            </a>
            . Include the email address associated with your AdSyntra account
            and describe the request. Do not include passwords or tokens.
          </li>
          <li>
            The current application does not yet provide an automated
            self-service account deletion control. Contact us by email for an
            account or data deletion request. We will review the request and
            handle it subject to applicable law, provider requirements,
            security needs and records that must be retained.
          </li>
        </ul>
        <p>
          Revoking access with Google or Meta prevents future access through
          that authorization, but does not by itself delete information
          already stored in AdSyntra. Contact us separately when you also want
          stored AdSyntra data reviewed for deletion.
        </p>
      </LegalSection>

      <LegalSection title="11. Cookies and similar technologies">
        <p>
          AdSyntra and its authentication provider may use essential cookies
          or similar technologies to maintain sign-in sessions, protect
          accounts, remember necessary preferences and keep the application
          working. Blocking these technologies may prevent some features from
          working correctly. Browser settings can be used to manage cookies.
        </p>
      </LegalSection>

      <LegalSection title="12. Children's privacy">
        <p>
          AdSyntra is intended for business and professional use and is not
          directed to children. You must be at least 18 years old to create or
          use an account. We do not knowingly seek to collect personal
          information from children.
        </p>
      </LegalSection>

      <LegalSection title="13. Changes to this policy">
        <p>
          We may update this policy when the service, provider integrations or
          legal requirements change. The updated version will be published on
          this page with a revised “Last updated” date. Where a change
          materially affects the way we use connected provider data, we will
          provide additional notice and seek consent where required.
        </p>
      </LegalSection>

      <LegalSection title="14. Contact">
        <p>
          For privacy questions, access or correction requests, or account
          deletion requests, contact:
        </p>
        <p>
          <strong>AdSyntra</strong>
          <br />
          Email:{" "}
          <a href="mailto:adsyntra971@gmail.com">
            adsyntra971@gmail.com
          </a>
        </p>
      </LegalSection>
    </PublicLegalPage>
  );
}
