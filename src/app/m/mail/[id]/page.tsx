import { MobileThread } from "@/components/mobile/mobile-thread";

export default async function MobileThreadPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <MobileThread key={id} messageId={id} />;
}
