"use client";

import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => { listeners.delete(listener); };
}

// Chrome and Edge fire this once per page when the app can be installed; kept so a button can use it later.
if (typeof window !== "undefined") {
	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		deferred = event as InstallPromptEvent;
		notify();
	});
	window.addEventListener("appinstalled", () => {
		deferred = null;
		notify();
	});
}

/** True when the page runs as the installed app, in its own window. */
export function isInstalledApp(): boolean {
	if (typeof window === "undefined") return false;
	return ["standalone", "window-controls-overlay", "minimal-ui"].some((mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches);
}

/**
 * Whether this browser offers to install MailDesign as an app, and the call
 * that shows its install window. `available` is false in browsers that never
 * offer it (Firefox, Safari) and once the app is installed.
 */
export function useInstallPrompt(): { available: boolean; installed: boolean; install: () => Promise<boolean> } {
	const available = useSyncExternalStore(subscribe, () => !!deferred, () => false);
	const installed = useSyncExternalStore(subscribe, isInstalledApp, () => false);
	async function install(): Promise<boolean> {
		const event = deferred;
		if (!event) return false;
		await event.prompt();
		const { outcome } = await event.userChoice;
		if (outcome === "accepted") {
			deferred = null;
			notify();
		}
		return outcome === "accepted";
	}
	return { available, installed, install };
}
