import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { BrandMark } from "../components/layout/BrandMark";
import { useGoBack } from "../phone/nav";
import { useAuthStore } from "../stores/authStore";
import { CONTACT_EMAIL, OPERATOR, POLICY_UPDATED } from "../lib/legal";

// Public pages anyone can open, signed in or not (the App Store links to both)
function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const goBack = useGoBack(signedIn ? "/settings" : "/login");
  return (
    <div className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-[680px] px-5 pb-16 pt-[max(env(safe-area-inset-top),1.5rem)]">
        <div className="flex items-center justify-between py-2">
          <button type="button" onClick={goBack} className="-ml-1.5 flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[15px] font-medium text-iris hover:bg-line-soft">
            <ChevronLeft className="h-5 w-5" /> {signedIn ? "Back" : "Sign in"}
          </button>
          <span className="flex items-center gap-2 text-[15px] font-semibold">
            <BrandMark className="h-6 w-6" /> Rota
          </span>
        </div>
        <h1 className="mt-6 text-[28px] font-semibold leading-[34px] tracking-[-0.03em]">{title}</h1>
        <div className="legal mt-4 space-y-4 text-[15px] leading-[23px] text-fg-2 [&_a]:font-medium [&_a]:text-iris [&_h2]:pt-3 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:text-fg [&_li]:mt-1.5 [&_strong]:font-semibold [&_strong]:text-fg [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
          {children}
        </div>
      </div>
    </div>
  );
}

