// Runs in the MailDesign window on every page load. Only on the app's own site:
// marks the page as the Windows app and checks for new mail, so the tray shows the
// unread count and each new message gets a Windows notification. While the page's
// live connection is up it says when something changed, and the timer is only a
// safety net; without it the timer asks once a minute.
(() => {
	if (window.top !== window || location.hostname !== "mail.adesign.do") return;
	document.documentElement.dataset.desktopApp = "windows";

	const SEEN_KEY = "maildesign:last-notified";
	const tauri = () => window.__TAURI__;

	async function json(url) {
		const response = await fetch(url, { credentials: "include", headers: { accept: "application/json" } });
		if (!response.ok) throw new Error(String(response.status));
		return response.json();
	}

	async function notify(rows) {
		const api = tauri()?.notification;
		if (!api) return;
		let allowed = await api.isPermissionGranted();
		if (!allowed) allowed = (await api.requestPermission()) === "granted";
		if (!allowed) return;
		if (rows.length > 3) {
			api.sendNotification({ title: "MailDesign", body: `${rows.length} correos nuevos` });
			return;
		}
		for (const row of rows) {
			const from = (row.fromContactName || row.fromAddr || "").replace(/<[^>]*>/g, "").trim() || "Correo nuevo";
			api.sendNotification({ title: from, body: (row.subject || "").trim() || "(sin asunto)" });
		}
	}

	let checkedAt = 0;
	async function check() {
		checkedAt = Date.now();
		try {
			const counts = await json("/api/messages/counts");
			const unread = counts?.counts?.folders?.inbox?.unread ?? 0;
			await tauri()?.core?.invoke("set_unread", { count: unread });

			const list = await json("/api/messages?status=received&read=false&limit=10");
			const rows = (list.messages ?? []).filter((row) => row.category !== "promotions");
			const newest = rows.reduce((latest, row) => (row.createdAt > latest ? row.createdAt : latest), "");
			const seen = localStorage.getItem(SEEN_KEY);
			if (newest && (!seen || newest > seen)) localStorage.setItem(SEEN_KEY, newest);
			// The first check only remembers where the mail is; what was already there is not news.
			if (!seen) return;
			const fresh = rows.filter((row) => row.createdAt > seen);
			if (fresh.length) await notify(fresh);
		} catch {
			// Signed out, offline or the server busy: try again on the next round.
		}
	}

	let pending = null;
	window.addEventListener("mailflare:messages-changed", (event) => {
		if (event.detail?.localOnly || pending) return;
		// One check for a burst of changes.
		pending = setTimeout(() => {
			pending = null;
			void check();
		}, 1_500);
	});

	setTimeout(check, 5_000);
	setInterval(() => {
		const live = document.documentElement.dataset.realtime === "connected";
		if (Date.now() - checkedAt >= (live ? 290_000 : 55_000)) void check();
	}, 60_000);
})();
