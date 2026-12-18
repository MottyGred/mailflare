#!/usr/bin/env node
// Compiles deploy/cloudflare-email-relay/src/index.ts into src/lib/domains/external-cloudflare-relay.ts, the copy the
// app uploads to a domain's own Cloudflare account. `--check` exits 1 when the committed copy is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "deploy/cloudflare-email-relay/src/index.ts");
const target = join(root, "src/lib/domains/external-cloudflare-relay.ts");

export function buildRelayModule() {
	const { code } = transformSync(readFileSync(source, "utf8"), { loader: "ts", format: "esm", target: "es2022" });
	return `/**
 * The email relay Worker that a domain on another Cloudflare account runs, compiled from
 * \`deploy/cloudflare-email-relay/src/index.ts\` (esbuild, ESM, es2022). Regenerate it with
 * \`node scripts/generate-relay-script.mjs\` after changing that file; a test checks they agree.
 */
export const RELAY_SCRIPT = ${JSON.stringify(code)};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const next = buildRelayModule();
	if (process.argv.includes("--check")) {
		if (readFileSync(target, "utf8") !== next) {
			console.error("src/lib/domains/external-cloudflare-relay.ts is stale. Run node scripts/generate-relay-script.mjs");
			process.exit(1);
		}
	} else {
		writeFileSync(target, next);
	}
}