const Email = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy policy">
      <p className="text-[13px] text-fg-3">Last updated {POLICY_UPDATED}</p>
      <p>
        Rota is a staff scheduling app run by {OPERATOR}. Businesses use it to plan rotas, and their staff use it to see their shifts, book holidays
        and clock in. This page explains what Rota keeps about you, why, and what you can do about it.
      </p>

      <h2>Who's responsible</h2>
      <p>
        Your employer chooses to use Rota and adds you to it. Your employer is responsible for the information about your work, such as your shifts,
        hours and pay, and Rota keeps it for them. {OPERATOR} is responsible for running Rota and keeping it secure. Questions about your work
        information are best asked of your employer; anything else, email <Email />.
      </p>

      <h2>Using Rota for your business</h2>
      <p>
        Accounts aren't made in the app. If you run a business and would like to use Rota, email <Email /> and we'll set up your business and your
        account for you.
      </p>

      <h2>What Rota keeps</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your name, email, phone number if you add one, role, store, and profile photo if you add one. Your password is
          stored scrambled, so nobody can read it.
        </li>
        <li>
          <strong>Your work:</strong> your shifts, availability, holiday and swap requests, the times you clock in and out, and the pay rates your
          employer enters.
        </li>
        <li>
          <strong>Clocking in:</strong> if your employer has set a clock-in area, your phone or computer sends its location when you clock in, so Rota
          can check you're at work. Rota keeps only how far away you were, never where you were.
        </li>
        <li>
          <strong>Clock-in reminders in the iPhone app:</strong> if you turn them on, your iPhone notices when you arrive at work and reminds you to clock
          in. This happens on your phone, and your location isn't sent anywhere.
        </li>
        <li>
          <strong>On your own phone or computer:</strong> a copy of your recent shifts, days off, open shifts and notifications, so you can see them with
          no signal. If you can see when your colleagues are working or off, that's in it too, but not why they're off. Signing out removes it.
        </li>
        <li>
          <strong>Notifications:</strong> the notifications Rota sends you, and a code for each phone or browser you let receive them.
        </li>
        <li>
          <strong>Sign-ins:</strong> a record of each device you're signed in on, so you stay signed in. Each one ends after a week without use. Rota also
          notes which days you use it, and each try at signing in: the email typed, when, whether it worked and the kind of device. Tries are kept for 90
          days, so Rota's admins can help if you can't get in.
        </li>
        <li>
          <strong>Activity:</strong> a log of changes made in your business, such as who changed a shift, which its owners and Rota's admins can see.
        </li>
        <li>
          <strong>Problem reports:</strong> if you report a problem, what you write, any pictures you add, and your name, email, role, business,{" "}
          store and the page you were on, so we can look into it and reply.
        </li>
        <li>
          <strong>Calendar feed:</strong> if you turn it on, a private link that lets your calendar app show your shifts.
        </li>
      </ul>
      <p>
        Rota has no adverts, doesn't sell anyone's information, doesn't track you across other apps or websites, and doesn't use analytics services.
      </p>

      <h2>Why</h2>
      <p>
        To provide Rota to your employer and to you, to keep it secure and working, and to answer problem reports. Under UK data protection law, Rota
        relies on your employer's contract with us and on legitimate interests in running a working, secure service.
      </p>

      <h2>Who else sees it</h2>
      <ul>
        <li>
          <strong>People in your business</strong>, depending on their role. Managers see their staff's shifts, holidays and hours. Owners see everything in
          the business, including pay rates.
        </li>
        <li>
          <strong>Rota's admins</strong>, to set up your business, help with problems and keep Rota secure.
        </li>
        <li>
          <strong>Companies that run parts of Rota for us:</strong> Railway, which hosts Rota's servers and database; Apple, which delivers notifications to
          iPhones; and the notification services built into web browsers, such as Google's, Apple's and Mozilla's. Each gets only what it needs to do
          that job.
        </li>
        <li>
          <strong>Anyone the law requires us to share it with.</strong>
        </li>
      </ul>

      <h2>How long it's kept</h2>
      <p>
        For as long as you have an account. When you delete your own account, it and what's kept about you are deleted straight away. When Rota's
        admins delete an account or a business, it's hidden and can't be used, then deleted for good after 30 days, in case it was a mistake. You can ask
        for that to happen sooner. Shifts you were given stay on the rota without your name, so your employer can fill them.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Change your name, phone number and photo in Settings › Profile.</li>
        <li>Choose which notifications you get in Settings › Notifications, and turn location reminders off in the iPhone app's settings.</li>
        <li>
          <strong>Delete your account</strong> at any time in Settings › Delete account.
        </li>
        <li>
          You can also ask to see the information Rota keeps about you, have it corrected, or object to how it's used. Email <Email /> or ask your
          employer.
        </li>
        <li>
          If you're unhappy with how your information is handled, you can complain to the Information Commissioner's Office at{" "}
          <a href="https://ico.org.uk" target="_blank" rel="noreferrer">
            ico.org.uk
          </a>
          .
        </li>
      </ul>

      <h2>Children</h2>
      <p>Rota is for people at work and isn't meant for children under 13.</p>

      <h2>Changes</h2>
      <p>If this policy changes, this page and the date at the top will be updated.</p>

      <h2>Contact</h2>
      <p>
        {OPERATOR}: <Email />
      </p>
    </LegalLayout>
  );
}

export function SupportPage() {
  return (
    <LegalLayout title="Help and support">
      <p>Rota is set up by your employer, so many questions are quickest answered by your manager. For everything else, here's where to go.</p>

      <h2>Can't sign in</h2>
      <p>
        Tap <strong>Forgot password?</strong> on the sign-in page. Your manager is told, and sets a new password for you to use.
      </p>

      <h2>Your shifts, holidays or pay</h2>
      <p>These are set by your business. Ask your manager or the owner.</p>

      <h2>Using Rota for your business</h2>
      <p>
        If you run a business and would like to use Rota, email <Email /> and we'll set up your business and your account for you.
      </p>

      <h2>Something isn't working</h2>
      <p>
        Once signed in, use <strong>Report a problem</strong> in Settings. You can add a screenshot, and you'll see our reply in the app.
      </p>

      <h2>Deleting your account</h2>
      <p>
        Go to <strong>Settings › Delete account</strong>. It's deleted straight away. See the <Link to="/privacy">privacy policy</Link> for what that
        removes.
      </p>

      <h2>Contact us</h2>
      <p>
        Email <Email />.
      </p>
    </LegalLayout>
  );
}
