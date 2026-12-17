import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "MailDesign",
		short_name: "MailDesign",
		description: "Correo de ADesign: tus buzones, carpetas y calendario en una sola app.",
		lang: "es",
		id: "/",
		scope: "/",
		start_url: "/",
		display: "standalone",
		categories: ["productivity", "business"],
		background_color: "#ffffff",
		theme_color: "#f6f5f7",
		shortcuts: [
			{ name: "Redactar", short_name: "Redactar", url: "/escritorio?compose=1", icons: [{ src: "/icon-96.png", sizes: "96x96", type: "image/png" }] },
			{ name: "Bandeja de entrada", short_name: "Bandeja", url: "/escritorio", icons: [{ src: "/icon-96.png", sizes: "96x96", type: "image/png" }] },
		],
		icons: [
			{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
			{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
			{ src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
		],
	};
}
