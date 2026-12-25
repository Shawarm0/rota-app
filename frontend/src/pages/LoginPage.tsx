import { useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { PasswordField } from "../components/ui/PasswordField";
import { Modal } from "../components/ui/Modal";
import { forgotPassword } from "../api/auth.api";
import { Link, Navigate } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { BrandMark } from "../components/layout/BrandMark";
import { useLogin } from "../hooks/useAuth";
import { useAuthStore } from "../stores/authStore";
import { term } from "../lib/terms";

interface LoginForm {
  email: string;
  password: string;
}

// Decorative week of shift bars for the brand panel
const previewRows = [
  [0, 3, "bg-iris"],
  [1, 4, "bg-iris"],
  [3, 2, "bg-ok-bright"],
  [0, 2, "bg-iris"],
  [2, 4, "bg-iris"],
  [4, 2, "bg-white/25"],
] as const;

export function LoginPage() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const loginMutation = useLogin();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginForm>();
  const [forgotOpen, setForgotOpen] = useState(false);
  // Their password was right, and two-step sign-in is on: their code comes next
  const [ticket, setTicket] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = (data: LoginForm) => {
    loginMutation.mutate(data, { onSuccess: (r) => "needsCode" in r && setTicket(r.ticket) });
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="relative hidden w-[44%] max-w-[620px] flex-col justify-between overflow-hidden bg-ink p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-8 w-8" />
          <span className="text-[17px] font-semibold">Rota</span>
        </div>
        <div>
          <div className="mb-10 space-y-2.5" aria-hidden="true">
            {previewRows.map(([offset, length, color], i) => (
              <div key={i} className="grid grid-cols-7 gap-2.5">
                <div className={`h-7 rounded-lg ${color}`} style={{ gridColumn: `${offset + 1} / span ${length}` }} />
              </div>
            ))}
          </div>
          <h2 className="max-w-md text-[32px] font-semibold leading-[38px] tracking-[-0.03em]">Rotas, shifts and holidays for every {term.store}.</h2>
          <p className="mt-3 max-w-md text-[15px] text-sidebar-fg">Build the rota, cover gaps and approve time off, from the shop floor or the office.</p>
        </div>
        <p className="text-[13px] text-sidebar-label">© {new Date().getFullYear()} Rota</p>
      </aside>

      <main className="flex flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark className="h-9 w-9" />
            <span className="text-lg font-semibold">Rota</span>
          </div>
          {ticket ? (
            <CodeStep ticket={ticket} login={loginMutation} onBack={() => setTicket(null)} />
          ) : (
          <>
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.03em]">Welcome back</h1>
          <p className="mt-1.5 text-[15px] text-fg-3">Sign in to see your rota.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4">
            <Input
              id="email"
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register("email", { required: "Email is required" })}
            />
            <div>
              <PasswordField
                id="password"
                label="Password"
                autoComplete="current-password"
                error={errors.password?.message}
                {...register("password", { required: "Password is required" })}
              />
              <button type="button" onClick={() => setForgotOpen(true)} className="mt-2 text-[13px] font-medium text-iris hover:text-iris-hover">
                Forgot password?
              </button>
            </div>
            <Button type="submit" size="lg" className="mt-2 w-full" loading={loginMutation.isPending}>
              Sign in
            </Button>
          </form>
          </>
          )}
          <p className="mt-10 text-center text-[13px] text-fg-3">
            <Link to="/support" className="hover:text-fg">Help</Link>
            <span className="mx-2" aria-hidden="true">·</span>
            <Link to="/privacy" className="hover:text-fg">Privacy</Link>
          </p>
        </div>
      </main>
      <ForgotPasswordModal open={forgotOpen} onClose={() => setForgotOpen(false)} initialEmail={forgotOpen ? getValues("email") : ""} />
    </div>
  );
}

// The six digits from their authenticator app, or one of the recovery codes they saved
function CodeStep({ ticket, login, onBack }: { ticket: string; login: ReturnType<typeof useLogin>; onBack: () => void }) {
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const ready = recovery ? code.replace(/[^a-z0-9]/gi, "").length === 10 : /^\d{6}$/.test(code.replace(/\s/g, ""));
  return (
    <>
      <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.03em]">One more step</h1>
      <p className="mt-1.5 text-[15px] text-fg-3">{recovery ? "Type one of the recovery codes you saved. Each works once." : "Type the 6 digits your authenticator app shows for Rota."}</p>
      <form
        className="mt-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) login.mutate({ ticket, code }, { onError: () => setCode("") });
        }}
      >
        <Input
          key={String(recovery)}
          id="code"
          label={recovery ? "Recovery code" : "Code"}
          autoFocus
          autoComplete={recovery ? "off" : "one-time-code"}
          inputMode={recovery ? "text" : "numeric"}
          maxLength={recovery ? 14 : 7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="tnum text-lg tracking-[0.12em]"
        />
        <Button type="submit" size="lg" className="w-full" disabled={!ready} loading={login.isPending}>
          Sign in
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-[13px] font-medium">
        <button type="button" className="text-iris hover:text-iris-hover" onClick={onBack}>Back</button>
        <button
          type="button"
          className="text-iris hover:text-iris-hover"
          onClick={() => {
            setCode("");
            setRecovery(!recovery);
          }}
        >
          {recovery ? "Use my app instead" : "I don't have my phone"}
        </button>
      </div>
    </>
  );
}

// No email service: the request goes to their manager, who sets a new password from Employees
function ForgotPasswordModal({ open, onClose, initialEmail }: { open: boolean; onClose: () => void; initialEmail: string }) {
  const [email, setEmail] = useState("");
  const [seededFor, setSeededFor] = useState<boolean>(false);
  if (open && !seededFor) {
    setSeededFor(true);
    setEmail(initialEmail || "");
  }
  if (!open && seededFor) setSeededFor(false);
  const send = useMutation({ mutationFn: forgotPassword });
  const close = () => {
    send.reset();
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={send.isSuccess ? "Request sent" : "Forgot your password?"}
      description={send.isSuccess ? undefined : "We'll ask your manager to set you a new one."}
      footer={
        send.isSuccess ? (
          <Button className="ml-auto" onClick={close}>Done</Button>
        ) : (
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
            <Button type="submit" form="forgot-form" loading={send.isPending}>Ask my manager</Button>
          </div>
        )
      }
    >
      {send.isSuccess ? (
        <div className="flex gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-ok-soft text-ok">
            <MailCheck className="h-5 w-5" />
          </span>
          <p className="text-sm text-fg-2">{send.data.message} They'll let you know the new one; you can change it in Settings after you sign in.</p>
        </div>
      ) : (
        <form
          id="forgot-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (email.trim()) send.mutate(email.trim());
          }}
        >
          <Input id="forgotEmail" label="Your work email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {send.isError && <p className="mt-2 text-[13px] text-bad">Too many tries. Wait a few minutes, or ask your manager in person.</p>}
        </form>
      )}
    </Modal>
  );
}
