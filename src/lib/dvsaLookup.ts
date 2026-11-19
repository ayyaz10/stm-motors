import { supabase } from "./supabase";
import { isPlausibleEngineSizeCc, isValidUkRegistration, normalizeUkRegistration, type DvsaVehicle, type DvsaVehicleLookupResponse } from "./dvsaMot";

const temporaryLookupMessage = "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually.";
const notFoundMessage = "We couldn't find your vehicle. Check the registration or enter your vehicle details manually.";
const rateLimitedMessage = "Too many lookup attempts. Please wait a few minutes and try again.";

function publicErrorMessage(result: DvsaVehicleLookupResponse | null, error: unknown): string {
  const context = error && typeof error === "object" && "context" in error
    ? (error as { context?: Response }).context
    : undefined;
  if (context?.status === 404) return notFoundMessage;
  if (context?.status === 429) return rateLimitedMessage;
  if (context?.status === 400) return "Enter a valid UK registration number.";
  const safeMessages = [notFoundMessage, rateLimitedMessage, "Enter a valid UK registration number.", temporaryLookupMessage];
  return result?.error && safeMessages.includes(result.error) ? result.error : temporaryLookupMessage;
}

export async function lookupDvsaVehicle(registration: string): Promise<DvsaVehicle> {
  const normalized = normalizeUkRegistration(registration);
  if (!isValidUkRegistration(normalized)) throw new Error("Enter a valid UK registration number.");

  const { data, error } = await supabase.functions.invoke("hyper-processor", {
    body: { registration: normalized },
  });
  const result = data as DvsaVehicleLookupResponse | null;
  if (error || !result?.success || !result.vehicle) {
    throw new Error(publicErrorMessage(result, error));
  }

  const vehicle = result.vehicle;
  if (normalizeUkRegistration(vehicle.registration) !== normalized) {
    throw new Error(temporaryLookupMessage);
  }
  return {
    registration: normalized,
    make: typeof vehicle.make === "string" ? vehicle.make : null,
    model: typeof vehicle.model === "string" ? vehicle.model : null,
    fuelType: typeof vehicle.fuelType === "string" ? vehicle.fuelType : null,
    engineSizeCc: typeof vehicle.engineSizeCc === "number" && isPlausibleEngineSizeCc(vehicle.engineSizeCc) ? vehicle.engineSizeCc : null,
    primaryColour: typeof vehicle.primaryColour === "string" ? vehicle.primaryColour : null,
    registrationDate: typeof vehicle.registrationDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vehicle.registrationDate) ? vehicle.registrationDate : null,
    firstUsedDate: typeof vehicle.firstUsedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vehicle.firstUsedDate) ? vehicle.firstUsedDate : null,
    manufactureDate: typeof vehicle.manufactureDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vehicle.manufactureDate) ? vehicle.manufactureDate : null,
  };
}
