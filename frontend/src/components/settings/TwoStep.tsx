import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { renderSVG } from "uqr";
import { Copy, Download } from "lucide-react";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { PasswordField } from "../ui/PasswordField";
import { Badge } from "../ui/Badge";
import { toast } from "../ui/Toast";
import { confirmTwoStep, startTwoStep, turnOffTwoStep } from "../../api/auth.api";
import { errorText } from "../../hooks/useAdmin";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { useAuthStore } from "../../stores/authStore";
import { Group, PhonePage, Row, type BackTo } from "../../phone/ui";

// Two-step sign-in: a code from an authenticator app as well as the password. For system admins.

function useTwoStep() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const set = (twoStep: { on: boolean; recoveryCodesLeft?: number }) => setUser({ ...useAuthStore.getState().user!, twoStep });
  return { on: !!user?.twoStep?.on, left: user?.twoStep?.recoveryCodesLeft, set };
}

const why = "Your account can open every business. With this on, a stolen password isn't enough to get in.";

export function TwoStepCard() {
  const { on, left } = useTwoStep();
  const [open, setOpen] = useState(false);
  return (
    <Card padding={false} id="two-step" className="scroll-mt-6">
      <CardHeader
        title={<span className="flex items-center gap-2">Two-step sign-in {on && <Badge variant="green">On</Badge>}</span>}
        subtitle={on ? `You're asked for a code from your authenticator app. ${left} recovery ${left === 1 ? "code" : "codes"} left.` : why}
        actions={<Button variant={on ? "secondary" : "primary"} onClick={() => setOpen(true)}>{on ? "Turn off" : "Turn on"}</Button>}
      />
      <TwoStepDialog open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}

export function PhoneTwoStep({ back }: { back: BackTo }) {
  const { on, left } = useTwoStep();
  const [open, setOpen] = useState(false);
  return (
    <PhonePage title="Two-step sign-in" large={false} back={back}>
      <Group footer={why}>
        <Row title="Two-step sign-in" value={on ? "On" : "Off"} />
        {on && <Row title="Recovery codes left" value={left} />}
        <Row title={on ? "Turn off" : "Turn on"} tone={on ? "danger" : "accent"} onClick={() => setOpen(true)} chevron={false} />
      </Group>
      <TwoStepDialog open={open} onClose={() => setOpen(false)} />
    </PhonePage>
  );
}

function TwoStepDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { on, set } = useTwoStep();
  const isDesktop = useIsDesktop();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ key: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const qr = useMemo(() => setup && `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(setup.uri, { border: 2 }))}`, [setup]);
  const close = () => {
    setPassword("");
    setCode("");
    setSetup(null);
    setCodes(null);
    start.reset();
    confirm.reset();
    off.reset();
    onClose();
  };
  const start = useMutation({ mutationFn: startTwoStep, onSuccess: setSetup });
  const confirm = useMutation({
    mutationFn: confirmTwoStep,
    onSuccess: ({ recoveryCodes }) => {
      setCodes(recoveryCodes);
      set({ on: true, recoveryCodesLeft: recoveryCodes.length });
    },
  });
  const off = useMutation({
    mutationFn: turnOffTwoStep,
    onSuccess: () => {
      set({ on: false });
      toast("Two-step sign-in is off", "success");
      close();
    },
  });

  // Recovery codes are only ever shown once, so they get their own last step
  if (codes) {
    const text = `Rota recovery codes. Each works once.\n\n${codes.join("\n")}\n`;
    return (
      <Modal
        open={open}
        onClose={close}
        title="Keep these somewhere safe"
        description="If you lose your phone, one of these gets you in. Each works once, and you won't see them again."
        footer={<Button className="ml-auto" onClick={close}>I've saved them</Button>}
      >
        <ul className="tnum grid grid-cols-2 gap-2 rounded-xl bg-canvas p-4 font-mono text-[15px]">
          {codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => toast("Copied", "success"), () => toast("Copy them by hand", "info"))}>
            <Copy className="h-4 w-4" /> Copy
          </Button>
          <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="rota-recovery-codes.txt" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium hover:bg-canvas">
            <Download className="h-4 w-4" /> Download
          </a>
        </div>
      </Modal>
    );
  }

  if (setup) {
    return (
      <Modal
        open={open}
        onClose={close}
        title="Add Rota to your authenticator app"
        description="Google Authenticator, Microsoft Authenticator, 1Password or iPhone's Passwords app all work"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
            <Button type="submit" form="two-step-code" disabled={code.replace(/\s/g, "").length !== 6} loading={confirm.isPending}>Turn on</Button>
          </div>
        }
      >
        <div className="flex flex-col items-center gap-3">
          {qr && <img src={qr} alt="Code to scan with your authenticator app" className="h-44 w-44 rounded-xl border border-line bg-white" />}
          {!isDesktop && <a href={setup.uri} className="text-[15px] font-semibold text-iris">Open my authenticator app</a>}
          <p className="text-center text-[13px] text-fg-3">
            {isDesktop ? "Scan it with your phone. Can't scan? Type this in:" : "On this phone, tap the link above, or type this in:"}
            <span className="mt-1 block select-all break-all font-mono text-fg-2">{setup.key.match(/.{1,4}/g)?.join(" ")}</span>
          </p>
        </div>
        <form
          id="two-step-code"
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            confirm.mutate(code);
          }}
        >
          <Input id="twoStepCode" label="Then type the 6 digits it shows" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} error={confirm.isError ? errorText(confirm.error, "Couldn't check that code") : undefined} />
        </form>
      </Modal>
    );
  }

  const ask = on ? off : start;
  return (
    <Modal
      open={open}
      onClose={close}
      title={on ? "Turn off two-step sign-in?" : "Turn on two-step sign-in"}
      description={on ? "Your password alone will be enough to sign in" : "You'll need an authenticator app on your phone"}
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button type="submit" form="two-step-password" variant={on ? "danger" : "primary"} disabled={!password} loading={ask.isPending}>{on ? "Turn off" : "Next"}</Button>
        </div>
      }
    >
      <form
        id="two-step-password"
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate(password);
        }}
      >
        <PasswordField id="twoStepPassword" label="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={ask.isError ? errorText(ask.error, "Couldn't check your password") : undefined} />
      </form>
    </Modal>
  );
}
