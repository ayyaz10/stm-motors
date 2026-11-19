import { formatPostcode, validatePostcode } from "./ukPostcode";

export type PostcodeDirectoryResult =
  | { status: "found"; postcode: string; country: string }
  | { status: "not-found"; postcode: string }
  | { status: "error"; postcode: string };

export type PostcodeCoverageResult =
  | { status: "covered"; postcode: string; country: string }
  | { status: "not-found"; postcode: string }
  | { status: "outside-coverage"; postcode: string; country: string }
  | { status: "error"; postcode: string };

const COVERED_UK_COUNTRIES = new Set([
  "england",
  "scotland",
  "wales",
  "northern ireland",
]);

interface PostcodesIoResponse {
  status?: number;
  result?: {
    postcode?: string;
    country?: string;
  } | null;
}

/** Verify a syntactically valid postcode against the same ONSPD source used for booking geocoding. */
export async function lookupPostcode(
  value: string,
  fetcher: typeof fetch = fetch,
): Promise<PostcodeDirectoryResult> {
  const postcode = formatPostcode(value);
  if (!validatePostcode(postcode)) return { status: "error", postcode };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetcher(
      `https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      },
    );

    if (response.status === 404) return { status: "not-found", postcode };
    if (!response.ok) return { status: "error", postcode };

    const data = (await response.json()) as PostcodesIoResponse;
    const country = data.result?.country?.trim();
    if (data.status !== 200 || !country) {
      return { status: "error", postcode };
    }

    return { status: "found", postcode, country };
  } catch {
    return { status: "error", postcode };
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Check directory existence separately from STM Motors' UK-wide coverage rule. */
export async function checkPostcodeCoverage(
  value: string,
  fetcher: typeof fetch = fetch,
): Promise<PostcodeCoverageResult> {
  const result = await lookupPostcode(value, fetcher);
  if (result.status !== "found") return result;

  return COVERED_UK_COUNTRIES.has(result.country.toLocaleLowerCase("en-GB"))
    ? { ...result, status: "covered" }
    : { ...result, status: "outside-coverage" };
}
