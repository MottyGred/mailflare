"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, SettingRow, Switch } from "@/design-system";
import { addAutoSortTotals, emptyAutoSortTotals, type AutoSortTotals } from "./auto-sort-card-utils";

/** Admin card: automatic sorting into Promociones, Redes sociales and Notificaciones, and sorting existing mail. */
export function AutoSortCard() {
	const { t } = useLanguage();
	const [enabled, setEnabled] = useState<boolean | null>(null);
	const [saving, setSaving] = useState(false);
	const [running, setRunning] = useState(false);
	const [totals, setTotals] = useState<AutoSortTotals | null>(null);
	const [error, setError] = useState("");

	useEffect(() => {
		let active = true;
		void fetch("/api/admin/auto-sort", { cache: "no-store" })
			.then((response) => response.ok ? response.json() as Promise<{ enabled: boolean }> : Promise.reject(new Error(t("autoSort.loadFailed"))))
			.then((data) => { if (active) setEnabled(data.enabled); })
			.catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : t("autoSort.loadFailed")); });
		return () => { active = false; };
	}, [t]);

	async function toggle(checked: boolean) {
		setSaving(true);
		setError("");
		setEnabled(checked);
		try {
			const response = await fetch("/api/admin/auto-sort", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: checked }) });
			if (!response.ok) throw new Error(t("autoSort.saveFailed"));
		} catch (reason) {
			setEnabled(!checked);
			setError(reason instanceof Error ? reason.message : t("autoSort.saveFailed"));
		} finally { setSaving(false); }
	}

	async function sortExisting() {
		setRunning(true);
		setError("");
		let running = emptyAutoSortTotals();
		setTotals(running);
		let cursor: string | null = null;
		try {
			do {
				const response: Response = await fetch("/api/admin/auto-sort", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cursor }) });
				if (!response.ok) throw new Error(t("autoSort.runFailed"));
				const batch = await response.json() as Parameters<typeof addAutoSortTotals>[1] & { nextCursor: string | null };
				running = addAutoSortTotals(running, batch);
				setTotals(running);
				cursor = batch.nextCursor;
			} while (cursor);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : t("autoSort.runFailed"));
		} finally { setRunning(false); }
	}

	return <Card className="rounded-3xl border-0 bg-surface p-6">
		<CardHeader className="py-0"><CardTitle>{t("autoSort.title")}</CardTitle><CardDescription>{t("autoSort.description")}</CardDescription></CardHeader>
		<CardContent className="space-y-4 pt-6">
			<SettingRow label={t("autoSort.enabled")} htmlFor="auto-sort-enabled" description={t("autoSort.enabledHint")}>
				<Switch id="auto-sort-enabled" checked={Boolean(enabled)} disabled={enabled === null || saving} onCheckedChange={(checked) => void toggle(checked)} />
			</SettingRow>
			<SettingRow label={t("autoSort.existing")} description={t("autoSort.existingHint")}>
				<Button type="button" variant="outline" disabled={running || enabled === null} onClick={() => void sortExisting()}>{running ? t("autoSort.running") : t("autoSort.run")}</Button>
			</SettingRow>
			{totals && <p role="status" className="text-sm text-fg-muted">{t(running ? "autoSort.progress" : "autoSort.done", { scanned: totals.scanned, spam: totals.spam, promotions: totals.promotions, social: totals.social, notifications: totals.notifications })}</p>}
			{error && <Alert tone="danger" role="alert">{error}</Alert>}
		</CardContent>
	</Card>;
}
