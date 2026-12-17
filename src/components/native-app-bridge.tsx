"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AUTH_SESSION_CHANGED_EVENT, authFetch } from "@/lib/auth/client";
import type { AuthSessionChangedDetail } from "@/lib/auth/client-types";
import { NATIVE_PUSH_TOKEN_KEY, nativeRuntime, notificationTarget } from "./native-app-bridge-utils";
import { prefersClassicView } from "./mobile/mobile-redirect";
import { mobilePathFor } from "./mobile/mobile-utils";
import { browserPathFor, installedPathFor } from "./desktop/desktop-utils";
import { isInstalledApp } from "./desktop/use-install-prompt";

/**
 * Runs only inside the ADesign Mail app (mobile/): asks for notification
 * permission, hands the phone's push token to the server for the signed-in
 * account, drops it on sign-out, and opens the message a notification names.
 * In the app the inbox and messages open in the phone view (/m) unless the
 * person chose the full web version for this session. The installed web app
 * (a PWA in its own window on a computer) opens the desktop view when the window
 * is wide and the phone view when it is narrow. A wide browser tab on a
 * computer opens the desktop view too; a narrow one stays as it is.
 */
export function NativeAppBridge() {
	const router = useRouter();
	const pathname = usePathname();

	useEffect(() => {
		if (prefersClassicView()) return;
		const target = nativeRuntime()
			? mobilePathFor(pathname, window.location.search)
			: isInstalledApp()
				? installedPathFor(pathname, window.location.search, window.innerWidth)
				: browserPathFor(pathname, window.location.search, window.innerWidth);
		if (target) router.replace(target);
	}, [pathname, router]);

	// The page is painted by now (the server HTML already shows the opening), so the phone's launch screen goes at
	// once instead of covering the opening for a fixed time and making the start look like two loads.
	useEffect(() => {
		nativeRuntime()?.hideLaunchScreen();
	}, []);

	useEffect(() => {
		const runtime = nativeRuntime();
		const push = runtime?.push;
		if (!runtime || !push) return;
		let cancelled = false;
		const listeners: Array<{ remove: () => Promise<void> | void }> = [];

		const storedToken = () => {
			try {
				return localStorage.getItem(NATIVE_PUSH_TOKEN_KEY);
			} catch {
				return null;
			}
		};

		const forget = async () => {
			const token = storedToken();
			if (!token) return;
			await fetch("/api/mobile/app-push", {
				method: "DELETE",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token }),
			}).catch(() => undefined);
		};

		const sync = async () => {
			const token = storedToken();
			if (!token) return;
			const response = await authFetch("/api/mobile/app-push", {
				method: "PUT",
				redirectOnUnauthorized: false,
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ platform: runtime.platform, token, deviceName: await runtime.deviceModel() }),
			}).catch(() => null);
			// Signed out: this phone must not keep getting the last account's mail.
			if (response?.status === 401) await forget();
		};

		const onSessionChanged = (event: Event) => {
			const { authenticated } = (event as CustomEvent<AuthSessionChangedDetail>).detail ?? { authenticated: false };
			void (authenticated ? sync() : forget());
		};
		window.addEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChanged);

		(async () => {
			listeners.push(await push.addListener("registration", ({ value }) => {
				try {
					localStorage.setItem(NATIVE_PUSH_TOKEN_KEY, value);
				} catch {
					// Private storage off: the token still goes to the server this once.
				}
				void sync();
			}));
			listeners.push(await push.addListener("pushNotificationActionPerformed", ({ notification }) => {
				const target = notificationTarget(notification.data);
				if (target) router.push(prefersClassicView() ? target : mobilePathFor(target) ?? target);
			}));
			if (runtime.platform === "android") {
				await push.createChannel?.({ id: "mail", name: "Correo nuevo", importance: 4, visibility: 0, vibration: true }).catch(() => undefined);
			}
			let permission = await push.checkPermissions();
			if (permission.receive === "prompt" || permission.receive === "prompt-with-rationale") permission = await push.requestPermissions();
			if (!cancelled && permission.receive === "granted") await push.register();
		})().catch((error) => console.warn("[app] push setup failed", error));

		return () => {
			cancelled = true;
			window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChanged);
			for (const listener of listeners) void listener.remove();
		};
	}, [router]);

	return null;
}
