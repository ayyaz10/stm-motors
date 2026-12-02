import { createClient } from "npm:@supabase/supabase-js@2.100.0";
import { createSubmissionHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL")?.trim();
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
if (!url || !key) {
  throw new Error("Mechanic application function configuration is incomplete.");
}

const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});
Deno.serve(createSubmissionHandler(admin));
