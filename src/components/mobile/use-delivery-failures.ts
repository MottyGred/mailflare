"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Message } from "@/hooks/types";
import { authFetch } from "@/lib/auth/client";
import type { DeliveryFailure } from "@/lib/delivery/delivery-event-utils";
import { chunkIds, sentMessageIds } from "./mobile-utils";

export type DeliveryFailures = Record<string, DeliveryFailure[]>;
const NONE: DeliveryFailures = {};

/** The refused recipients of the sent messages in a list or conversation, by message id. Refreshed with the mail lists. */
export function useDeliveryFailures(messages: Pick<Message, "id" | "direction" | "threadMessageIds">[]): DeliveryFailures {
	const ids = useMemo(() => sentMessageIds(messages), [messages]);
	const { data } = useQuery({
		queryKey: ["mobile-delivery", ids.join(",")],
		queryFn: async () => {
			const pages = await Promise.all(chunkIds(ids).map(async (chunk) => {
				const response = await authFetch(`/api/delivery-failures?ids=${chunk.map(encodeURIComponent).join(",")}`);
				if (!response.ok) throw new Error(`${response.status}`);
				return ((await response.json()) as { failures: DeliveryFailures }).failures;
			}));
			return Object.assign({}, ...pages) as DeliveryFailures;
		},
		enabled: ids.length > 0,
		staleTime: 30_000,
		// A mark on some rows: the opening does not wait for it.
		meta: { background: true },
		placeholderData: (previous) => previous,
	});
	return data ?? NONE;
}
