/** Shared UK postcode syntax and canonicalisation helpers. */

export type PostcodeFormat =
  | "AN NAA"
  | "ANN NAA"
  | "AAN NAA"
  | "AANN NAA"
  | "ANA NAA"
  | "AANA NAA"
  | "SPECIAL";

export interface PostcodeValidationResult {
  isValid: boolean;
  formatted?: string;
  format?: PostcodeFormat;
  error?: string;
}

const SPECIAL_POSTCODE = "GIR0AA";
const INWARD_CODE = "[0-9][ABDEFGHJLNPQRSTUWXYZ]{2}";
const OUTWARD_CODE_PATTERNS: Array<[PostcodeFormat, RegExp]> = [
  ["AN NAA", /^[A-PR-UWYZ][0-9]$/],
  ["ANN NAA", /^[A-PR-UWYZ][0-9]{2}$/],
  ["AAN NAA", /^[A-PR-UWYZ][A-HK-Y][0-9]$/],
  ["AANN NAA", /^[A-PR-UWYZ][A-HK-Y][0-9]{2}$/],
  ["ANA NAA", /^[A-PR-UWYZ][0-9][A-HJKSTUW]$/],
  ["AANA NAA", /^[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY]$/],
];

/** Remove all whitespace and uppercase, without hiding invalid punctuation. */
export function normalizePostcode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Add the single canonical separator before the inward code. */
export function formatPostcode(value: string): string {
  const normalized = normalizePostcode(value);
  if (normalized.length < 4) return normalized;
  return `${normalized.slice(0, -3)} ${normalized.slice(-3)}`;
}

export function validatePostcode(value: unknown): boolean {
  return validatePostcodeDetailed(value).isValid;
}

export function validatePostcodeDetailed(
  value: unknown,
): PostcodeValidationResult {
  if (typeof value !== "string" || !value.trim()) {
    return { isValid: false, error: "Enter a full UK postcode, for example EH12 5EY." };
  }

  const normalized = normalizePostcode(value);
  if (normalized === SPECIAL_POSTCODE) {
    return { isValid: true, formatted: "GIR 0AA", format: "SPECIAL" };
  }

  if (!/^[A-Z0-9]{5,7}$/.test(normalized)) {
    return { isValid: false, error: "Enter a full UK postcode, for example EH12 5EY." };
  }

  const inward = normalized.slice(-3);
  const outward = normalized.slice(0, -3);
  const matched = OUTWARD_CODE_PATTERNS.find(([, pattern]) =>
    pattern.test(outward),
  );

  if (!matched || !new RegExp(`^${INWARD_CODE}$`).test(inward)) {
    return { isValid: false, error: "Enter a full UK postcode, for example EH12 5EY." };
  }

  return {
    isValid: true,
    formatted: `${outward} ${inward}`,
    format: matched[0],
  };
}
