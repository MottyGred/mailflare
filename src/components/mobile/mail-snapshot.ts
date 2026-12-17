/**
 * The first page of a mailbox's inbox, kept on the device so the phone and
 * desktop views open on the mail the person saw last while the fresh list
 * loads. One entry per mailbox, dropped on every sign-in, sign-out or account
 * switch (Providers), so an account never sees another's list.
 */
const PREFIX = "adesign-mail:inbox:";
// Older than this, the list is more misleading than useful: wait for the real one.
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// A page the server sent is small (30 rows of headers and snippets); anything bigger is not worth the storage.
const MAX_BYTES = 400_000;

export type MailSnapshot<T> = { at: number; page: T };

export function readMailSnapshot<T>(mailboxId: string): MailSnapshot<T> | null {
	try {
		const raw = localStorage.getItem(PREFIX + mailboxId);
		if (!raw) return null;
		const snapshot = JSON.parse(raw) as MailSnapshot<T>;
		if (typeof snapshot?.at !== "number" || !snapshot.page || Date.now() - snapshot.at > MAX_AGE_MS) return null;
		return snapshot;
	} catch {
		return null;
	}
}

export function writeMailSnapshot<T>(mailboxId: string, page: T, at = Date.now()): void {
	try {
		const raw = JSON.stringify({ at, page } satisfies MailSnapshot<T>);
		if (raw.length > MAX_BYTES) return;
		localStorage.setItem(PREFIX + mailboxId, raw);
	} catch {
		// Storage full or off: the view simply loads from the network next time.
	}
}

export function clearMailSnapshots(): void {
	try {
		for (let index = localStorage.length - 1; index >= 0; index -= 1) {
			const key = localStorage.key(index);
			if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
		}
	} catch {
		// Nothing stored.
	}
}
