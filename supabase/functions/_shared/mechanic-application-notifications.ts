import {
  buildMechanicApplicationEmail,
  type NotificationApplication,
  type NotificationKind,
} from "./mechanic-application-emails.ts";
import { requestResendEmail } from "./marketplace.ts";

export type ClaimedNotification = {
  application_id: string;
  kind: NotificationKind;
  attempts: number;
};

export type NotificationResult =
  | {
    status: "accepted";
    provider_id: string;
    accepted_at: string;
    last_error: null;
  }
  | { status: "failed"; last_error: string }
  | { status: "pending"; last_error: string; next_attempt_at: string };

export async function attemptMechanicNotification(
  notification: ClaimedNotification,
  application: NotificationApplication,
  config: { apiKey: string; from: string },
  send = requestResendEmail,
): Promise<NotificationResult> {
  let failure = "resend_transport_error";
  let retryable = true;
  try {
    const response = await send(
      config.apiKey,
      buildMechanicApplicationEmail(
        notification.kind,
        application,
        config.from,
      ),
      {
        idempotencyKey:
          `mechanic-application/${notification.application_id}/${notification.kind}`,
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (response.ok) {
      const result = await response.json() as { id?: unknown };
      if (typeof result.id === "string" && result.id.trim()) {
        return {
          status: "accepted",
          provider_id: result.id,
          accepted_at: new Date().toISOString(),
          last_error: null,
        };
      }
      failure = "resend_missing_message_id";
    } else {
      failure = `resend_http_${response.status}`;
      retryable = response.status >= 500 ||
        [408, 409, 429].includes(response.status);
      await response.body?.cancel();
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      failure = "resend_timeout";
    }
  }

  return retryResult(notification, failure, retryable);
}

export function retryResult(
  notification: ClaimedNotification,
  failure: string,
  retryable = true,
): NotificationResult {
  if (!retryable || notification.attempts >= 8) {
    return { status: "failed", last_error: failure };
  }
  const delayMinutes = 2 ** (notification.attempts - 1);
  return {
    status: "pending",
    last_error: failure,
    next_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
  };
}
