import { LogIn } from "lucide-react";
import { Item, Section, Tag, type Action } from "./Adaptive";
import type { AdminPerson, SignInResult, SignIns } from "../../api/admin.api";
import { whenText } from "../../lib/adminFormat";

const TRIED: Record<SignInResult, { label: string; tone: "ok" | "bad" | "warn" }> = {
  OK: { label: "Signed in", tone: "ok" },
  WRONG_PASSWORD: { label: "Wrong password", tone: "bad" },
  WRONG_CODE: { label: "Wrong code", tone: "bad" },
  DEACTIVATED: { label: "Account deactivated", tone: "warn" },
  CLOSED: { label: "Business closed", tone: "warn" },
  MAINTENANCE: { label: "Rota closed", tone: "warn" },
  TOO_MANY: { label: "Too many tries", tone: "bad" },
  NO_ACCOUNT: { label: "No such account", tone: "bad" },
};

function problemText(p: SignIns["problems"][number], email: string) {
  const times = `${p.count} ${p.count === 1 ? "time" : "times"}`;
  switch (p.code) {
    case "DEACTIVATED":
      return { title: "Their account is deactivated", detail: "They're told their email or password is wrong until you reactivate them." };
    case "PAUSED":
      return { title: "Their business is paused", detail: "No one in it can sign in." };
    case "TRIAL":
      return { title: "Their business's trial has ended", detail: "It was set to close if they hadn't paid. Mark a payment or move the date to open it." };
    case "MAINTENANCE":
      return { title: "Rota is closed", detail: "Only admins can use it until you open it." };
    case "WRONG_EMAIL":
      return { title: "They may be typing the wrong email", detail: `Someone tried ${p.email}. Theirs is ${email}.` };
    case "WRONG_PASSWORD":
      return { title: `Wrong password ${times} since they last got in`, detail: "Set them a new one and send it to them." };
    case "WRONG_CODE":
      return { title: `Wrong code ${times} since they last got in`, detail: "If they've lost their phone, they can use a recovery code, or you can turn two-step sign-in off for them." };
    case "TOO_MANY":
      return { title: "They tried too many times", detail: "They can try again within 15 minutes. It clears by itself." };
  }
}

// Why someone can't sign in, if something's stopping them, and their last tries
export function SignInSection({ p, menu, onReset }: { p: AdminPerson; menu: Action[]; onReset: () => void }) {
  const { tries, problems, lastIn } = p.signIns;
  const from = (label: string) => menu.filter((m) => m.label === label && !m.hidden).map((m) => ({ ...m, primary: true }));
  const fixes = (code: string): Action[] =>
    code === "WRONG_PASSWORD" ? [{ label: "Set a new password", primary: true, onSelect: onReset }] : code === "DEACTIVATED" ? from("Reactivate") : code === "WRONG_EMAIL" ? from("Edit details").map((a) => ({ ...a, primary: false })) : code === "WRONG_CODE" ? from("Turn off two-step sign-in") : [];
  return (
    <Section
      title="Signing in"
      icon={LogIn}
      tone={problems.length ? "warn" : undefined}
      subtitle={problems.length ? "What's stopping them, then their latest tries" : lastIn ? `Nothing's stopping them. They last signed in ${whenText(lastIn)}.` : "Nothing's stopping them."}
      empty="They haven't tried to sign in lately."
    >
      {problems.map((x) => {
        const { title, detail } = problemText(x, p.email);
        const to = (x.code === "PAUSED" || x.code === "TRIAL") && p.business ? `/admin/businesses/${p.business.id}` : x.code === "MAINTENANCE" ? "/admin/banners" : undefined;
        return <Item key={x.code} title={<span className="text-warn">{title}</span>} subtitle={detail} to={to} state={{ backLabel: p.firstName }} actions={fixes(x.code)} sheetTitle={title} />;
      })}
      {tries.slice(0, 8).map((t) => (
        <Item key={t.id} title={<span className="inline-block first-letter:uppercase">{whenText(t.createdAt)}</span>} subtitle={t.device ?? undefined} value={<Tag tone={TRIED[t.result].tone}>{TRIED[t.result].label}</Tag>} />
      ))}
    </Section>
  );
}
