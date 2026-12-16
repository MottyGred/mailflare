/**
 * The From choices for the open mailbox: only addresses on its domain, so
 * writing from anthonyad.com never offers adesign.do. Falls back to every
 * choice when none is on that domain.
 */
export function senderOptionsForDomain<T extends { address: string }>(options: T[], hostname: string | null | undefined): T[] {
	const domain = hostname?.trim().toLowerCase();
	if (!domain) return options;
	const matching = options.filter((option) => option.address.trim().toLowerCase().endsWith(`@${domain}`));
	return matching.length ? matching : options;
}
