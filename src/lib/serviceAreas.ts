import { supabase } from "./supabase";
import { formatPostcode, validatePostcode } from "./ukPostcode";

export type ServiceAreaRuleType = "district" | "sector" | "prefix" | "postcode";
export type ServiceAreaEffect = "allow" | "block";
export interface ServiceAreaRule {
  id: string;
  name: string;
  effect: ServiceAreaEffect;
  rule_type: ServiceAreaRuleType;
  rule_value: string;
  enabled: boolean;
  priority: number;
  notes: string;
  created_at: string;
  updated_at: string;
}
export type ServiceAreaRuleDraft = Omit<ServiceAreaRule, "id" | "created_at" | "updated_at">;

export async function isServiceablePostcode(value: string): Promise<boolean> {
  if (!validatePostcode(value)) return false;
  const { data, error } = await supabase.rpc("is_serviceable_postcode", {
    p_postcode: formatPostcode(value),
  });
  if (error) throw new Error("Service-area check is temporarily unavailable.");
  return data === true;
}

export async function listServiceAreaRules(): Promise<ServiceAreaRule[]> {
  const { data, error } = await supabase.from("service_area_rules").select("*")
    .order("enabled", { ascending: false }).order("priority", { ascending: false }).order("name");
  if (error) throw new Error("Could not load service areas.");
  return (data ?? []) as ServiceAreaRule[];
}

export async function saveServiceAreaRule(rule: ServiceAreaRuleDraft, id?: string): Promise<void> {
  const result = id
    ? await supabase.from("service_area_rules").update(rule).eq("id", id)
    : await supabase.from("service_area_rules").insert(rule);
  if (result.error) throw new Error(result.error.message || "Could not save this service area.");
}

export async function checkServiceAreaPrivately(value: string): Promise<{
  serviceable: boolean;
  valid: boolean;
  rule?: { id: string; name: string; effect: ServiceAreaEffect; rule_type: ServiceAreaRuleType; rule_value: string; enabled: boolean };
}> {
  const { data, error } = await supabase.rpc("admin_check_service_area_postcode", {
    p_postcode: formatPostcode(value),
  });
  if (error) throw new Error("Could not check this postcode.");
  return data;
}
