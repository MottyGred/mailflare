/**
 * The slice of Capacitor's runtime the ADesign Mail app (mobile/) injects into
 * the page. Read from `window` so the web build needs no Capacitor package.
 */
type Listener = { remove: () => Promise<void> | void };

export type NativePushPlugin = {
	checkPermissions(): Promise<{ receive: string }>;
	requestPermissions(): Promise<{ receive: string }>;
	register(): Promise<void>;
	createChannel?(channel: { id: string; name: string; importance: number; visibility?: number; lights?: boolean; vibration?: boolean }): Promise<void>;
	addListener(event: "registration", handler: (token: { value: string }) => void): Promise<Listener>;
	addListener(event: "pushNotificationActionPerformed", handler: (action: { notification: { data?: Record<string, unknown> } }) => void): Promise<Listener>;
};

export type NativeRuntime = {
	platform: "android" | "ios";
	push: NativePushPlugin | null;
	deviceModel: () => Promise<string>;
	/** Takes down the phone's own launch screen (icon on white). */
	hideLaunchScreen: () => void;
};

type CapacitorGlobal = {
	isNativePlatform?: () => boolean;
	getPlatform?: () => string;
	Plugins?: Record<string, unknown>;
};

export function nativeRuntime(): NativeRuntime | null {
	if (typeof window === "undefined") return null;
	const capacitor = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
	if (!capacitor?.isNativePlatform?.()) return null;
	const platform = capacitor.getPlatform?.();
	if (platform !== "android" && platform !== "ios") return null;
	const plugins = capacitor.Plugins ?? {};
	const device = plugins.Device as { getInfo?: () => Promise<{ model?: string; name?: string }> } | undefined;
	const splash = plugins.SplashScreen as { hide?: (options?: { fadeOutDuration?: number }) => Promise<void> } | undefined;
	return {
		platform,
		push: (plugins.PushNotifications as NativePushPlugin | undefined) ?? null,
		deviceModel: async () => {
			const info = await device?.getInfo?.().catch(() => null);
			return (info?.name || info?.model || (platform === "ios" ? "iPhone" : "Android")).slice(0, 60);
		},
		hideLaunchScreen: () => {
			void splash?.hide?.({ fadeOutDuration: 150 })?.catch(() => undefined);
		},
	};
}

/** Where the last push token is kept, so the app can drop it when it lands signed out. */
export const NATIVE_PUSH_TOKEN_KEY = "adesign-mail:push-token";

/** Only in-app addresses from a notification are followed. */
export function notificationTarget(data: Record<string, unknown> | undefined): string | null {
	const url = typeof data?.url === "string" ? data.url : null;
	return url && url.startsWith("/") && !url.startsWith("//") ? url : null;
}
