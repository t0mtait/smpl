import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { GOVERNING_LAW } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms — smpl." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms">
      <LegalSection title="Acceptable use">
        <p>
          Use smpl. for your own lawful record keeping. Do not upload content you have no right to, try to reach
          other people&apos;s accounts, or overload or disrupt the service.
        </p>
      </LegalSection>

      <LegalSection title="Pro, trial and billing">
        <ul>
          <li>Pro costs $4.29 a month or $34.99 a year, in US dollars. Stripe takes the payment.</li>
          <li>
            The free trial lasts 14 days, once per account, and needs a card. It then continues at $4.29 a month
            unless you cancel before it ends.
          </li>
          <li>Pro renews automatically until you cancel.</li>
          <li>You can cancel at any time from Account. Cancellation is completed on Stripe&apos;s page.</li>
          <li>Moving back to Free does not delete your data.</li>
        </ul>
      </LegalSection>

      <LegalSection title="No warranty">
        <p>
          smpl. is provided as is, without any warranty. It may change, be unavailable or lose data. Keep your own
          copy of anything you cannot afford to lose; the JSON download is there for that. Nothing here limits
          rights you have by law.
        </p>
      </LegalSection>

      <LegalSection title="Ending an account">
        <p>
          You can delete your account at any time from Account, which also cancels Pro. We may suspend or remove an
          account that breaks these terms.
        </p>
      </LegalSection>

      {GOVERNING_LAW && (
        <LegalSection title="Governing law">
          <p>These terms are governed by the law of {GOVERNING_LAW}.</p>
        </LegalSection>
      )}
    </LegalPage>
  );
}
