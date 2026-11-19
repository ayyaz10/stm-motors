export type MarketingReferralSource =
  | "google_search"
  | "facebook"
  | "instagram"
  | "tiktok"
  | "linkedin"
  | "indeed_or_job_board"
  | "friend_or_colleague"
  | "existing_customer_or_partner"
  | "leaflet_or_local_ad"
  | "other";

export const marketingReferralSourceOptions: Array<{
  label: string;
  value: MarketingReferralSource;
}> = [
  { label: "Google search", value: "google_search" },
  { label: "Facebook", value: "facebook" },
  { label: "Instagram", value: "instagram" },
  { label: "TikTok", value: "tiktok" },
  { label: "LinkedIn", value: "linkedin" },
  { label: "Indeed or another job board", value: "indeed_or_job_board" },
  { label: "Friend or colleague referral", value: "friend_or_colleague" },
  {
    label: "Existing customer or business partner",
    value: "existing_customer_or_partner",
  },
  { label: "Leaflet or local advert", value: "leaflet_or_local_ad" },
  { label: "Other", value: "other" },
];

export function formatMarketingReferralSource(
  source: MarketingReferralSource | null,
): string {
  return (
    marketingReferralSourceOptions.find((option) => option.value === source)
      ?.label ?? "Not provided"
  );
}

export function needsMarketingReferralDetails(
  source: MarketingReferralSource | "",
): boolean {
  return (
    source === "friend_or_colleague" ||
    source === "existing_customer_or_partner" ||
    source === "other"
  );
}
