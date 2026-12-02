import { formatPostcode } from "./ukPostcode";
import type { SelectedLoqateAddress } from "./loqateAddressLookup";

export interface HomepageQuoteValues {
  postcode: string;
  registration: string;
}

export interface HomepageQuoteHandoff extends HomepageQuoteValues {
  requestId: string;
  serviceCategory: string;
  selectedAddress?: SelectedLoqateAddress | null;
}

const DRAFT_KEY = "stm-homepage-quote-draft";
const HANDOFF_KEY = "stm-homepage-quote-handoff";

const emptyQuoteValues = (): HomepageQuoteValues => ({
  registration: "",
  postcode: "",
});

function parseQuoteValues(value: string | null): HomepageQuoteValues {
  if (!value) return emptyQuoteValues();

  try {
    const parsed = JSON.parse(value) as Partial<HomepageQuoteValues>;
    return {
      registration: typeof parsed.registration === "string" ? parsed.registration : "",
      postcode: typeof parsed.postcode === "string" ? parsed.postcode : "",
    };
  } catch {
    return emptyQuoteValues();
  }
}

export function readHomepageQuoteDraft(): HomepageQuoteValues {
  return parseQuoteValues(window.sessionStorage.getItem(DRAFT_KEY));
}

export function saveHomepageQuoteDraft(values: HomepageQuoteValues): void {
  window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(values));
}

export function createHomepageQuoteHandoff(
  values: HomepageQuoteValues,
  selectedAddress: SelectedLoqateAddress | null = null,
): HomepageQuoteHandoff {
  const handoff: HomepageQuoteHandoff = {
    ...values,
    selectedAddress,
    serviceCategory: "",
    requestId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  };
  window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
  return handoff;
}

export function consumeHomepageQuoteHandoff(): HomepageQuoteHandoff | null {
  const value = window.sessionStorage.getItem(HANDOFF_KEY);
  window.sessionStorage.removeItem(HANDOFF_KEY);
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as Partial<HomepageQuoteHandoff>;
    if (
      typeof parsed.requestId !== "string" ||
      typeof parsed.registration !== "string" ||
      typeof parsed.postcode !== "string"
    ) {
      return null;
    }

    return {
      requestId: parsed.requestId,
      registration: parsed.registration,
      postcode: formatPostcode(parsed.postcode),
      serviceCategory: typeof parsed.serviceCategory === "string" ? parsed.serviceCategory : "",
      selectedAddress: isSelectedAddress(parsed.selectedAddress)
        ? parsed.selectedAddress
        : null,
    };
  } catch {
    return null;
  }
}

function isSelectedAddress(value: unknown): value is SelectedLoqateAddress {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const address = value as Record<string, unknown>;
  return typeof address.id === "string" &&
    typeof address.line1 === "string" &&
    typeof address.city === "string" &&
    typeof address.postcode === "string" &&
    typeof address.formattedAddress === "string";
}

