import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AuthPanel, PasswordField } from "@/components/auth-panel";
import { ShopShell } from "@/components/shop-shell";
import { PageBackdrop } from "@/components/page-backdrop";
import { useShop } from "@/lib/shop/use-shop";
import { GROK_PROVIDERS, authClient, authEnabled, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { safeNext } from "@/lib/login-next";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { next?: string } =>
    typeof search.next === "string" && safeNext(search.next) !== "/"
      ? { next: safeNext(search.next) }
      : {},
  component: LoginPage,
  head: () => ({
    meta: [{ title: "เข้าสู่ระบบ" }],
  }),
});

const google = GROK_PROVIDERS.find((provider) => provider.idp === "google");

type Mode = "in" | "up" | "forgot";

function errorCode(message: string, status?: number) {
  if (status === 429 || /too many requests/i.test(message)) return "busy";
  if (/not verified/i.test(message)) return "verify";
  if (/invalid email or password/i.test(message)) return "creds";
  if (/already exists|already in use/i.test(message)) return "exists";
  if (/password/i.test(message)) return "password";
  if (/invalid email/i.test(message)) return "email";
  if (/invalid origin/i.test(message)) return "origin";
  return "fail";
}

function LoginPage() {
  const { tx } = useLang();
  const { settings, googleSignIn, passwordReset } = useShop();
  usePageTitle(`เข้าสู่ระบบ · ${settings.nameTh}`, `Sign in · ${settings.nameEn}`);
  const navigate = useNavigate();
  // Page to return to after signing in (e.g. the pay step the customer left).
  const next = safeNext(Route.useSearch().next);
  const { user, isPending: sessionPending } = useCurrentUserState();
  const [mode, setMode] = useState<Mode>("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  // Sign-up done: the account waits for the link in the confirmation email.
  const [verifySent, setVerifySent] = useState(false);
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  // Raw reason from the server or Google, shown small so the owner can screenshot it.
  const [detail, setDetail] = useState("");
  // Two-step sign-in: the password was right, now the authenticator app code.
  const [twoStep, setTwoStep] = useState(false);
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);

  // Google sends failures back to /login?error=... (errorCallbackURL below).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error");
    if (code) {
      setError("google");
      setDetail(code);
    }
    if (params.get("mode") === "up") setMode("up");
  }, []);

  // Already signed in (e.g. came back to /login): go to the shop.
  useEffect(() => {
    if (!sessionPending && user && !user.isDevFallback)
      void navigate({ href: next, replace: true });
  }, [sessionPending, user, navigate, next]);

  // Always show the Google button (owner's ask). If the server has no Google
  // keys (e.g. a Vercel preview without them), clicking explains why instead.
  const showGoogle = authEnabled && Boolean(google);

  const errorText =
    (
      {
        creds: tx("อีเมลหรือรหัสผ่านไม่ถูกต้อง", "Email or password is incorrect"),
        exists: tx(
          "อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน",
          "This email is already registered. Try signing in",
        ),
        password: tx("รหัสผ่านต้องมีอย่างน้อย 8 ตัว", "Password must be at least 8 characters"),
        email: tx("รูปแบบอีเมลไม่ถูกต้อง", "Email format is invalid"),
        origin: tx("ไม่สามารถลงชื่อจากที่นี่ได้", "You cannot sign in from here"),
        name: tx("กรุณากรอกชื่อ", "Please enter your name"),
        "need-email": tx("กรุณากรอกอีเมล", "Please enter your email"),
        popup: tx(
          "เบราว์เซอร์บล็อกหน้าต่างลงชื่อ อนุญาตป๊อปอัปแล้วลองอีกครั้ง",
          "The browser blocked the sign-in window. Allow pop-ups and try again",
        ),
        google: tx("เข้าสู่ระบบด้วย Google ไม่สำเร็จ", "Google sign-in failed"),
        "google-off": tx(
          "ยังไม่ได้เปิดใช้ Google บนเว็บนี้ (ต้องใส่ GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET ใน Cloudflare) ใช้อีเมลไปก่อนได้",
          "Google sign-in isn't set up on this site yet. Use email for now",
        ),
        "mail-fail": tx(
          "ส่งอีเมลไม่สำเร็จ ลองใหม่อีกครั้ง หรือติดต่อแอดมิน",
          "Could not send the email. Try again or contact us",
        ),
        busy: tx(
          "ลองหลายครั้งเกินไป รอสักครู่ (ไม่เกิน 15 นาที) แล้วลองใหม่",
          "Too many tries. Wait a few minutes (up to 15) and try again",
        ),
        verify: tx(
          "ยังไม่ได้ยืนยันอีเมล เราส่งลิงก์ยืนยันไปที่อีเมลแล้ว กดลิงก์ในอีเมล (เช็กโฟลเดอร์สแปมด้วย) แล้วจะเข้าสู่ระบบให้เอง",
          "Your email isn't confirmed yet. We sent a confirmation link; open it (check spam too) and you'll be signed in",
        ),
        fail: tx("ลงชื่อไม่สำเร็จ ลองอีกครั้ง", "Sign-in failed. Try again"),
        code: tx(
          "รหัสยืนยันไม่ถูกต้องหรือหมดเวลา ลองรหัสล่าสุดในแอป",
          "That code is wrong or expired. Try the newest one in your app",
        ),
      } as Record<string, string>
    )[error] ?? "";

  function switchMode(to: Mode) {
    setMode(to);
    setError("");
    setDetail("");
    setSent(false);
    setVerifySent(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!authEnabled) return;
    setError("");
    setDetail("");
    if (mode === "up" && !name.trim()) return setError("name");
    if (!email.trim()) return setError("need-email");
    if (mode !== "forgot" && password.length < 8) return setError("password");
    setPending(true);
    try {
      if (mode === "forgot") {
        const result = await authClient.requestPasswordReset({
          email: email.trim(),
          redirectTo: "/reset-password",
        });
        if (result.error) {
          setError(result.error.status === 429 ? "busy" : "mail-fail");
          setDetail(result.error.message ?? "");
        } else setSent(true);
        return;
      }
      const result =
        mode === "up"
          ? await authClient.signUp.email({
              name: name.trim(),
              email: email.trim(),
              password,
              callbackURL: next,
            })
          : await authClient.signIn.email({
              email: email.trim(),
              password,
              rememberMe: true,
              callbackURL: next,
            });
      if (result.error) {
        setError(errorCode(result.error.message ?? "", result.error.status));
        return;
      }
      // Email confirmation is on: sign-up made the account but no session yet.
      if (mode === "up" && result.data && "token" in result.data && !result.data.token) {
        setVerifySent(true);
        return;
      }
      if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
        setTwoStep(true);
        setCode("");
        return;
      }
      await navigate({ href: next, replace: true });
    } finally {
      setPending(false);
    }
  }

  async function onCode(event: FormEvent) {
    event.preventDefault();
    setError("");
    setDetail("");
    const clean = useBackup ? code.trim() : code.replace(/\D/g, "");
    if (!useBackup && clean.length !== 6) return setError("code");
    setPending(true);
    try {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code: clean, trustDevice: true })
        : await authClient.twoFactor.verifyTotp({ code: clean, trustDevice: true });
      if (result.error) {
        setError(result.error.status === 429 ? "busy" : "code");
        return;
      }
      await navigate({ href: next, replace: true });
    } finally {
      setPending(false);
    }
  }

  const title =
    mode === "forgot"
      ? tx("ลืมรหัสผ่าน", "Forgot password")
      : mode === "up"
        ? tx("สร้างบัญชีใหม่", "Create an account")
        : tx("ยินดีต้อนรับกลับมา", "Welcome back");

  if (twoStep)
    return (
      <ShopShell>
        <PageBackdrop />
        <AuthPanel>
          <h1 className="auth-title">{tx("ยืนยันตัวตน 2 ขั้นตอน", "Two-step check")}</h1>
          <p className="auth-sub">
            {useBackup
              ? tx(
                  "พิมพ์รหัสสำรองที่บันทึกไว้ตอนเปิด 2FA (ใช้ได้ครั้งเดียว)",
                  "Type one of the backup codes you saved (each works once)",
                )
              : tx(
                  "เปิดแอป Authenticator แล้วพิมพ์รหัส 6 หลักของ RTS SPACE TOPUP",
                  "Open your authenticator app and type the 6-digit RTS SPACE TOPUP code",
                )}
          </p>
          <form className="auth-form" onSubmit={onCode} noValidate>
            <div className="auth-field">
              <label htmlFor="auth-code">
                {useBackup ? tx("รหัสสำรอง", "Backup code") : tx("รหัส 6 หลัก", "6-digit code")}
              </label>
              <input
                id="auth-code"
                className="otp-input"
                value={code}
                autoFocus
                autoComplete="one-time-code"
                inputMode={useBackup ? "text" : "numeric"}
                maxLength={useBackup ? 24 : 6}
                placeholder={useBackup ? "xxxxx-xxxxx" : "000000"}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            {errorText ? (
              <p className="auth-error" role="alert">
                {errorText}
              </p>
            ) : null}
            <button
              className="btn btn-primary btn-block auth-submit"
              type="submit"
              disabled={pending}
            >
              {pending
                ? tx("กำลังตรวจ…", "Checking…")
                : tx("ยืนยันและเข้าสู่ระบบ", "Verify and sign in")}
            </button>
          </form>
          <button
            type="button"
            className="auth-link"
            onClick={() => {
              setUseBackup(!useBackup);
              setCode("");
              setError("");
            }}
          >
            {useBackup
              ? tx("ใช้รหัสจากแอปแทน", "Use the app code instead")
              : tx("ไม่มีมือถือ? ใช้รหัสสำรอง", "No phone? Use a backup code")}
          </button>
          <button
            type="button"
            className="auth-link"
            onClick={() => {
              setTwoStep(false);
              setCode("");
              setError("");
            }}
          >
            {tx("← กลับไปเข้าสู่ระบบ", "← Back to sign in")}
          </button>
        </AuthPanel>
      </ShopShell>
    );

  return (
    <ShopShell>
      <PageBackdrop />
      <AuthPanel>
        {mode !== "forgot" ? (
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "in"}
              onClick={() => switchMode("in")}
            >
              {tx("เข้าสู่ระบบ", "Sign in")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "up"}
              onClick={() => switchMode("up")}
            >
              {tx("สมัครสมาชิก", "Register")}
            </button>
          </div>
        ) : null}

        <h1 className="auth-title">{title}</h1>
        <p className="auth-sub">
          {mode === "forgot"
            ? tx(
                "กรอกอีเมลที่ใช้สมัคร เราจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้",
                "Enter your account email and we'll send you a reset link",
              )
            : mode === "up"
              ? tx("สมัครด้วยอีเมล ใช้เวลาไม่ถึงนาที", "Sign up with your email in under a minute")
              : tx("เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน", "Sign in with your email and password")}
        </p>

        {mode === "up" && verifySent ? (
          <div className="auth-ok" role="status">
            {tx(
              `สมัครเรียบร้อย เราส่งลิงก์ยืนยันไปที่ ${email.trim()} แล้ว กดลิงก์ในอีเมล (เช็กโฟลเดอร์สแปมด้วย) แล้วจะเข้าสู่ระบบให้เอง ลิงก์ใช้ได้ 24 ชั่วโมง`,
              `Account created. We sent a confirmation link to ${email.trim()}. Open it (check spam too) and you'll be signed in. It works for 24 hours.`,
            )}
          </div>
        ) : mode === "forgot" && sent ? (
          <div className="auth-ok" role="status">
            {tx(
              `ถ้ามีบัญชีของ ${email.trim()} อยู่ เราส่งลิงก์ไปแล้ว เช็กกล่องจดหมาย (และโฟลเดอร์สแปม) ลิงก์ใช้ได้ 1 ชั่วโมง`,
              `If ${email.trim()} has an account, a link is on its way. Check your inbox (and spam). It works for 1 hour.`,
            )}
          </div>
        ) : (
          <form className="auth-form" onSubmit={onSubmit} noValidate>
            {mode === "up" ? (
              <div className="auth-field">
                <label htmlFor="auth-name">{tx("ชื่อ", "Name")}</label>
                <input
                  id="auth-name"
                  value={name}
                  autoComplete="name"
                  placeholder={tx("ชื่อที่ให้แอดมินเรียก", "Your name")}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            ) : null}
            <div className="auth-field">
              <label htmlFor="auth-email">{tx("อีเมล", "Email")}</label>
              <input
                id="auth-email"
                type="email"
                inputMode="email"
                value={email}
                autoComplete="email"
                placeholder="you@gmail.com"
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {mode !== "forgot" ? (
              <PasswordField
                id="auth-password"
                label={tx("รหัสผ่าน", "Password")}
                value={password}
                onChange={setPassword}
                autoComplete={mode === "up" ? "new-password" : "current-password"}
              />
            ) : null}
            {mode === "in" && passwordReset ? (
              <button
                type="button"
                className="auth-link auth-forgot"
                onClick={() => switchMode("forgot")}
              >
                {tx("ลืมรหัสผ่าน?", "Forgot password?")}
              </button>
            ) : null}
            {errorText ? (
              <p className="auth-error" role="alert">
                {errorText}
                {detail ? <small className="error-detail">({detail})</small> : null}
              </p>
            ) : null}
            <button
              className="btn btn-primary btn-block auth-submit"
              type="submit"
              disabled={pending || !authEnabled}
            >
              {pending
                ? tx("กำลังดำเนินการ…", "Working…")
                : mode === "forgot"
                  ? tx("ส่งลิงก์ตั้งรหัสผ่านใหม่", "Send reset link")
                  : mode === "up"
                    ? tx("สมัครสมาชิก", "Create account")
                    : tx("เข้าสู่ระบบ", "Sign in")}
            </button>
          </form>
        )}

        {mode === "forgot" ? (
          <button type="button" className="auth-link" onClick={() => switchMode("in")}>
            {tx("← กลับไปเข้าสู่ระบบ", "← Back to sign in")}
          </button>
        ) : showGoogle ? (
          <>
            <div className="auth-or">
              <span>{tx("หรือ", "or")}</span>
            </div>
            <button
              className="btn btn-block auth-google"
              type="button"
              disabled={googlePending}
              onClick={() => {
                setError("");
                setDetail("");
                if (!googleSignIn && import.meta.env.VITE_GOOGLE_ENABLED !== "true") {
                  setError("google-off");
                  return;
                }
                setGooglePending(true);
                void signIn(google!.providerId, {
                  callbackURL: next,
                  errorCallbackURL:
                    next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`,
                })
                  .catch((caught: unknown) => {
                    const message = caught instanceof Error ? caught.message : String(caught);
                    setDetail(message);
                    setError(/pop-up blocked/i.test(message) ? "popup" : "google");
                  })
                  .finally(() => setGooglePending(false));
              }}
            >
              <GoogleMark />
              {googlePending
                ? tx("กำลังไปที่ Google…", "Opening Google…")
                : tx("ดำเนินการต่อด้วย Google", "Continue with Google")}
            </button>
          </>
        ) : null}

        {mode !== "forgot" ? (
          <p className="auth-switch">
            {mode === "in"
              ? tx("ยังไม่มีบัญชี?", "No account yet?")
              : tx("มีบัญชีแล้ว?", "Already have an account?")}{" "}
            <button
              type="button"
              className="auth-link"
              onClick={() => switchMode(mode === "in" ? "up" : "in")}
            >
              {mode === "in" ? tx("สมัครสมาชิก", "Register") : tx("เข้าสู่ระบบ", "Sign in")}
            </button>
          </p>
        ) : null}
      </AuthPanel>
    </ShopShell>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
