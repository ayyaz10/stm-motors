import { createClient } from "npm:@supabase/supabase-js@2.100.0";
import { createNotificationHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL")?.trim();
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
if (!url || !key) {
  throw new Error(
    "Mechanic notification database configuration is incomplete.",
  );
}

const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: {
    fetch: (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(8_000) }),
  },
});
Deno.serve(createNotificationHandler(admin, {
  workerSecret: Deno.env.get("MECHANIC_NOTIFICATION_WORKER_SECRET")?.trim() ??
    "",
  apiKey: Deno.env.get("RESEND_API_KEY")?.trim() ?? "",
  from: Deno.env.get("MECHANIC_APPLICATION_FROM_EMAIL")?.trim() ||
    Deno.env.get("MARKETPLACE_FROM_EMAIL")?.trim() ||
    Deno.env.get("CONTACT_FORM_FROM_EMAIL")?.trim() || "",
}));
