import type { SupabaseClient } from "npm:@supabase/supabase-js@2.100.0";
import { notificationApplicationFields } from "../_shared/mechanic-application-emails.ts";
import {
  attemptMechanicNotification,
  type ClaimedNotification,
  type NotificationResult,
  retryResult,
} from "../_shared/mechanic-application-notifications.ts";

export function createNotificationHandler(
  db: SupabaseClient,
  config: { workerSecret: string; apiKey: string; from: string },
  send = attemptMechanicNotification,
) {
  return async (request: Request) => {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (
      !config.workerSecret ||
      request.headers.get("x-notification-worker-secret") !==
        config.workerSecret
    ) {
      return new Response(null, { status: 401 });
    }
    if (!config.apiKey || !config.from) {
      console.error("Mechanic application email sender is not configured.");
      return new Response(null, { status: 503 });
    }

    const { data, error } = await db.rpc(
      "claim_mechanic_application_notifications",
    );
    if (error) {
      console.error("Could not claim mechanic application notifications.");
      return new Response(null, { status: 503 });
    }

    let writesFailed = false;
    for (const notification of data as ClaimedNotification[]) {
      try {
        const { data: application, error: readError } = await db
          .from("mechanic_applications")
          .select(notificationApplicationFields)
          .eq("id", notification.application_id)
          .maybeSingle();

        // A staff deletion cascades to its queue rows.
        if (!readError && !application) continue;
        const result: NotificationResult = readError || !application
          ? retryResult(notification, "application_read_error")
          : await send(notification, application, config);

        // A worker whose lease expired must not overwrite a newer attempt.
        const { error: writeError } = await db.from(
          "mechanic_application_notifications",
        )
          .update(result)
          .eq("application_id", notification.application_id)
          .eq("kind", notification.kind)
          .eq("status", "pending")
          .eq("attempts", notification.attempts);
        if (writeError) throw writeError;
        if (result.status === "failed") {
          console.warn("Mechanic application notification failed.", {
            kind: notification.kind,
            reason: result.last_error,
          });
        }
      } catch {
        writesFailed = true;
        console.error("Could not process a mechanic application notification.");
      }
    }
    return new Response(null, { status: writesFailed ? 503 : 204 });
  };
}
