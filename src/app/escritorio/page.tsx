import { Suspense } from "react";
import { DesktopMail } from "@/components/desktop/desktop-mail";

export default function DesktopPage() {
	return (
		<Suspense fallback={null}>
			<DesktopMail />
		</Suspense>
	);
}
