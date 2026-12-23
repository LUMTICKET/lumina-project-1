import { listEvents } from "../lib/api";
import { getToken } from "./auth";

export interface CreatedEvent {
  id: string | number;
  title: string;
  category?: string;
  startsAt?: string;
  date?: string;
  status?: string;
}

export async function getCreatedEvents(businessProfileId: string | number): Promise<CreatedEvent[]> {
  const token = await getToken();
  if (!token) throw new Error("Please log in again before loading ticket history.");

  const events = await listEvents(token, businessProfileId);
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    category: event.category,
    startsAt: event.startsAt,
    status: (event.status as string | undefined) ?? undefined,
  }));
}
