"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	browserSupportsWebAuthn,
	browserSupportsWebAuthnAutofill,
	startAuthentication,
	WebAuthnAbortService,
} from "@simplewebauthn/browser";
import { ArrowLeft, KeyRound, Loader2, LockKeyhole, Mail } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { AppSlot } from "@/plugins/app-pages";
import { WaveAuthShell } from "@/components/auth/wave/wave-auth-shell";
import {
  EnvelopeTile,
  OtpBoxes,
  PetalSpinner,
  SuccessBadge,
  WaveField,
  WavePasswordField,
  type OtpState,
} from "@/components/auth/wave/wave-parts";
import { Button } from "@/design-system";
import { TurnstileField } from "@/components/auth/turnstile";
import { authErrorText } from "@/lib/auth/error-messages";
import { isPasskeyCancellation } from "@/lib/auth/webauthn/browser-errors";
import {
	finishPasskeyLogin,
	requestPasskeyLoginOptions,
	submitLogin,
	submitMfaCode,
	submitPasskeyLogin,
	submitPasskeyMfa,
} from "./utils";

export function LoginClient({ adding = false }: { adding?: boolean }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);
  // Set once the password is accepted for an account with a second factor.
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [methods, setMethods] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const runningRef = useRef(false);
  // Shown on the code step: the boxes, a wrong code, the check, or the success badge.
  const [codeState, setCodeState] = useState<OtpState>("idle");
  const [codeMode, setCodeMode] = useState<"otp" | "text">("otp");
  // Set once signed in, while the mailbox opens behind the success badge.
  const [signedIn, setSignedIn] = useState(false);
  // Set while another kind of account is being added: its app shows its own sign-in instead of this form.
  const [externalAccount, setExternalAccount] = useState(false);

  const finish = useCallback((redirect?: string) => {
    setSignedIn(true);
    router.replace(redirect ?? "/");
    router.refresh();
  }, [router]);

  // Offer saved passkeys through the browser's credential picker. This is
  // conditional mediation: it never opens a modal on its own.
  useEffect(() => {
    let cancelled = false;
    if (!browserSupportsWebAuthn()) return;
    void (async () => {
      try {
        if (!(await browserSupportsWebAuthnAutofill())) return;
        const options = await requestPasskeyLoginOptions();
        if (cancelled || !options.options || !options.ceremonyToken) return;
        const response = await startAuthentication({
          optionsJSON: options.options as Parameters<typeof startAuthentication>[0]["optionsJSON"],
          useBrowserAutofill: true,
        });
        if (cancelled || runningRef.current) return;
        runningRef.current = true;
        setLoading(true);
        const { ok, data } = await finishPasskeyLogin(options, response);
        if (ok) finish(data.redirect);
      } catch {
        // No credential chosen, a cancelled prompt, or an unavailable
        // autofill surface is not an error on page load.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [finish]);

  async function onPasskey() {
    if (!browserSupportsWebAuthn()) {
      setError(t("passkey.browserUnsupported"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await submitPasskeyLogin();
      if (!ok) {
        setError(authErrorText(data.code, t, "passkey.loginFailed"));
        return;
      }
      finish(data.redirect);
    } catch (err) {
      setError(isPasskeyCancellation(err) ? t("authError.passkeyCancelled") : t("authError.passkeyUnavailable"));
    } finally {
      setLoading(false);
    }
  }

  async function onPasskeyMfa() {
    if (!challengeToken) return;
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await submitPasskeyMfa(challengeToken);
      if (!ok) {
        if (data.code === "passkey_expired") leaveCodeStep();
        setError(authErrorText(data.code, t, "passkey.loginFailed"));
        return;
      }
      finish(data.redirect);
    } catch (err) {
      setError(isPasskeyCancellation(err) ? t("authError.passkeyCancelled") : t("authError.passkeyUnavailable"));
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const { ok, data } = await submitLogin(new FormData(e.currentTarget));
      if (!ok) {
        setError(authErrorText(data.code, t, "auth.loginFailed"));
        setTurnstileReset((value) => value + 1);
        return;
      }
      if (data.mfaRequired && data.challengeToken) {
        const nextMethods = data.methods ?? [];
        setChallengeToken(data.challengeToken);
        setMethods(nextMethods);
        setCode("");
        setCodeState("idle");
        // Only recovery codes left: they are letters, not six digits.
        setCodeMode(nextMethods.length > 0 && !nextMethods.includes("totp") ? "text" : "otp");
        return;
      }
      finish(data.redirect);
    } catch (error) {
      setError(
        error instanceof DOMException && error.name === "TimeoutError"
          ? t("auth.loginTimeout")
          : t("auth.loginUnreachable"),
      );
      setTurnstileReset((value) => value + 1);
    } finally {
      setLoading(false);
    }
  }

  async function submitCode(value: string) {
    if (!challengeToken || runningRef.current) return;
    runningRef.current = true;
    setLoading(true);
    setError(null);
    setCodeState("checking");
    try {
      const { ok, data } = await submitMfaCode(challengeToken, value);
      if (!ok) {
        if (data.code === "passkey_expired") {
          leaveCodeStep();
        } else {
          setCodeState("error");
        }
        setError(authErrorText(data.code, t, "auth.codeMismatch"));
        return;
      }
      setCodeState("success");
      finish(data.redirect);
    } catch {
      setCodeState("error");
      setError(t("auth.loginUnreachable"));
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }

  function onSubmitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitCode(code);
  }

  function leaveCodeStep() {
    setChallengeToken(null);
    setMethods([]);
    setCode("");
    setCodeState("idle");
    setCodeMode("otp");
  }

  if (signedIn && !challengeToken) {
    return (
      <WaveAuthShell title={t("auth.wave.signedIn")} description={t("auth.wave.opening")}>
        <div className="wave-step" role="status">
          <div className="wave-stage"><SuccessBadge /></div>
          <p className="wave-step-title">{t("auth.wave.signedIn")}</p>
          <p className="wave-step-sub">{t("auth.wave.opening")}</p>
        </div>
      </WaveAuthShell>
    );
  }

  if (challengeToken) {
    // An empty method list means the server did not say, so keep the code
    // field: it is the only method that can still work.
    const hasCodeMethods = methods.length === 0 || methods.includes("totp") || methods.includes("recovery");
    const canUsePasskey = methods.includes("passkey");
    const canUseRecovery = methods.length === 0 || methods.includes("recovery");
    const canUseOtp = methods.length === 0 || methods.includes("totp");
    const description = canUsePasskey
      ? hasCodeMethods
        ? t("auth.mfaPasskeyOrCodeDescription")
        : t("auth.mfaPasskeyDescription")
      : methods.length === 0 || methods.includes("recovery")
        ? t("auth.mfaDescription")
        : t("auth.mfaCodeDescription");
    const stepTitle =
      codeState === "success"
        ? t("auth.wave.verified")
        : codeState === "checking"
          ? t("auth.wave.checking")
          : codeState === "error"
            ? t("auth.wave.retryTitle")
            : codeMode === "otp"
              ? t("auth.wave.otpTitle")
              : t("auth.wave.recoveryTitle");
    const stepSub =
      codeState === "success"
        ? t("auth.wave.opening")
        : codeState === "checking"
          ? null
          : codeState === "error"
            ? error
            : codeMode === "otp"
              ? t("auth.wave.otpDescription")
              : t("auth.wave.recoveryDescription");
    const busy = codeState === "checking" || codeState === "success";
    return (
      <WaveAuthShell title={t("auth.mfaTitle")} description={description} collapsed>
        <form onSubmit={onSubmitCode} className="space-y-6">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 text-fg-muted"
            disabled={busy}
            onClick={() => {
              leaveCodeStep();
              setError(null);
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            {t("auth.backToSignIn")}
          </Button>

          {hasCodeMethods && (
            <div className="wave-step" data-state={codeState}>
              <EnvelopeTile />
              <p key={stepTitle} className="wave-step-title">{stepTitle}</p>
              {stepSub && <p key={stepSub} className="wave-step-sub" role={codeState === "error" ? "alert" : undefined}>{stepSub}</p>}
              <div className="wave-stage">
                {codeState === "success" ? (
                  <SuccessBadge />
                ) : codeState === "checking" ? (
                  <PetalSpinner label={t("auth.wave.checking")} />
                ) : codeMode === "otp" ? (
                  <OtpBoxes
                    value={code}
                    state={codeState}
                    label={t("auth.codeLabel")}
                    onChange={(value) => {
                      setCode(value);
                      if (codeState === "error") {
                        setCodeState("idle");
                        setError(null);
                      }
                    }}
                    onComplete={(value) => void submitCode(value)}
                  />
                ) : (
                  <div className="w-full">
                    <WaveField
                      id="code"
                      name="code"
                      icon={KeyRound}
                      label={t("auth.codeOrRecovery")}
                      value={code}
                      onChange={(event) => {
                        setCode(event.target.value);
                        if (codeState === "error") setCodeState("idle");
                      }}
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoFocus
                      invalid={codeState === "error"}
                      required
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {!busy && hasCodeMethods && (
            <div className="space-y-3">
              {codeMode === "text" && (
                <Button type="submit" className="wave-primary" disabled={loading || !code.trim()}>
                  {t("auth.verify")}
                </Button>
              )}
              {canUseRecovery && canUseOtp && (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-sm text-fg-muted"
                  onClick={() => {
                    setCodeMode(codeMode === "otp" ? "text" : "otp");
                    setCode("");
                    setCodeState("idle");
                    setError(null);
                  }}
                >
                  {codeMode === "otp" ? t("auth.wave.useRecovery") : t("auth.wave.useAuthenticator")}
                </Button>
              )}
            </div>
          )}

          {canUsePasskey && !busy && (
            <div className="space-y-4">
              {hasCodeMethods && <p className="wave-divider">{t("auth.wave.orContinue")}</p>}
              <Button type="button" className={hasCodeMethods ? "wave-secondary" : "wave-primary"} disabled={loading} onClick={() => void onPasskeyMfa()}>
                <KeyRound className="h-4 w-4" />
                {t("passkey.usePasskey")}
              </Button>
            </div>
          )}

          {error && !hasCodeMethods && (
            <p id="mfa-error" role="alert" className="wave-error">{error}</p>
          )}
          {!hasCodeMethods && (
            <p className="text-xs leading-5 text-fg-muted">{t("passkey.lostAllHint")}</p>
          )}
        </form>
      </WaveAuthShell>
    );
  }

  return (
    <WaveAuthShell
      title={adding ? t("auth.addAnother") : t("auth.wave.welcome")}
      description={adding ? t("auth.addDescription") : t("auth.wave.welcomeDescription")}
    >
      {adding && <AppSlot app="email-client" name="provider-picker" onExternal={setExternalAccount} />}
      <form method="post" onSubmit={onSubmit} className="space-y-6" hidden={externalAccount}>
        <div>
          <WaveField
            id="email"
            name="email"
            type="email"
            icon={Mail}
            label={t("auth.email")}
            autoComplete="username webauthn"
            invalid={Boolean(error)}
            aria-describedby={error ? "login-error" : undefined}
            required
          />
          <WavePasswordField
            id="password"
            name="password"
            icon={LockKeyhole}
            label={t("auth.password")}
            showLabel={t("auth.wave.showPassword")}
            hideLabel={t("auth.wave.hidePassword")}
            autoComplete="current-password"
            invalid={Boolean(error)}
            aria-describedby={error ? "login-error" : undefined}
            required
          />
          <div className="mt-3 flex justify-end">
            <Link href="/forgot-password" className="wave-link">
              {t("auth.forgotPassword")}
            </Link>
          </div>
        </div>
        {error && (
          <p id="login-error" role="alert" key={error} className="wave-error">
            {error}
          </p>
        )}
        <TurnstileField resetSignal={turnstileReset} />
        <Button type="submit" className="wave-primary" disabled={loading}>
          {loading && <Loader2 className="wave-spin h-4 w-4" />}
          {loading ? t("auth.signingIn") : t("auth.signIn")}
        </Button>
        <p className="wave-divider">{t("auth.wave.orContinue")}</p>
        <Button type="button" className="wave-secondary" disabled={loading} onClick={() => void onPasskey()}>
          <KeyRound className="h-4 w-4" />
          {t("passkey.signIn")}
        </Button>
        <details className="text-center">
          <summary className="cursor-pointer list-none text-xs font-medium text-fg-muted underline decoration-line underline-offset-2 hover:text-fg [&::-webkit-details-marker]:hidden">
            {t("passkey.cantUse")}
          </summary>
          <p className="mt-2 rounded-2xl border border-line-subtle bg-surface px-4 py-3 text-left text-xs leading-5 text-fg-muted">
            {t("passkey.lostAllHint")}
          </p>
        </details>
        {adding && (
          <Button type="button" variant="ghost" className="h-11 w-full rounded-full" disabled={loading} onClick={() => router.back()}>
            {t("common.cancel")}
          </Button>
        )}
      </form>
    </WaveAuthShell>
  );
}
