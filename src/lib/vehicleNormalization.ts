import type { VehicleMakeRecord, VehicleModelRecord, VehicleModelFuelRecord, VehicleModelEngineSizeRecord } from "./vehicles";

/** Normalisation used only for matching user/DVSA values to the catalogue. */
export function normalizeVehicleText(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/[\u2019'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-GB");
}

const compact = (value: string) => normalizeVehicleText(value).replace(/\s/g, "");

export function findCatalogueMake(value: string, makes: VehicleMakeRecord[]) {
  const key = normalizeVehicleText(value);
  const matches = makes.filter((make) => normalizeVehicleText(make.name) === key);
  return matches.length === 1 ? matches[0] : null;
}

const MODEL_ALIASES: Record<string, Record<string, string>> = {
  hyundai: { "i 10": "i10", "i 20": "i20", "i 30": "i30" },
  volkswagen: { "vw golf": "golf", "vw polo": "polo" },
};

function modelKeys(make: string, model: string): string[] {
  const key = normalizeVehicleText(model);
  const keys = [compact(key)];
  const makeKey = normalizeVehicleText(make);
  const alias = MODEL_ALIASES[makeKey]?.[key];
  if (alias) keys.push(compact(alias));
  const prefix = normalizeVehicleText(make);
  if (key.startsWith(`${prefix} `)) keys.push(compact(key.slice(prefix.length + 1)));
  return [...new Set(keys)];
}

/** Manufacturer-scoped, ambiguity-safe catalogue model resolution. */
export function findCatalogueModel(
  make: string,
  model: string,
  models: VehicleModelRecord[],
  vehicleModelId: number | null = null,
): VehicleModelRecord | null {
  if (vehicleModelId != null) {
    const byId = models.find((candidate) => candidate.id === vehicleModelId);
    if (byId) return byId;
  }
  const keys = modelKeys(make, model);
  const exactKey = compact(model);
  const exact = models.filter((candidate) => compact(candidate.name) === exactKey);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const normalizedMatches = models.filter((candidate) =>
    modelKeys(make, candidate.name).some((candidateKey) => keys.includes(candidateKey)),
  );
  return normalizedMatches.length === 1 ? normalizedMatches[0] : null;
}

type FuelKind = "petrol" | "diesel" | "electric" | "petrol-hybrid" | "diesel-hybrid" | "plug-in-hybrid" | "hybrid" | null;

function fuelKind(value: string): FuelKind {
  const text = normalizeVehicleText(value);
  const hasPetrol = /\b(petrol|gasoline)\b/.test(text);
  const hasDiesel = /\bdiesel\b/.test(text);
  const hybrid = /\bhybrid\b/.test(text);
  const plugIn = /\bplug in\b|\bphev\b/.test(text);
  const electric = /\belectric\b|\bbev\b/.test(text);
  if (plugIn && hybrid) return "plug-in-hybrid";
  if ((hybrid || electric) && hasPetrol) return "petrol-hybrid";
  if ((hybrid || electric) && hasDiesel) return "diesel-hybrid";
  if (hybrid) return "hybrid";
  if (hasPetrol) return "petrol";
  if (hasDiesel) return "diesel";
  if (electric) return "electric";
  return null;
}

/** Only maps fuel descriptions when their propulsion class agrees. */
export function findCatalogueFuel(value: string, fuels: VehicleModelFuelRecord[]) {
  const kind = fuelKind(value);
  const key = normalizeVehicleText(value);
  const candidates = fuels.filter((fuel) => {
    const candidateKind = fuelKind(fuel.fuel_type);
    return kind ? candidateKind === kind : normalizeVehicleText(fuel.fuel_type) === key;
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function formatFuelLabel(value: string): string {
  switch (fuelKind(value)) {
    case "petrol": return "Petrol";
    case "diesel": return "Diesel";
    case "electric": return "Electric";
    case "petrol-hybrid": return "Petrol hybrid";
    case "diesel-hybrid": return "Diesel hybrid";
    case "plug-in-hybrid": return "Plug-in hybrid";
    case "hybrid": return "Hybrid";
    default: return value;
  }
}

export function isPureElectricFuel(value: string): boolean {
  return fuelKind(value) === "electric";
}

function ccFromDescription(description: string): number | null {
  const values = [...description.matchAll(/([\d,]+)\s*cc/gi)]
    .map((match) => Number(match[1].replace(/,/g, "")))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  return values.length ? Math.max(...values) : null;
}

export function formatEngineSizeLitres(cc: number): string | null {
  if (!Number.isSafeInteger(cc) || cc <= 0) return null;
  const tenths = Math.round(cc / 100);
  return `${(tenths / 10).toFixed(1)}L`;
}

/** Human-friendly label, while callers keep the source catalogue value unchanged. */
export function formatEngineOptionLabel(engine: VehicleModelEngineSizeRecord): string {
  const cc = engine.engine_size_simple ?? ccFromDescription(engine.engine_size_desc);
  const litres = cc == null ? null : formatEngineSizeLitres(cc);
  if (!litres) return engine.engine_size_desc;

  return litres;
}

export function formatEngineOptionLabels(
  engines: VehicleModelEngineSizeRecord[],
): string[] {
  const labels = engines.map(formatEngineOptionLabel);
  const counts = labels.reduce<Record<string, number>>((result, label) => {
    result[label] = (result[label] || 0) + 1;
    return result;
  }, {});
  return labels.map((label, index) =>
    counts[label] > 1 ? `${label} (${engines[index].engine_size_desc})` : label,
  );
}

export function formatDvsaEngineLabel(cc: number): string {
  return formatEngineSizeLitres(cc) ?? `${cc} cc`;
}
