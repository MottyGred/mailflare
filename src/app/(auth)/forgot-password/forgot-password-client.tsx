"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Mail } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { WaveAuthShell } from "@/components/auth/wave/wave-auth-shell";
import { WaveField } from "@/components/auth/wave/wave-parts";
import { TurnstileField } from "@/components/auth/turnstile";
import { Button } from "@/design-system";
import { requestPasswordReset } from "./utils";

export function ForgotPasswordClient() {
	const { t } = useLanguage();
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [sent, setSent] = useState(false);
	const [turnstileReset, setTurnstileReset] = useState(0);

	async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLoading(true);
		setError(null);
		try {
			const result = await requestPasswordReset(new FormData(event.currentTarget));
			if (!result.ok) {
				setError(result.error ?? t("auth.forgot.error"));
				setTurnstileReset((value) => value + 1);
				return;
			}
			setSent(true);
		} catch {
			setError(t("auth.serverUnreachable"));
			setTurnstileReset((value) => value + 1);
		} finally {
			setLoading(false);
		}
	}

	return (
		<WaveAuthShell
			title={t("auth.forgot.title")}
			description={
				sent ? undefined : t("auth.forgot.description")
			}
			footer={
				<Link href="/login" className="wave-link inline-flex items-center gap-1.5">
					<ArrowLeft className="h-4 w-4" />
					{t("auth.backToSignIn")}
				</Link>
			}
		>
			{sent && (
				<p role="status" className="rounded-xl border border-success-line bg-success-tint px-4 py-3 text-sm font-medium text-success">
					{t("auth.forgot.sent")}
				</p>
			)}
			{!sent && (
				<form onSubmit={onSubmit} className="space-y-5">
					<div className="space-y-2">
						<WaveField id="email" name="email" type="email" icon={Mail} label={t("auth.email")} autoComplete="email" required autoFocus invalid={Boolean(error)} />
						<p className="pl-8 text-xs text-fg-muted">{t("auth.forgot.hint")}</p>
					</div>
					{error && (
						<p role="alert" key={error} className="wave-error">{error}</p>
					)}
					<TurnstileField resetSignal={turnstileReset} />
					<Button type="submit" className="wave-primary" disabled={loading}>
						{loading ? t("auth.sending") : t("auth.sendReset")}
					</Button>
				</form>
			)}
		</WaveAuthShell>
	);
}
