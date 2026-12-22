import { useDesktopView } from "@/components/desktop-view";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ContactAdmin } from "@/components/contact-admin";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ShopShell } from "@/components/shop-shell";
import { LoginLink } from "@/components/login-link";
import { PasswordField } from "@/components/auth-panel";
import { NumberTicker } from "@/components/magic/number-ticker";
import { RCoinAmount } from "@/components/rcoin-amount";
import { authClient, confirmWithGoogle } from "@/lib/auth/client";
import { FRESH_MINUTES } from "@/lib/auth/google-2fa";
import { SignOutButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { formatUid } from "@/lib/profile/avatar";
import type { MyProfile } from "@/lib/profile/profile.server";
import { saveMyAvatar, saveMyName } from "@/lib/profile/profile-fns";
import { profileChanged, resizeAvatar, useMyProfile } from "@/lib/profile/use-profile";
import { useIsAdmin } from "@/lib/shop/use-admin";
import { useShop } from "@/lib/shop/use-shop";
import { useWalletBalance } from "@/lib/shop/use-wallet";

export const Route = createFileRoute("/profile")({ component: ProfilePage });

/**
 * Profile (owner 2026-12-07, accounts 2026-12-08): member number (UID), account
 * details, picture (tap it to change), password, two-step sign-in (2FA).
 */
function ProfilePage() {
  const { tx } = useLang();
  usePageTitle("โปรไฟล์", "Profile");
  const { user, isPending } = useCurrentUserState();
  const profile = useMyProfile();
  const admin = useIsAdmin();

  if (isPending)
    return (
      <ShopShell>
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      </ShopShell>
    );

  return (
    <ShopShell>
      <div className="profile mu-blur-fade">
        {user ? (
          <>
            <ProfileHead
              fallbackName={user.displayName ?? user.primaryEmail ?? ""}
              fallbackPhoto={user.profileImageUrl}
              profile={profile}
            />
            <WalletCard />
            {profile ? (
              <>
                <AccountCard profile={profile} />
                <PasswordCard profile={profile} />
                <TwoFactorCard profile={profile} />
              </>
            ) : profile === undefined ? (
              <p className="muted">{tx("กำลังโหลดข้อมูลบัญชี…", "Loading your account…")}</p>
            ) : null}
          </>
        ) : (
          <section className="card profile-card profile-guest">
            <img
              src="/brand/logo-v3-640.webp"
              alt=""
              width={640}
              height={357}
              className="profile-logo"
            />
            <p>
              {tx(
                "เข้าสู่ระบบเพื่อดูยอด R coin และติดตามคำสั่งซื้อของคุณ",
                "Sign in to see your R coin and your orders.",
              )}
            </p>
            <LoginLink next="/profile" className="btn btn-primary btn-lg">
              {tx("เข้าสู่ระบบ / สมัครสมาชิก", "Sign in / Register")}
            </LoginLink>
          </section>
        )}
        <ProfileMenu signedIn={!!user} admin={admin} />
      </div>
    </ShopShell>
  );
}

function ProfileHead({
  fallbackName,
  fallbackPhoto,
  profile,
}: {
  fallbackName: string;
  fallbackPhoto: string | null;
  profile: MyProfile | null | undefined;
}) {
  const { tx } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const shownName = profile?.name ?? fallbackName;
  const photo = profile?.avatar ?? profile?.providerImage ?? fallbackPhoto;
  const uid = formatUid(profile?.uid);

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const avatar = await resizeAvatar(file);
      const r = await saveMyAvatar({ data: { avatar } });
      if (!r.ok)
        setMessage(
          tx("ใช้รูปนี้ไม่ได้ ลองรูป JPG หรือ PNG", "Can't use that picture. Try a JPG or PNG."),
        );
      else profileChanged();
    } catch {
      setMessage(tx("เปลี่ยนรูปไม่สำเร็จ ลองอีกครั้ง", "Couldn't change the picture. Try again."));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    setBusy(true);
    await saveMyAvatar({ data: { avatar: null } }).catch(() => null);
    profileChanged();
    setBusy(false);
  }

  async function onName(event: FormEvent) {
    event.preventDefault();
    const r = await saveMyName({ data: { name } }).catch(() => null);
    if (r?.ok) {
      setEditing(false);
      profileChanged();
      void authClient.getSession({ query: { disableCookieCache: true } }).catch(() => undefined);
    } else setMessage(tx("บันทึกชื่อไม่สำเร็จ", "Couldn't save the name."));
  }

  return (
    <section className="card profile-card profile-head">
      <button
        type="button"
        className={busy ? "profile-avatar is-busy" : "profile-avatar"}
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        aria-label={tx("เปลี่ยนรูปโปรไฟล์", "Change profile picture")}
      >
        {photo ? (
          <img src={photo} alt="" referrerPolicy="no-referrer" />
        ) : (
          <b aria-hidden="true">{shownName.charAt(0).toUpperCase()}</b>
        )}
        <span className="profile-avatar-cam" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => void onPick(e.target.files?.[0])}
      />
      <div className="profile-who">
        {editing ? (
          <form className="profile-name-form" onSubmit={onName}>
            <input
              value={name}
              maxLength={60}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              aria-label={tx("ชื่อ", "Name")}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>
              {tx("บันทึก", "Save")}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
              {tx("ยกเลิก", "Cancel")}
            </button>
          </form>
        ) : (
          <h1>
            {shownName || tx("สมาชิก", "Member")}
            {profile ? (
              <button
                type="button"
                className="profile-edit"
                onClick={() => {
                  setName(shownName);
                  setEditing(true);
                }}
                aria-label={tx("แก้ชื่อ", "Edit name")}
              >
                ✎
              </button>
            ) : null}
          </h1>
        )}
        {profile?.email ? <p className="muted">{profile.email}</p> : null}
        {uid ? (
          <button
            type="button"
            className="profile-uid"
            onClick={() => {
              void navigator.clipboard?.writeText(uid).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            <small>UID</small> {uid}{" "}
            <span aria-live="polite">{copied ? tx("คัดลอกแล้ว", "Copied") : "⧉"}</span>
          </button>
        ) : null}
        <p className="profile-hint">
          {tx("แตะรูปเพื่อเปลี่ยน", "Tap the picture to change it")}
          {profile?.avatar ? (
            <>
              {" · "}
              <button
                type="button"
                className="auth-link"
                onClick={() => void removePhoto()}
                disabled={busy}
              >
                {tx("ลบรูป", "Remove")}
              </button>
            </>
          ) : null}
        </p>
        {message ? (
          <p className="error" role="alert">
            {message}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function AccountCard({ profile }: { profile: MyProfile }) {
  const { tx, lang } = useLang();
  const joined = new Date(profile.createdAt).toLocaleDateString(lang === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const methods = [
    profile.hasPassword ? tx("อีเมล + รหัสผ่าน", "Email + password") : null,
    profile.hasGoogle ? "Google" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="card profile-card">
      <h2 className="profile-title">{tx("ข้อมูลบัญชี", "Account")}</h2>
      <dl className="profile-facts">
        <Fact label={tx("เลขสมาชิก (UID)", "Member no. (UID)")} value={formatUid(profile.uid)} />
        <Fact label={tx("ชื่อ", "Name")} value={profile.name} />
        <Fact label={tx("อีเมล", "Email")} value={profile.email} />
        <Fact label={tx("สมัครเมื่อ", "Joined")} value={joined} />
        <Fact label={tx("เข้าสู่ระบบด้วย", "Signs in with")} value={methods || "-"} />
        <Fact
          label={tx("ยืนยัน 2 ขั้นตอน", "Two-step sign-in")}
          value={profile.twoFactorEnabled ? tx("เปิดอยู่ ✓", "On ✓") : tx("ปิดอยู่", "Off")}
          tone={profile.twoFactorEnabled ? "ok" : undefined}
        />
      </dl>
    </section>
  );
}

function Fact({ label, value, tone }: { label: string; value: ReactNode; tone?: "ok" }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={tone === "ok" ? "is-ok" : undefined}>{value}</dd>
    </div>
  );
}

/**
 * Back from Google with an error (?google=failed&card=…, Better Auth adds &error=…): the error
 * code once for that card (else null), and the address is cleaned. (Better Auth refuses a
 * callback URL with "#", which is why the card is a query value.) Still signed in either way.
 */
function takeGoogleFailure(card: "pw" | "2fa") {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  if (url.searchParams.get("google") !== "failed" || url.searchParams.get("card") !== card)
    return null;
  const code = url.searchParams.get("error") ?? "";
  for (const key of ["google", "card", "error", "error_description"]) url.searchParams.delete(key);
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  return code;
}

/** Back from Google: bring the card's message (else the card) into view; the address can't
 * carry "#card", and on small phones the bottom menu would cover a message at the card's end. */
function showCard(id: string) {
  window.setTimeout(() => {
    const card = document.getElementById(id);
    const note = card?.querySelector(".error, .profile-msg, [role=alert]");
    (note ?? card)?.scrollIntoView({ block: "center" });
  }, 350);
}

/** Thai/English text for Better Auth's OAuth error codes. */
function googleFailText(code: string, tx: (th: string, en: string) => string) {
  if (code === "access_denied")
    return tx(
      "ยกเลิกที่หน้า Google แล้ว ยังเข้าสู่ระบบอยู่ กดยืนยันใหม่ได้",
      "Cancelled at Google. You're still signed in.",
    );
  if (code === "account_already_linked_to_different_user")
    return tx(
      "บัญชี Google นี้ผูกกับบัญชีอื่นของร้านอยู่ เลือก Google ที่ใช้กับบัญชีนี้",
      "That Google account belongs to another shop account.",
    );
  if (code === "email_doesn't_match")
    return tx(
      "อีเมล Google ไม่ตรงกับบัญชีนี้ เลือกบัญชี Google ที่อีเมลตรงกัน (ยังเข้าสู่ระบบอยู่)",
      "That Google email isn't this account's. Pick the matching one (you're still signed in).",
    );
  return tx(
    "Google ยืนยันไม่สำเร็จ ลองอีกครั้ง (ยังเข้าสู่ระบบอยู่)",
    "Google couldn't confirm. Try again (you're still signed in).",
  );
}

/** Safari keeps the page when Back comes from Google: un-stick the "busy" button then. */
function useResetOnBack(reset: () => void) {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [reset]);
}

/** Change the password, or get a reset link by email (also sets one for Google-only accounts). */
function PasswordCard({ profile }: { profile: MyProfile }) {
  const { tx } = useLang();
  const { passwordReset } = useShop();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  useResetOnBack(useCallback(() => setBusy(false), []));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Back from a fresh Google sign-in (?pw=google): type a new password, no email or old password.
  const [viaGoogle, setViaGoogle] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const failed = takeGoogleFailure("pw");
    if (failed !== null) {
      showCard("pf-pw-card");
      return setMessage({ ok: false, text: googleFailText(failed, tx) });
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("pw") !== "google") return;
    showCard("pf-pw-card");
    url.searchParams.delete("pw");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    setViaGoogle(true);
  }, []);

  function googleFirst() {
    setBusy(true);
    setMessage(null);
    confirmWithGoogle("password", "/profile?pw=google", "/profile?google=failed&card=pw").catch(
      () => {
        setBusy(false);
        setMessage({
          ok: false,
          text: tx("เปิดหน้า Google ไม่สำเร็จ ลองอีกครั้ง", "Couldn't open Google. Try again."),
        });
      },
    );
  }

  async function saveViaGoogle(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (next.length < 8)
      return setMessage({
        ok: false,
        text: tx("รหัสใหม่ต้องมีอย่างน้อย 8 ตัว", "The new password needs 8+ characters"),
      });
    setBusy(true);
    const r = await authClient
      .$fetch<{ ok: boolean }>("/password/set-google", {
        method: "POST",
        body: { newPassword: next },
      })
      .catch(() => null);
    setBusy(false);
    const why = (r?.error as { message?: string } | null | undefined)?.message;
    if (!r?.data?.ok)
      return setMessage({
        ok: false,
        text:
          why === "NOT_FRESH"
            ? tx(
                `การยืนยัน Google หมดเวลา (เกิน ${FRESH_MINUTES} นาที) กดยืนยันอีกครั้ง`,
                `The Google check expired. Confirm again.`,
              )
            : why === "TWO_FACTOR_ON"
              ? tx(
                  "บัญชีนี้เปิด 2FA อยู่ ใช้ลิงก์รีเซ็ตทางอีเมลแทน",
                  "2FA is on for this account. Use the email reset link instead.",
                )
              : tx("ตั้งรหัสผ่านไม่สำเร็จ ลองอีกครั้ง", "Couldn't set the password. Try again."),
      });
    setNext("");
    setViaGoogle(false);
    profileChanged();
    setMessage({
      ok: true,
      text: tx(
        "ตั้งรหัสผ่านใหม่แล้ว ✓ อุปกรณ์อื่นจะต้องเข้าสู่ระบบใหม่",
        "New password set ✓ Other devices are signed out.",
      ),
    });
  }

  async function change(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (next.length < 8)
      return setMessage({
        ok: false,
        text: tx("รหัสใหม่ต้องมีอย่างน้อย 8 ตัว", "The new password needs 8+ characters"),
      });
    setBusy(true);
    const r = await authClient
      .changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
      .catch(() => null);
    setBusy(false);
    if (!r || r.error) {
      setMessage({
        ok: false,
        text:
          r?.error?.status === 429
            ? tx("ลองหลายครั้งเกินไป รอสักครู่", "Too many tries. Wait a moment.")
            : tx("รหัสผ่านเดิมไม่ถูกต้อง", "The current password is wrong"),
      });
      return;
    }
    setCurrent("");
    setNext("");
    setMessage({
      ok: true,
      text: tx(
        "เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นจะต้องเข้าสู่ระบบใหม่",
        "Password changed. Other devices are signed out.",
      ),
    });
  }

  async function sendLink() {
    setBusy(true);
    setMessage(null);
    const r = await authClient
      .requestPasswordReset({ email: profile.email, redirectTo: "/reset-password" })
      .catch(() => null);
    setBusy(false);
    setMessage(
      r && !r.error
        ? {
            ok: true,
            text: tx(
              `ส่งลิงก์ไปที่ ${profile.email} แล้ว (เช็กสแปมด้วย) ใช้ได้ 1 ชั่วโมง`,
              `Link sent to ${profile.email} (check spam). It works for 1 hour.`,
            ),
          }
        : {
            ok: false,
            text: tx("ส่งอีเมลไม่สำเร็จ ลองใหม่ภายหลัง", "Couldn't send the email. Try later."),
          },
    );
  }

  return (
    <section className="card profile-card" id="pf-pw-card">
      <h2 className="profile-title">
        {profile.hasPassword
          ? tx("เปลี่ยนรหัสผ่าน", "Change password")
          : tx("ตั้งรหัสผ่าน", "Set a password")}
      </h2>
      {viaGoogle ? (
        <form className="profile-form" onSubmit={saveViaGoogle}>
          <p className="profile-ok">
            {tx(
              "ยืนยันด้วย Google แล้ว ✓ ตั้งรหัสผ่านใหม่ได้เลย",
              "Confirmed with Google ✓ Set your new password",
            )}
          </p>
          <PasswordField
            id="pf-new-google"
            label={tx("รหัสผ่านใหม่", "New password")}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !next}>
            {busy ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึกรหัสผ่านใหม่", "Save new password")}
          </button>
        </form>
      ) : profile.hasPassword ? (
        <form className="profile-form" onSubmit={change}>
          <PasswordField
            id="pf-current"
            label={tx("รหัสผ่านเดิม", "Current password")}
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
          <PasswordField
            id="pf-new"
            label={tx("รหัสผ่านใหม่", "New password")}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !current || !next}>
            {busy ? tx("กำลังบันทึก…", "Saving…") : tx("เปลี่ยนรหัสผ่าน", "Change password")}
          </button>
        </form>
      ) : (
        <p className="muted">
          {tx(
            "บัญชีนี้เข้าด้วย Google ยังไม่มีรหัสผ่าน ตั้งรหัสผ่านไว้เพื่อเข้าด้วยอีเมลได้ด้วย",
            "This account signs in with Google and has no password. Set one to sign in by email too.",
          )}
        </p>
      )}
      {/* Not while 2FA is on: a password set via Google could then turn 2FA off. */}
      {profile.hasGoogle && !viaGoogle && !profile.twoFactorEnabled ? (
        <button
          type="button"
          className="btn btn-outline profile-google"
          onClick={googleFirst}
          disabled={busy}
        >
          <GoogleMark />
          {profile.hasPassword
            ? tx("ลืมรหัสเดิม? ตั้งใหม่ด้วย Google", "Forgot it? Set a new one with Google")
            : tx("ตั้งรหัสผ่านด้วย Google", "Set a password with Google")}
        </button>
      ) : null}
      {passwordReset && !viaGoogle ? (
        <button
          type="button"
          className={
            profile.hasPassword || profile.hasGoogle ? "auth-link profile-reset" : "btn btn-outline"
          }
          onClick={() => void sendLink()}
          disabled={busy}
        >
          {profile.hasPassword
            ? tx(
                "ลืมรหัสเดิม? ส่งลิงก์รีเซ็ตรหัสผ่านไปที่อีเมล",
                "Forgot it? Email me a reset link",
              )
            : tx("ส่งลิงก์ตั้งรหัสผ่าน", "Email me a link")}
        </button>
      ) : null}
      {message ? (
        <p className={message.ok ? "profile-ok" : "error"} role="status">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}

type Setup = { uri: string; qr: string; secret: string; backupCodes: string[] };

/** Two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, …). */
function TwoFactorCard({ profile }: { profile: MyProfile }) {
  const { tx } = useLang();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useResetOnBack(useCallback(() => setBusy(false), []));
  const [error, setError] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const on = profile.twoFactorEnabled;

  const showSetup = useCallback(async (data: { totpURI: string; backupCodes: string[] }) => {
    const { default: QRCode } = await import("qrcode");
    const qr = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 220 });
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    setSetup({ uri: data.totpURI, qr, secret, backupCodes: data.backupCodes });
  }, []);

  async function start(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const r = await authClient.twoFactor.enable({ password }).catch(() => null);
    if (!r || r.error || !r.data) {
      setBusy(false);
      // 400 = Better Auth's "invalid password"; anything else is a hiccup, not the password.
      return setError(
        !r || r.error?.status !== 400
          ? tx(
              "ระบบไม่ตอบ ลองใหม่อีกครั้ง หรือยืนยันด้วย Google แทน",
              "Something went wrong. Try again, or confirm with Google.",
            )
          : tx(
              'รหัสผ่านไม่ถูกต้อง ลืมรหัส? กด "ยืนยันด้วย Google" แทนได้',
              'Wrong password. Forgot it? Use "Confirm with Google" instead.',
            ),
      );
    }
    await showSetup(r.data);
    setPassword("");
    setBusy(false);
  }

  // Confirm with Google (owner 2026-12-21): Google confirms the signed-in account (no sign-out),
  // we come back here with ?twofa=google, and the server starts the setup if it was just now.
  function viaGoogle() {
    setError("");
    setBusy(true);
    confirmWithGoogle("2fa", "/profile?twofa=google", "/profile?google=failed&card=2fa").catch(
      () => {
        setBusy(false);
        setError(tx("เปิดหน้า Google ไม่สำเร็จ ลองอีกครั้ง", "Couldn't open Google. Try again."));
      },
    );
  }
  const googleTried = useRef(false);
  useEffect(() => {
    if (googleTried.current || on || typeof window === "undefined") return;
    const failed = takeGoogleFailure("2fa");
    if (failed !== null) {
      googleTried.current = true;
      showCard("pf-2fa-card");
      setError(googleFailText(failed, tx));
      return;
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("twofa") !== "google") return;
    googleTried.current = true;
    showCard("pf-2fa-card");
    url.searchParams.delete("twofa");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    setBusy(true);
    authClient
      .$fetch<{ totpURI: string; backupCodes: string[] }>("/two-factor/enable-google", {
        method: "POST",
        body: {},
      })
      .then(async (r) => {
        if (r.data) return showSetup(r.data);
        const why = (r.error as { message?: string } | null)?.message;
        setError(
          why === "NOT_FRESH"
            ? tx(
                `การยืนยัน Google หมดเวลา (เกิน ${FRESH_MINUTES} นาที) กด "ยืนยันด้วย Google" อีกครั้ง`,
                `The Google check expired (over ${FRESH_MINUTES} minutes). Tap "Confirm with Google" again.`,
              )
            : why === "NO_GOOGLE"
              ? tx("บัญชีนี้ยังไม่ได้เชื่อม Google", "This account isn't linked to Google.")
              : tx(
                  "ยืนยันด้วย Google ไม่สำเร็จ ลองอีกครั้ง",
                  "Couldn't confirm with Google. Try again.",
                ),
        );
      })
      .catch(() =>
        setError(
          tx("ยืนยันด้วย Google ไม่สำเร็จ ลองอีกครั้ง", "Couldn't confirm with Google. Try again."),
        ),
      )
      .finally(() => setBusy(false));
  }, [on, showSetup, tx]);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setError("");
    const clean = code.replace(/\D/g, "");
    if (clean.length !== 6)
      return setError(tx("พิมพ์รหัส 6 หลักจากแอป", "Type the 6-digit code from the app"));
    setBusy(true);
    const r = await authClient.twoFactor.verifyTotp({ code: clean }).catch(() => null);
    setBusy(false);
    if (!r || r.error)
      return setError(
        tx("รหัสไม่ถูกต้อง ลองรหัสล่าสุดในแอป", "Wrong code. Try the newest one in the app"),
      );
    setCodes(setup?.backupCodes ?? null);
    setSetup(null);
    setCode("");
    profileChanged();
  }

  async function turnOff(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const r = await authClient.twoFactor.disable({ password }).catch(() => null);
    setBusy(false);
    if (!r || r.error) return setError(tx("รหัสผ่านไม่ถูกต้อง", "Wrong password"));
    setPassword("");
    setCodes(null);
    profileChanged();
  }

  return (
    <section
      id="pf-2fa-card"
      className={on ? "card profile-card profile-2fa is-on" : "card profile-card profile-2fa"}
    >
      <h2 className="profile-title">
        {tx("ยืนยันตัวตน 2 ขั้นตอน (2FA)", "Two-step sign-in (2FA)")}
        <span className={on ? "profile-badge is-on" : "profile-badge"}>
          {on ? tx("เปิดอยู่", "On") : tx("ปิดอยู่", "Off")}
        </span>
      </h2>
      <p className="muted">
        {tx(
          "เข้าสู่ระบบด้วยอีเมลแล้วต้องใส่รหัส 6 หลักจากแอป Authenticator ในมือถือด้วย คนอื่นรู้รหัสผ่านก็เข้าไม่ได้",
          "After your email + password you also type a 6-digit code from an authenticator app, so a stolen password isn't enough.",
        )}
      </p>
      {codes ? (
        <div className="profile-codes">
          <b>
            {tx(
              "เปิด 2FA แล้ว ✓ เก็บรหัสสำรองไว้ที่ปลอดภัย (ใช้ได้รหัสละครั้งเมื่อไม่มีมือถือ)",
              "2FA is on ✓ Keep these backup codes somewhere safe (each works once)",
            )}
          </b>
          <ol>
            {codes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void navigator.clipboard?.writeText(codes.join("\n"))}
          >
            {tx("คัดลอกทั้งหมด", "Copy all")}
          </button>
        </div>
      ) : null}
      {!profile.hasPassword && !(profile.hasGoogle && !on) ? (
        <p className="profile-note">
          {on
            ? tx(
                "ปิด 2FA ต้องใช้รหัสผ่าน ตั้งรหัสผ่านในกล่องด้านบนก่อน",
                "Turning 2FA off needs a password. Set one above first.",
              )
            : tx(
                "ตั้งรหัสผ่านก่อน (กล่องด้านบน) แล้วจึงเปิด 2FA ได้",
                "Set a password first (above), then you can turn on 2FA.",
              )}
        </p>
      ) : setup ? (
        <form className="profile-form profile-2fa-setup" onSubmit={confirm}>
          <ol className="profile-steps">
            <li>
              {tx(
                "เปิดแอป Google Authenticator / Microsoft Authenticator",
                "Open Google Authenticator / Microsoft Authenticator",
              )}
            </li>
            <li>
              {tx("สแกน QR นี้ (หรือพิมพ์รหัสด้านล่าง)", "Scan this QR (or type the key below)")}
            </li>
            <li>{tx("พิมพ์รหัส 6 หลักที่แอปแสดง", "Type the 6-digit code the app shows")}</li>
          </ol>
          <img
            className="profile-2fa-qr"
            src={setup.qr}
            alt={tx("QR สำหรับแอป Authenticator", "Authenticator QR")}
            width={220}
            height={220}
          />
          <code className="profile-secret">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          <input
            className="otp-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            aria-label={tx("รหัส 6 หลัก", "6-digit code")}
          />
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? tx("กำลังตรวจ…", "Checking…") : tx("ยืนยันและเปิด 2FA", "Verify and turn on")}
          </button>
          <button type="button" className="auth-link" onClick={() => setSetup(null)}>
            {tx("ยกเลิก", "Cancel")}
          </button>
        </form>
      ) : (
        <form className="profile-form" onSubmit={on ? turnOff : start}>
          {!on && profile.hasGoogle ? (
            <>
              <button
                type="button"
                className="btn btn-primary profile-google"
                onClick={viaGoogle}
                disabled={busy}
              >
                <GoogleMark />
                {busy
                  ? tx("กำลังทำ…", "Working…")
                  : tx("ยืนยันด้วย Google แล้วเปิด 2FA", "Confirm with Google, then turn on")}
              </button>
              <p className="muted profile-or">
                {profile.hasPassword
                  ? tx(
                      "ระบบจะให้ล็อกอิน Google อีกครั้งเพื่อยืนยันว่าเป็นคุณ · หรือใช้รหัสผ่าน",
                      "You sign in with Google once more to prove it's you · or use your password",
                    )
                  : tx(
                      "ระบบจะให้ล็อกอิน Google อีกครั้งเพื่อยืนยันว่าเป็นคุณ",
                      "You sign in with Google once more to prove it's you",
                    )}
              </p>
            </>
          ) : null}
          {on || profile.hasPassword ? (
            <>
              <PasswordField
                id="pf-2fa"
                label={tx("ยืนยันด้วยรหัสผ่าน", "Confirm with your password")}
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
              />
              <button
                className={on || profile.hasGoogle ? "btn btn-outline" : "btn btn-primary"}
                type="submit"
                disabled={busy || !password}
              >
                {busy
                  ? tx("กำลังทำ…", "Working…")
                  : on
                    ? tx("ปิด 2FA", "Turn off 2FA")
                    : tx("เปิด 2FA ด้วยรหัสผ่าน", "Turn on with password")}
              </button>
            </>
          ) : null}
        </form>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function WalletCard() {
  const { tx } = useLang();
  const balance = useWalletBalance();
  return (
    <section className="card profile-card profile-wallet">
      <div className="profile-balance balance-card">
        <div>
          <small className="muted">{tx("ยอด R coin", "R coin balance")}</small>
          <RCoinAmount className="profile-amount">
            <NumberTicker value={balance} />
          </RCoinAmount>
        </div>
      </div>
      <Link to="/wallet" className="btn btn-primary">
        {tx("เติม R coin", "Top up R coin")}
      </Link>
    </section>
  );
}

function ProfileMenu({ signedIn, admin }: { signedIn: boolean; admin: boolean }) {
  const { tx, lang, setLang } = useLang();
  const { settings } = useShop();
  const view = useDesktopView();
  return (
    <nav className="card profile-card profile-menu" aria-label={tx("เมนูโปรไฟล์", "Profile menu")}>
      {signedIn ? (
        <Link to="/orders" className="profile-link">
          <Row icon="📦" text={tx("คำสั่งซื้อของฉัน", "My orders")} />
        </Link>
      ) : null}
      <Link to="/cart" className="profile-link">
        <Row icon="🛒" text={tx("ตะกร้าสินค้า", "Cart")} />
      </Link>
      <Link to="/" hash="how" className="profile-link">
        <Row icon="📖" text={tx("วิธีเติม", "How it works")} />
      </Link>
      <button
        type="button"
        className="profile-link"
        onClick={() => setLang(lang === "th" ? "en" : "th")}
      >
        <Row icon="🌐" text={tx("ภาษา", "Language")} end={lang === "th" ? "ไทย" : "English"} />
      </button>
      <button type="button" className="profile-link" onClick={view.toggle}>
        <Row
          icon="🖥️"
          text={tx("ดูแบบเดสก์ท็อป", "Desktop view")}
          end={view.desktop ? tx("เปิด", "On") : tx("ปิด", "Off")}
        />
      </button>
      <ContactAdmin className="profile-link" href={settings.contactUrl}>
        <Row icon="💬" text={tx("แชทกับแอดมิน", "Chat with us")} />
      </ContactAdmin>
      {settings.facebookUrl ? (
        <a
          className="profile-link"
          href={settings.facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Row icon="📘" text={tx("เพจ Facebook", "Facebook page")} />
        </a>
      ) : null}
      {admin ? (
        <Link to="/admin" className="profile-link">
          <Row icon="🛠️" text={tx("หลังร้าน", "Admin")} />
        </Link>
      ) : null}
      {signedIn ? <SignOutButton className="profile-link profile-out" /> : null}
    </nav>
  );
}

function Row({ icon, text, end }: { icon: string; text: string; end?: ReactNode }) {
  return (
    <>
      <span className="profile-ico" aria-hidden="true">
        {icon}
      </span>
      <span className="profile-text">{text}</span>
      {end ? <span className="profile-end">{end}</span> : null}
      <span className="profile-chev" aria-hidden="true">
        ›
      </span>
    </>
  );
}

/** Google "G" mark for the confirm button (official colours). */
function GoogleMark() {
  return (
    <svg className="google-mark" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
