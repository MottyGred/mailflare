"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Button, confirmDestructive, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Field, Input } from "@/design-system";
import { Cloud } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { EXTERNAL_TOKEN_PERMISSIONS } from "@/lib/domains/external-cloudflare-utils";
import { ApiError, isMxConflictError, requestJson } from "./api";

/**
 * Adds a domain whose zone lives in another Cloudflare account (a client's own), with that account's id and a token
 * made there. The server uploads the relay, turns on Email Routing and Email Sending there, and keeps the token
 * encrypted (`src/lib/domains/external-cloudflare.ts`).
 */
export default function ExternalCloudflareDialog() {
	const { t } = useLanguage();
	const qc = useQueryClient();
	const [open, setOpen] = useState(false);
	const [hostname, setHostname] = useState("");
	const [accountId, setAccountId] = useState("");
	const [token, setToken] = useState("");

	const connect = useMutation({
		mutationFn: async () => {
			const body = { hostname: hostname.trim().toLowerCase(), accountId: accountId.trim(), token: token.trim() };
			try {
				return await requestJson("/api/domains/external", "POST", { ...body, replaceMx: false });
			} catch (error) {
				// The zone still has another service's MX records: replacing them is the admin's call.
				if (!isMxConflictError(error)) throw error;
				const confirmed = await confirmDestructive({ message: `${(error as ApiError).message}\n\n${t("domains.external.replaceMx")}`, confirmLabel: t("domains.external.replaceMxConfirm") });
				if (!confirmed) throw new Error(t("domains.external.mxKept"));
				return requestJson("/api/domains/external", "POST", { ...body, replaceMx: true });
			}
		},
		onSuccess: () => {
			setHostname("");
			setAccountId("");
			setToken("");
			setOpen(false);
			qc.invalidateQueries({ queryKey: ["domains"] });
		},
	});

	return (
		<Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) connect.reset(); }}>
			<DialogTrigger asChild>
				<Button variant="outline">
					<Cloud className="h-4 w-4" />
					{t("domains.external.open")}
				</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("domains.external.title")}</DialogTitle>
					<DialogDescription>{t("domains.external.description")}</DialogDescription>
				</DialogHeader>
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						connect.mutate();
					}}
				>
					<Field label={t("domains.hostname")} htmlFor="external-hostname">
						<Input id="external-hostname" value={hostname} onChange={(event) => setHostname(event.target.value)} placeholder="example.com" autoComplete="off" />
					</Field>
					<Field label={t("domains.external.accountId")} htmlFor="external-account" hint={t("domains.external.accountIdHint")}>
						<Input id="external-account" value={accountId} onChange={(event) => setAccountId(event.target.value)} autoComplete="off" spellCheck={false} />
					</Field>
					<Field label={t("domains.external.token")} htmlFor="external-token" hint={t("domains.external.tokenHint")}>
						<Input id="external-token" type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" spellCheck={false} />
					</Field>
					<div className="space-y-1 text-xs text-fg-muted">
						<p>{t("domains.external.permissions")}</p>
						<ul className="list-disc space-y-0.5 pl-5">
							{EXTERNAL_TOKEN_PERMISSIONS.map((permission) => <li key={permission}>{permission}</li>)}
						</ul>
					</div>
					{connect.isError && <Alert tone="danger" role="alert">{(connect.error as Error).message}</Alert>}
					<Button type="submit" disabled={!hostname.trim() || !accountId.trim() || !token.trim() || connect.isPending}>
						{connect.isPending ? t("domains.external.connecting") : t("domains.external.connect")}
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
}
