/** The Android package of the ADesign Mail app (mobile/capacitor.config.json `appId`). */
export const DEFAULT_ANDROID_PACKAGE = "com.adesign.mail";

/**
 * Digital Asset Links statement for `/.well-known/assetlinks.json`.
 * `fingerprints` is one or more SHA-256 signing certificate fingerprints
 * (`AA:BB:...`, as Play Console and keytool print them), comma separated.
 */
export function androidAssetLinks(packageName: string | undefined, fingerprints: string | undefined) {
	const certs = (fingerprints ?? "")
		.split(/[,\s]+/)
		.map((value) => value.trim().toUpperCase())
		.filter((value) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value));
	if (certs.length === 0) return [];
	return [{
		relation: ["delegate_permission/common.handle_all_urls"],
		target: { namespace: "android_app", package_name: packageName?.trim() || DEFAULT_ANDROID_PACKAGE, sha256_cert_fingerprints: certs },
	}];
}
