import type { SupabaseClient } from "npm:@supabase/supabase-js@2.100.0";
import {
  getRemoteIp,
  isEmail,
  isUuid,
  marketplaceCorsHeaders,
  marketplaceJsonResponse,
  nullableText,
  trimText,
  verifyMarketplaceCaptcha,
} from "../_shared/marketplace.ts";

const mechanicTypes = new Set([
  "mobile_mechanic",
  "garage_and_mobile",
  "garage_based",
]);
const referralSources = new Set([
  "google_search",
  "facebook",
  "instagram",
  "tiktok",
  "linkedin",
  "indeed_or_job_board",
  "friend_or_colleague",
  "existing_customer_or_partner",
  "leaflet_or_local_ad",
  "other",
]);
const applicationSelect =
  "id, first_name, last_name, email, postcode, mechanic_type";

function stringList(value: unknown, maxItems = 30) {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const items = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 100))
    .filter(Boolean);
  return items.length === value.length ? [...new Set(items)] : null;
}

function requiredInteger(value: unknown, min: number, max: number) {
  const text = typeof value === "string" ? value.trim() : "";
  const parsed = typeof value === "number"
    ? value
    : /^\d{1,10}$/.test(text)
    ? Number(text)
    : NaN;
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : null;
}

function safeWebsite(value: unknown) {
  const text = trimText(value, 300);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function createSubmissionHandler(
  db: SupabaseClient,
  verifyCaptcha = verifyMarketplaceCaptcha,
  captchaSecret = Deno.env.get("CONTACT_RECAPTCHA_SECRET")?.trim(),
) {
  return async (request: Request) => {
    if (request.method === "OPTIONS") {
      return new Response("ok", { headers: marketplaceCorsHeaders(request) });
    }
    if (request.method !== "POST") {
      return marketplaceJsonResponse(
        request,
        { error: "Method not allowed." },
        405,
      );
    }

    try {
      const rawBody: unknown = await request.json().catch(() => null);
      if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
        return marketplaceJsonResponse(request, {
          error: "The application is invalid.",
        }, 400);
      }
      const body = rawBody as Record<string, unknown>;
      const applicationId = trimText(body.applicationId, 50).toLowerCase();
      const firstName = trimText(body.firstName, 80);
      const lastName = trimText(body.lastName, 80);
      const email = trimText(body.email, 254).toLowerCase();
      const phone = trimText(body.phone, 40);
      const postcode = trimText(body.postcode, 12).toUpperCase();
      const mechanicType = trimText(body.mechanicType, 40);
      const yearsExperience = requiredInteger(body.yearsExperience, 0, 80);
      const serviceRadiusMiles = requiredInteger(
        body.serviceRadiusMiles,
        0,
        500,
      );
      const insuranceHeld = stringList(body.insuranceHeld);
      const servicesOffered = stringList(body.servicesOffered);
      const workTypes = stringList(body.workTypes);
      const websiteUrl = safeWebsite(body.websiteUrl);
      const referralSource = trimText(body.referralSource, 50);
      const referralDetails = nullableText(body.referralDetails, 200);

      if (!isUuid(applicationId)) {
        return marketplaceJsonResponse(request, {
          error: "The application reference is invalid. Refresh and try again.",
        }, 400);
      }
      if (
        !firstName || !lastName || !isEmail(email) || /[,;<>]/.test(email) ||
        phone.length < 7 || postcode.length < 2
      ) {
        return marketplaceJsonResponse(request, {
          error: "Enter valid contact details before applying.",
        }, 400);
      }
      if (
        !mechanicTypes.has(mechanicType) || yearsExperience === null ||
        serviceRadiusMiles === null
      ) {
        return marketplaceJsonResponse(request, {
          error: "Enter valid mechanic experience and coverage details.",
        }, 400);
      }
      if (
        !insuranceHeld?.length || !servicesOffered?.length || !workTypes?.length
      ) {
        return marketplaceJsonResponse(request, {
          error: "Complete the insurance, services and work-type selections.",
        }, 400);
      }
      if (
        typeof body.hasDiagnosticTools !== "boolean" ||
        typeof body.hasServiceVan !== "boolean"
      ) {
        return marketplaceJsonResponse(request, {
          error: "Complete the tools and service-van questions.",
        }, 400);
      }
      if (websiteUrl === undefined) {
        return marketplaceJsonResponse(request, {
          error: "Enter a valid business website URL or leave it blank.",
        }, 400);
      }
      if (!referralSources.has(referralSource)) {
        return marketplaceJsonResponse(request, {
          error: "Tell us how you heard about STM Motors.",
        }, 400);
      }

      const { data: existing, error: existingError } = await db
        .from("mechanic_applications")
        .select(applicationSelect)
        .eq("id", applicationId)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existing) {
        if (existing.email !== email) {
          return marketplaceJsonResponse(request, {
            error: "This application reference is already in use.",
          }, 409);
        }
        return marketplaceJsonResponse(request, { application: existing });
      }

      if (!captchaSecret) {
        throw new Error("Mechanic application CAPTCHA is not configured.");
      }
      await verifyCaptcha({
        token: trimText(body.captchaToken, 4000),
        secret: captchaSecret,
        remoteIp: getRemoteIp(request),
      });

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count, error: countError } = await db
        .from("mechanic_applications")
        .select("id", { count: "exact", head: true })
        .eq("email", email)
        .gte("submitted_at", since);
      if (countError) throw countError;
      if ((count ?? 0) >= 3) {
        return marketplaceJsonResponse(request, {
          error:
            "Too many recent applications. Please wait before trying again.",
        }, 429);
      }

      const now = new Date().toISOString();
      const { data: application, error: insertError } = await db
        .from("mechanic_applications")
        .insert({
          id: applicationId,
          created_at: now,
          updated_at: now,
          submitted_at: now,
          status: "submitted",
          first_name: firstName,
          last_name: lastName,
          email,
          phone,
          postcode,
          business_name: nullableText(body.businessName, 160),
          mechanic_type: mechanicType,
          years_experience: yearsExperience,
          service_radius_miles: serviceRadiusMiles,
          website_url: websiteUrl,
          qualifications_summary: nullableText(
            body.qualificationsSummary,
            2000,
          ),
          insurance_held: insuranceHeld,
          services_offered: servicesOffered,
          work_types: workTypes,
          has_diagnostic_tools: body.hasDiagnosticTools,
          has_service_van: body.hasServiceVan,
          additional_notes: nullableText(body.additionalNotes, 3000),
          referral_source: referralSource,
          referral_details: referralDetails,
        })
        .select(applicationSelect)
        .single();
      if (insertError?.code === "23505") {
        // A concurrent request may have committed this submission during validation.
        const { data: duplicate, error: lookupError } = await db
          .from("mechanic_applications")
          .select(applicationSelect)
          .eq("id", applicationId)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (duplicate) {
          return duplicate.email === email
            ? marketplaceJsonResponse(request, { application: duplicate })
            : marketplaceJsonResponse(request, {
              error: "This application reference is already in use.",
            }, 409);
        }
      }
      if (insertError || !application) {
        throw insertError ||
          new Error("Application was not returned after submission.");
      }

      return marketplaceJsonResponse(request, { application }, 201);
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "Unable to submit the application.";
      console.error("Mechanic application submission failed.");
      if (message.toLowerCase().includes("spam protection")) {
        return marketplaceJsonResponse(request, { error: message }, 400);
      }
      return marketplaceJsonResponse(
        request,
        {
          error:
            "The mechanic application service is temporarily unavailable. Please try again.",
        },
        500,
      );
    }
  };
}
