import { createClient } from "npm:@supabase/supabase-js@2.100.0";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2.100.0/cors";
import { createSupabaseContext } from "npm:@supabase/server@1";
const allowedOrigins = new Set(["https://stmmotors.com", "https://www.stmmotors.com"]);
function corsFor(origin: string | null): Headers {
  const headers = new Headers(supabaseCorsHeaders);
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Vary", "Origin");
  headers.delete("Access-Control-Allow-Origin");
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
const url = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
const db = url && serviceKey ? createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } }) : null;
const origin = "https://history.mot.api.gov.uk";
const registrationPattern = /^(?:[A-HJ-PR-Y]{2}(?:0[1-9]|[1-9]\d)[A-HJ-PR-Z]{3}|[A-HJ-PR-Y]\d{1,3}[A-HJ-PR-Z]{3}|[A-HJ-PR-Z]{3}\d{1,3}[A-HJ-PR-Y]|[A-Z]{1,3}\d{1,4}[A-Z]?)$/;
type Token = { value: string; expiresAt: number };
let token: Token | null = null;
let pendingToken: Promise<string> | null = null;
const json = (req: Request, status: number, body: unknown, extraHeaders: HeadersInit = {}) => {
  const headers = corsFor(req.headers.get("origin"));
  headers.set("Content-Type", "application/json");
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(body), { status, headers });
};
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const normalize = (value: string) => value.replace(/\s+/g, "").toUpperCase();
const text = (value: unknown) => typeof value === "string" ? value.trim() || null : null;
const date = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
};
const engineSizeCc = (value: unknown) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) return null;
  const cc = Number(value);
  return Number.isSafeInteger(cc) && cc >= 50 && cc <= 30_000 ? cc : null;
};
const dvsaSecretNames = ["DVSA_MOT_API_KEY", "DVSA_MOT_CLIENT_ID", "DVSA_MOT_CLIENT_SECRET", "DVSA_MOT_TOKEN_URL", "DVSA_MOT_SCOPE"];
const missingDvsaSecrets = () => dvsaSecretNames.filter((name) => !Deno.env.get(name)?.trim());
async function request(url: string, init: RequestInit) { const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 8000); try { return await fetch(url, { ...init, signal: abort.signal }); } finally { clearTimeout(timer); } }
async function getToken(refresh = false): Promise<string> {
  if (!refresh && token && token.expiresAt - Date.now() > 60_000) return token.value;
  if (pendingToken) return await pendingToken;
  pendingToken = (async () => {
    const response = await request(Deno.env.get("DVSA_MOT_TOKEN_URL")!.trim(), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: Deno.env.get("DVSA_MOT_CLIENT_ID")!.trim(), client_secret: Deno.env.get("DVSA_MOT_CLIENT_SECRET")!.trim(), scope: Deno.env.get("DVSA_MOT_SCOPE")!.trim() }) });
    if (!response.ok) {
      console.error("DVSA OAuth token request rejected.", { status: response.status });
      throw new Error("DVSA OAuth token request failed");
    }
    let body: unknown;
    try { body = await response.json(); } catch {
      console.error("DVSA OAuth token response was malformed.");
      throw new Error("Invalid DVSA token response");
    }
    if (!record(body) || typeof body.access_token !== "string" || !body.access_token || typeof body.expires_in !== "number" || !Number.isFinite(body.expires_in) || body.expires_in <= 0) {
      console.error("DVSA OAuth token response was malformed.");
      throw new Error("Invalid token response");
    }
    token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return token.value;
  })();
  try { return await pendingToken; } finally { pendingToken = null; }
}
async function isLimited(req: Request) {
  if (!db) return true;
  const address = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${serviceKey}:${address}`));
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const { data, error } = await db.rpc("consume_dvsa_lookup_rate_limit", { p_ip_hash: hash, p_limit: 10, p_window_seconds: 900 });
  if (error) {
    console.error("DVSA rate-limit RPC failed.", { code: error.code ?? "unknown" });
    throw new Error("Rate limiter unavailable");
  }
  return data !== true;
}
Deno.serve(async (req) => {
  const requestOrigin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) return new Response(null, { status: 403, headers: corsFor(null) });
    return new Response(null, { status: 204, headers: corsFor(requestOrigin) });
  }
  if (req.method !== "POST") return json(req, 405, { success: false, error: "Method not allowed." });
  // Publishable keys are not JWTs. Verify the incoming project key in the
  // function instead of relying on the platform legacy JWT verification.
  try {
    const { error } = await createSupabaseContext(req, { auth: "publishable:second_api" });
    if (error) {
      console.error("DVSA lookup Supabase authentication rejected.", { status: error.status, code: error.code, hint: error.hint, details: error.details });
      return json(req, error.status, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." });
    }
  } catch {
    console.error("DVSA lookup Supabase authentication check failed.");
    return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." });
  }
  if (!db) {
    console.error("DVSA lookup database configuration is incomplete.", {
      missing: [...(!url ? ["SUPABASE_URL"] : []), ...(!serviceKey ? ["SUPABASE_SERVICE_ROLE_KEY"] : [])],
    });
    return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." });
  }
  let body: unknown; try { body = await req.json(); } catch { return json(req, 400, { success: false, error: "Enter a valid UK registration number." }); }
  const vrm = record(body) && typeof body.registration === "string" ? normalize(body.registration) : "";
  if (!registrationPattern.test(vrm)) return json(req, 400, { success: false, error: "Enter a valid UK registration number." });
  try {
    if (await isLimited(req)) return json(req, 429, { success: false, error: "Too many lookup attempts. Please wait a few minutes and try again." }, { "Retry-After": "900" });
    try {
      const { data: cachedRows, error: cacheReadError } = await db.rpc("get_fresh_dvsa_vehicle_lookup", { p_registration: vrm });
      if (cacheReadError) {
        console.error("DVSA lookup cache read failed; requesting fresh data.", { code: cacheReadError.code ?? "unknown" });
      } else if (Array.isArray(cachedRows) && record(cachedRows[0])) {
        const cached = cachedRows[0];
        const cachedEngine = typeof cached.engine_size_cc === "number" ? cached.engine_size_cc : Number(cached.engine_size_cc);
        return json(req, 200, { success: true, vehicle: {
          registration: vrm,
          make: text(cached.make), model: text(cached.model), fuelType: text(cached.fuel_type),
          engineSizeCc: Number.isSafeInteger(cachedEngine) && cachedEngine >= 50 && cachedEngine <= 30_000 ? cachedEngine : null,
          primaryColour: text(cached.primary_colour), registrationDate: date(cached.registration_date),
          firstUsedDate: date(cached.first_used_date), manufactureDate: date(cached.manufacture_date),
        } });
      }
    } catch {
      console.error("DVSA lookup cache read failed; requesting fresh data.");
    }
    const missingSecrets = missingDvsaSecrets();
    if (missingSecrets.length > 0) {
      console.error("DVSA lookup configuration is incomplete.", { missing: missingSecrets });
      return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." });
    }
    const lookup = async (bearer: string) => await request(`${origin}/v1/trade/vehicles/registration/${encodeURIComponent(vrm)}`, { method: "GET", headers: { Authorization: `Bearer ${bearer}`, "X-API-Key": Deno.env.get("DVSA_MOT_API_KEY")!.trim(), Accept: "application/json" } });
    const lookupWithRetry = async (bearer: string) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await lookup(bearer);
          if (attempt === 0 && [500, 502, 503, 504].includes(response.status)) {
            const jitter = Math.floor(Math.random() * 250);
            await new Promise((resolve) => setTimeout(resolve, 250 + jitter));
            continue;
          }
          return response;
        } catch (error) {
          if (attempt === 1) throw error;
          const jitter = Math.floor(Math.random() * 250);
          await new Promise((resolve) => setTimeout(resolve, 250 + jitter));
        }
      }
      throw new Error("DVSA lookup retry was exhausted");
    };
    let response = await lookupWithRetry(await getToken());
    if (response.status === 401) { token = null; response = await lookupWithRetry(await getToken(true)); }
    if (response.status === 404) return json(req, 404, { success: false, error: "We couldn't find your vehicle. Check the registration or enter your vehicle details manually." });
    if (response.status === 429) { const hint = response.headers.get("Retry-After"); return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." }, { "Retry-After": hint && /^\d{1,5}$/.test(hint) ? hint : "300" }); }
    if (response.status === 401 || response.status === 403) { console.error("DVSA lookup authorization failed.", { status: response.status }); return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." }); }
    if (!response.ok) { console.error("DVSA lookup provider error.", { status: response.status }); return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." }); }
    const payload: unknown = await response.json();
    const vehicles = Array.isArray(payload) ? payload : record(payload) ? [payload] : null;
    if (!vehicles) { console.error("DVSA lookup returned an unexpected response."); return json(req, 502, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." }); }
    const vehicle = vehicles.find((item) => record(item) && typeof item.registration === "string" && normalize(item.registration) === vrm);
    if (!record(vehicle)) return json(req, 404, { success: false, error: "We couldn't find your vehicle. Check the registration or enter your vehicle details manually." });
    const mappedVehicle = { registration: vrm, make: text(vehicle.make), model: text(vehicle.model), fuelType: text(vehicle.fuelType), engineSizeCc: engineSizeCc(vehicle.engineSize), primaryColour: text(vehicle.primaryColour), registrationDate: date(vehicle.registrationDate), firstUsedDate: date(vehicle.firstUsedDate), manufactureDate: date(vehicle.manufactureDate) };
    try {
      const { error: cacheWriteError } = await db.rpc("cache_dvsa_vehicle_lookup", {
        p_registration: mappedVehicle.registration, p_make: mappedVehicle.make,
        p_model: mappedVehicle.model, p_fuel_type: mappedVehicle.fuelType,
        p_engine_size_cc: mappedVehicle.engineSizeCc, p_primary_colour: mappedVehicle.primaryColour,
        p_registration_date: mappedVehicle.registrationDate, p_first_used_date: mappedVehicle.firstUsedDate,
        p_manufacture_date: mappedVehicle.manufactureDate,
      });
      if (cacheWriteError) console.error("DVSA lookup cache write failed; returning live result.", { code: cacheWriteError.code ?? "unknown" });
    } catch {
      console.error("DVSA lookup cache write failed; returning live result.");
    }
    return json(req, 200, { success: true, vehicle: mappedVehicle });
  } catch (error) {
    const timeout = error instanceof DOMException && error.name === "AbortError";
    console.error("DVSA lookup request failed.", { reason: error instanceof Error && error.message === "Rate limiter unavailable" ? "rate_limit_database" : timeout ? "network_timeout" : "provider_request" });
    return json(req, 503, { success: false, error: "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually." });
  }
});
