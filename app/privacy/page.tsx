import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy — smpl." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <LegalSection title="What is stored">
        <ul>
          <li>Your email, name, password hash (never the password), profile picture, currency and timezone.</li>
          <li>Your items, categories, photos, wishlist and the decisions you make about it.</li>
          <li>If you sign in with Google or Apple, the account ID and email.</li>
          <li>For Pro, Stripe customer and subscription IDs. Card details stay with Stripe.</li>
          <li>
            If you create a share link, anyone who has it can see totals such as item counts and value. They
            cannot see your items.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="In your browser">
        <ul>
          <li>A session cookie that keeps you signed in.</li>
          <li>A cookie used only during Google sign-in, which lasts 10 minutes.</li>
          <li>Your theme choice.</li>
          <li>A note that you have just signed up, so the introduction shows once.</li>
          <li>The wishlist you try before signing up. It stays in your browser until you make an account.</li>
          <li>A note that the current visit has already been counted.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Usage events">
        <p>
          We count a few actions, such as visiting the landing page, signing up and adding a wishlist item. The
          counts are first-party only and are tied to your account when you are signed in. If you delete your
          account, they are no longer linked to you. They are kept 180 days. There are no advertising trackers, and your data is never
          sold.
        </p>
      </LegalSection>

      <LegalSection title="IP addresses">
        <p>Used for short-lived rate limits that protect sign-in and other forms.</p>
      </LegalSection>

      <LegalSection title="Services we use">
        <ul>
          <li>Railway: hosting, in the EU.</li>
          <li>Cloudflare R2: photos and database backups.</li>
          <li>A second storage provider, if one is set up, holds another copy of photos and backups.</li>
          <li>Stripe: payments.</li>
          <li>Resend: password reset email.</li>
          <li>Google and Apple: only if you use them to sign in.</li>
          <li>
            Openverse: only if you turn on automatic photos. The item&apos;s name and brand are sent to search for
            a picture.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Deleting data">
        <ul>
          <li>Deleting your account removes its live data and photos at once.</li>
          <li>
            Database backups can still contain it for about 30 days, or longer if very few backups have been made
            since.
          </li>
          <li>Deleted items and photos are kept 30 days so they can be restored.</li>
          <li>A photo you replace is also kept for 30 days before it is removed.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>In Account you can download your data as JSON, and you can delete your account.</p>
      </LegalSection>
    </LegalPage>
  );
}
