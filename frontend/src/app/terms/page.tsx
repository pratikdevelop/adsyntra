import type { Metadata } from "next";
import { LegalSection, PublicLegalPage } from "@/components/public-legal-page";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Read the terms that apply when you access or use the AdSyntra unified advertising workspace.",
  robots: { index: true, follow: true },
};

const lastUpdated = "2 December 2026";

export default function TermsOfServicePage() {
  return (
    <PublicLegalPage
      title="Terms of Service"
      summary="These Terms govern your access to and use of AdSyntra. Please read them before creating an account or connecting an advertising platform."
      lastUpdated={lastUpdated}
    >
      <LegalSection title="1. Agreement to these Terms">
        <p>
          By accessing or using AdSyntra, you agree to these Terms and the
          <a href="/privacy-policy"> Privacy Policy</a>. If you use AdSyntra
          on behalf of a company, client or other organization, you confirm
          that you are authorized to accept these Terms for that organization.
          If you do not agree, do not access or use the service.
        </p>
      </LegalSection>

      <LegalSection title="2. Eligibility and accounts">
        <p>
          AdSyntra is intended for business and professional use. You must be
          at least 18 years old and able to enter into a binding agreement to
          use the service. You are responsible for providing accurate account
          information, keeping your sign-in credentials secure and all
          activity that occurs through your account.
        </p>
        <p>
          Authentication is provided through Clerk. Your AdSyntra sign-in
          account is separate from your Google and Meta identities. Connecting
          a provider identity does not automatically create, transfer or grant
          ownership of an advertising account.
        </p>
      </LegalSection>

      <LegalSection title="3. The AdSyntra service">
        <p>
          AdSyntra provides a unified interface for supported Google Ads and
          Meta Ads workflows. Depending on the current release and your
          permissions, features may include account discovery, campaign and
          ad management, creative assets, audiences, conversions, reporting
          and provider billing or spend information.
        </p>
        <p>
          Features may be added, changed, limited or discontinued. A feature
          shown in the interface is not a guarantee that the connected
          provider account, campaign type, region or permission level supports
          that feature. We may label features as unavailable, preview-only or
          requiring additional provider approval.
        </p>
      </LegalSection>

      <LegalSection title="4. Connecting third-party advertising accounts">
        <p>
          When you connect Google Ads or Meta Ads, you authorize AdSyntra to
          access information and perform actions within the permissions
          granted by the provider and the features you choose to use. You
          confirm that you own the account or have authority from its owner
          to connect and manage it.
        </p>
        <p>
          You may need to complete additional provider steps, such as business
          verification, accepting an invitation, assigning account roles,
          setting up a payment method or obtaining API access. These actions
          are controlled by the provider and are not guaranteed by AdSyntra.
          You are responsible for reviewing and maintaining the permissions
          granted to AdSyntra.
        </p>
        <p>
          Google and Meta are independent services. Your use of them is also
          governed by their own terms, policies and billing rules. AdSyntra is
          not responsible for a provider's review decisions, API changes,
          outages, suspensions, restrictions or account actions.
        </p>
      </LegalSection>

      <LegalSection title="5. Your responsibilities for advertising activity">
        <p>You are responsible for all content, targeting, budgets and actions made through your connected accounts, including:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>Ensuring that you have the rights, licenses and permissions needed for text, images, video, trademarks, music, testimonials, data and other material you upload or publish.</li>
          <li>Ensuring that your campaigns, audience selections, claims, landing pages, tracking and data use comply with applicable law and Google, Meta and other relevant platform policies.</li>
          <li>Reviewing campaign settings, account, currency, time zone, budget, bids, placements, audience, destination URL and creative content before confirming an action.</li>
          <li>Obtaining any required notices, consent or lawful basis before uploading customer lists, using conversion data or creating audiences from personal information.</li>
          <li>Monitoring campaign delivery, advertising charges, provider notifications and account access after a campaign or other change is submitted.</li>
        </ul>
        <p>
          You must not use AdSyntra to create deceptive, unlawful, infringing,
          discriminatory or otherwise prohibited advertising, or to violate
          the rights of another person or organization.
        </p>
      </LegalSection>

      <LegalSection title="6. Campaign actions and provider confirmation">
        <p>
          Some actions may be sent to a provider only after you review and
          confirm them. Once a request is submitted, the provider may accept,
          reject, delay, modify or later restrict the resource under its own
          systems and policies. A success message from AdSyntra does not
          guarantee ad approval, publication, delivery, reach, conversions
          or results.
        </p>
        <p>
          Provider-side actions may be difficult or impossible to reverse.
          You are responsible for checking the final state in the provider's
          own account, particularly after a timeout, partial failure or
          permission change.
        </p>
      </LegalSection>

      <LegalSection title="7. AI-assisted features">
        <p>
          AI-assisted features may generate text, creative concepts or other
          suggestions from the information you submit. Outputs can be
          incomplete, inaccurate, unsuitable or similar to material produced
          for other users. You must review all outputs and confirm that you
          have the rights and approvals required before using them.
        </p>
        <p>
          Do not submit confidential, sensitive or third-party information
          to an AI feature unless you are authorized to do so. Inputs submitted
          to an AI feature may be processed by the model provider configured
          for that feature as described in the Privacy Policy.
        </p>
      </LegalSection>

      <LegalSection title="8. Advertising spend, billing and payments">
        <p>
          Google Ads and Meta Ads budgets, media spend, invoices, payment
          methods, credits and charges are governed by the respective
          advertising platform and the payment arrangement on that platform.
          You are responsible for charges made by Google, Meta or another
          provider through your advertising accounts.
        </p>
        <p>
          AdSyntra's current billing area is intended to display supported
          account spend and billing information retrieved from connected
          advertising platforms. It does not transfer responsibility for
          provider charges to AdSyntra. The current service does not offer an
          AdSyntra subscription checkout or collect advertising budgets on
          behalf of Google or Meta. Any future AdSyntra fee or payment
          arrangement will be presented separately before it applies.
        </p>
      </LegalSection>

      <LegalSection title="9. Your content and assets">
        <p>
          You retain your rights to content and files that you submit to
          AdSyntra. You grant AdSyntra a limited, non-exclusive permission to
          host, process, display, convert and transmit that content only as
          needed to operate the features you request, provide support,
          protect the service and carry out provider actions that you approve.
        </p>
        <p>
          You confirm that you have the rights and authority needed to grant
          this permission and to instruct AdSyntra to send content to Google,
          Meta or another provider. You are responsible for removing or
          replacing content that you are no longer authorized to use.
        </p>
      </LegalSection>

      <LegalSection title="10. Intellectual property">
        <p>
          The AdSyntra name, interface, software, visual design and service
          materials are owned by or licensed to the AdSyntra service operator
          and are protected by applicable intellectual-property laws. These
          Terms do not transfer ownership of the service or its underlying
          technology to you. Except for the limited right to use AdSyntra
          under these Terms, no license is granted by implication.
        </p>
      </LegalSection>

      <LegalSection title="11. Acceptable use">
        <p>You must not, and must not help another person to:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
          <li>Use AdSyntra unlawfully or in breach of a provider's policies or another person's rights.</li>
          <li>Attempt to bypass authentication, access controls, usage limits or provider permissions.</li>
          <li>Interfere with, disrupt, overload, probe or compromise the service or its infrastructure.</li>
          <li>Upload malware or content intended to damage, deceive, harass or unlawfully collect information.</li>
          <li>Scrape, reverse engineer or misuse the service except to the extent such restriction is prohibited by applicable law.</li>
          <li>Use AdSyntra or connected provider data to create unauthorized profiles, databases, surveillance tools or general-purpose AI training data.</li>
          <li>Share your account or access in a way that circumvents provider permissions or these Terms.</li>
        </ul>
      </LegalSection>

      <LegalSection title="12. Third-party services and links">
        <p>
          AdSyntra depends on third-party services, including identity,
          hosting and advertising platform providers. Those services may
          change, become unavailable or impose additional requirements.
          Third-party websites and services are governed by their own
          agreements and privacy notices. We do not control and are not
          responsible for third-party services.
        </p>
      </LegalSection>

      <LegalSection title="13. Suspension and termination">
        <p>
          You may stop using AdSyntra at any time and may revoke provider
          authorization through your Google or Meta account settings. The
          current application does not provide an automated self-service
          account deletion control. For an account or data deletion request,
          contact{" "}
          <a href="mailto:pratik.profilics@gmail.com">
            pratik.profilics@gmail.com
          </a>
          .
        </p>
        <p>
          We may suspend or restrict access where reasonably necessary to
          protect the service or users, respond to suspected misuse, comply
          with law, or address a provider or security requirement. Any
          suspension or termination does not remove obligations or charges
          that arose before it.
        </p>
      </LegalSection>

      <LegalSection title="14. Disclaimers">
        <p>
          To the extent permitted by law, AdSyntra is provided on an
          “as available” basis. We do not guarantee uninterrupted access,
          error-free operation, compatibility with every provider account,
          provider approval, campaign performance, advertising results,
          conversions or a particular return on advertising spend.
        </p>
        <p>
          AdSyntra does not provide legal, tax, financial or advertising
          compliance advice. You are responsible for obtaining advice
          appropriate to your business and reviewing provider requirements
          before using the service.
        </p>
      </LegalSection>

      <LegalSection title="15. Limitation of liability">
        <p>
          To the maximum extent permitted by applicable law, AdSyntra and
          the people involved in operating the service will not be liable
          for indirect, incidental, special, consequential or punitive
          losses, loss of profits, loss of data, loss of advertising
          opportunity, provider account restrictions or interruption caused
          by third-party platforms.
        </p>
        <p>
          Nothing in these Terms excludes or limits liability that cannot
          legally be excluded or limited, including any rights you may have
          under mandatory consumer-protection law. Where liability may
          lawfully be limited, it is limited to the amount permitted by
          applicable law.
        </p>
      </LegalSection>

      <LegalSection title="16. Changes to these Terms">
        <p>
          We may update these Terms as the service or applicable requirements
          change. We will publish the revised Terms on this page and update
          the “Last updated” date. Continued use after an update takes effect
          constitutes acceptance where permitted by law. If you do not agree
          to a material change, stop using the service.
        </p>
      </LegalSection>

      <LegalSection title="17. Applicable law and contact">
        <p>
          These Terms are subject to applicable laws, including mandatory
          consumer-protection rules that cannot be waived. Any dispute will
          be handled by a court or other competent forum with jurisdiction
          under applicable law.
        </p>
        <p>
          Questions about these Terms can be sent to:
          <br />
          <strong>AdSyntra</strong>
          <br />
          Email:{" "}
          <a href="mailto:pratik.profilics@gmail.com">
            pratik.profilics@gmail.com
          </a>
        </p>
      </LegalSection>
    </PublicLegalPage>
  );
}
