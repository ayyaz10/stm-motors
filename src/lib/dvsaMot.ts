export interface DvsaVehicle {
  registration: string;
  make: string | null;
  model: string | null;
  fuelType: string | null;
  engineSizeCc: number | null;
  primaryColour: string | null;
  registrationDate: string | null;
  firstUsedDate: string | null;
  manufactureDate: string | null;
}

export interface DvsaVehicleLookupResponse {
  success: boolean;
  vehicle?: DvsaVehicle;
  error?: string;
}

export interface DvsaYearSuggestion {
  year: string;
  basis: "manufacture" | "first-used" | "registration";
}

export function normalizeUkRegistration(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export function isValidUkRegistration(value: string): boolean {
  const registration = normalizeUkRegistration(value);
  return /^(?:[A-HJ-PR-Y]{2}(?:0[1-9]|[1-9]\d)[A-HJ-PR-Z]{3}|[A-HJ-PR-Y]\d{1,3}[A-HJ-PR-Z]{3}|[A-HJ-PR-Z]{3}\d{1,3}[A-HJ-PR-Y]|[A-Z]{1,3}\d{1,4}[A-Z]?)$/.test(
    registration,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function optionalDate(value: unknown): string | null {
  const date = optionalText(value);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
    ? date
    : null;
}

export function isPlausibleEngineSizeCc(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 50 && value <= 30_000;
}

function optionalEngineSize(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) return null;
  const engineSize = Number(value);
  return isPlausibleEngineSizeCc(engineSize) ? engineSize : null;
}

/** Date-derived year suggestions stay separate from the customer's model-year choice. */
export function getDvsaYearSuggestion(vehicle: Pick<DvsaVehicle, "manufactureDate" | "firstUsedDate" | "registrationDate">): DvsaYearSuggestion | null {
  const candidates: Array<[string | null, DvsaYearSuggestion["basis"]]> = [
    [vehicle.manufactureDate, "manufacture"],
    [vehicle.firstUsedDate, "first-used"],
    [vehicle.registrationDate, "registration"],
  ];
  for (const [date, basis] of candidates) {
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const year = Number(date.slice(0, 4));
      if (year >= 1900 && year <= new Date().getFullYear() + 1) {
        return { year: String(year), basis };
      }
    }
  }
  return null;
}

/** Validates and keeps only the vehicle fields used in the quote workflow. */
export function mapDvsaVehicleResponse(
  response: unknown,
  requestedRegistration: string,
): DvsaVehicle | null {
  if (!Array.isArray(response)) return null;
  const records = response;
  const normalizedRegistration = normalizeUkRegistration(requestedRegistration);
  const rawVehicle = records.find(
    (record) =>
      isRecord(record) &&
      normalizeUkRegistration(
        typeof record.registration === "string" ? record.registration : "",
      ) === normalizedRegistration,
  );

  if (!isRecord(rawVehicle)) return null;

  return {
    registration: normalizedRegistration,
    make: optionalText(rawVehicle.make),
    model: optionalText(rawVehicle.model),
    fuelType: optionalText(rawVehicle.fuelType),
    engineSizeCc: optionalEngineSize(rawVehicle.engineSize),
    primaryColour: optionalText(rawVehicle.primaryColour),
    registrationDate: optionalDate(rawVehicle.registrationDate),
    firstUsedDate: optionalDate(rawVehicle.firstUsedDate),
    manufactureDate: optionalDate(rawVehicle.manufactureDate),
  };
}

