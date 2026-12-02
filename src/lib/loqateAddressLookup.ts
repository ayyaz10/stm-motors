import { supabase } from "./supabase";
import { formatPostcode } from "./ukPostcode";

export interface LoqateAddressSuggestion {
  id: string;
  text: string;
  description: string;
}

export interface SelectedLoqateAddress {
  id: string;
  buildingName: string | null;
  buildingNumber: string | null;
  street: string | null;
  locality: string | null;
  city: string;
  county: string | null;
  postcode: string;
  country: string | null;
  line1: string;
  line2: string | null;
  line3: string | null;
  formattedAddress: string;
}

type Invoke = typeof supabase.functions.invoke;

const ADDRESS_CACHE_TTL_MS = 2 * 60 * 1000;
const ADDRESS_CACHE_MAX_ENTRIES = 24;
const addressCache = new Map<string, { expiresAt: number; addresses: LoqateAddressSuggestion[] }>();
const pendingAddressRequests = new Map<string, { controller: AbortController; promise: Promise<LoqateAddressSuggestion[]> }>();

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseSuggestions(value: unknown): LoqateAddressSuggestion[] {
  const payload = object(value);
  if (!payload || payload.success !== true || !Array.isArray(payload.addresses)) {
    throw new Error("Address lookup is unavailable.");
  }

  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  return payload.addresses.flatMap((entry) => {
    const item = object(entry);
    if (!item) return [];
    const id = text(item.id);
    const label = [text(item.text), text(item.description)].filter(Boolean).join(", ");
    const normalizedLabel = label.toLocaleLowerCase("en-GB");
    if (!id || !label || seenIds.has(id) || seenLabels.has(normalizedLabel)) return [];
    seenIds.add(id);
    seenLabels.add(normalizedLabel);
    return [{ id, text: text(item.text), description: text(item.description) }];
  });
}

function parseSelectedAddress(value: unknown): SelectedLoqateAddress {
  const payload = object(value);
  const address = object(payload?.address);
  if (!payload || payload.success !== true || !address) {
    throw new Error("Address lookup is unavailable.");
  }

  const id = text(address.id);
  const city = text(address.city);
  const postcode = text(address.postcode);
  const line1 = text(address.line1);
  const formattedAddress = text(address.formattedAddress);
  if (!id || !city || !postcode || !line1 || !formattedAddress) {
    throw new Error("Address lookup is unavailable.");
  }

  return {
    id,
    buildingName: text(address.buildingName) || null,
    buildingNumber: text(address.buildingNumber) || null,
    street: text(address.street) || null,
    locality: text(address.locality) || null,
    city,
    county: text(address.county) || null,
    postcode,
    country: text(address.country) || null,
    line1,
    line2: text(address.line2) || null,
    line3: text(address.line3) || null,
    formattedAddress,
  };
}

async function invokeWithTimeout<T>(
  action: "find" | "retrieve",
  body: Record<string, string>,
  parse: (value: unknown) => T,
  signal: AbortSignal | undefined,
  invoke: Invoke = (name, options) => supabase.functions.invoke(name, options),
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const result = await Promise.race([
      invoke("loqate-address-lookup", { body: { action, ...body }, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new Error("Address lookup timed out."));
        }, 12_000);
      }),
    ]);
    if (result.error) throw new Error("Address lookup is unavailable.");
    return parse(result.data);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abort);
  }
}

export function findLoqateAddresses(
  postcode: string,
  signal?: AbortSignal,
  invoke: Invoke = (name, options) => supabase.functions.invoke(name, options),
): Promise<LoqateAddressSuggestion[]> {
  const canonicalPostcode = formatPostcode(postcode);
  const now = Date.now();
  const cached = addressCache.get(canonicalPostcode);
  if (cached && cached.expiresAt > now) {
    addressCache.delete(canonicalPostcode);
    addressCache.set(canonicalPostcode, cached);
    return Promise.resolve(cached.addresses);
  }
  if (cached) addressCache.delete(canonicalPostcode);

  const pending = pendingAddressRequests.get(canonicalPostcode);
  if (pending && !pending.controller.signal.aborted) return pending.promise;
  if (pending) pendingAddressRequests.delete(canonicalPostcode);

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const promise = invokeWithTimeout(
    "find",
    { postcode: canonicalPostcode },
    parseSuggestions,
    controller.signal,
    invoke,
  ).then((addresses) => {
    addressCache.set(canonicalPostcode, { expiresAt: Date.now() + ADDRESS_CACHE_TTL_MS, addresses });
    while (addressCache.size > ADDRESS_CACHE_MAX_ENTRIES) {
      const oldestKey = addressCache.keys().next().value;
      if (oldestKey === undefined) break;
      addressCache.delete(oldestKey);
    }
    return addresses;
  }).finally(() => {
    signal?.removeEventListener("abort", abort);
    if (pendingAddressRequests.get(canonicalPostcode)?.promise === promise) {
      pendingAddressRequests.delete(canonicalPostcode);
    }
  });
  pendingAddressRequests.set(canonicalPostcode, { controller, promise });
  return promise;
}

export function retrieveLoqateAddress(
  postcode: string,
  id: string,
  signal?: AbortSignal,
  invoke: Invoke = (name, options) => supabase.functions.invoke(name, options),
): Promise<SelectedLoqateAddress> {
  return invokeWithTimeout("retrieve", { postcode, id }, parseSelectedAddress, signal, invoke);
}
