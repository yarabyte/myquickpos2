import { posEvents, type PosEvent } from "@/server/services/pos-events";
import { getSessionUser } from "@/lib/session";
import { Permission, can } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.PAYMENT_COLLECT)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      function send(data: string) {
        controller.enqueue(encoder.encode(data));
      }

      function pushEvent(event: PosEvent) {
        send(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }

      send(": connected\n\n");
      unsubscribe = posEvents.subscribe(pushEvent);

      heartbeat = setInterval(() => {
        send(": ping\n\n");
      }, 25_000);

      request.signal.addEventListener("abort", () => {
        if (unsubscribe) unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        controller.close();
      });
    },
    cancel() {
      if (unsubscribe) unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
