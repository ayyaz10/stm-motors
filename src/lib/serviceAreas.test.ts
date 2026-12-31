import { checkServiceAreaPrivately, isServiceablePostcode, saveServiceAreaRule } from "./serviceAreas";
import { supabase } from "./supabase";

jest.mock("./supabase", () => ({
  supabase: { rpc: jest.fn(), from: jest.fn() },
}));
const db = jest.mocked(supabase);

describe("service-area client boundary", () => {
  beforeEach(() => jest.clearAllMocks());

  it("normalizes postcode input before the public, non-detail check", async () => {
    db.rpc.mockResolvedValue({ data: true, error: null } as never);
    await expect(isServiceablePostcode("ky11aa")).resolves.toBe(true);
    expect(db.rpc).toHaveBeenCalledWith("is_serviceable_postcode", { p_postcode: "KY1 1AA" });
  });

  it("rejects malformed postcode input without a server call", async () => {
    await expect(isServiceablePostcode("not a postcode")).resolves.toBe(false);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("does not treat lookup failures as serviceable", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: "offline" } } as never);
    await expect(isServiceablePostcode("KY1 1AA")).rejects.toThrow("temporarily unavailable");
  });

  it("requests private matching metadata through the admin-only RPC", async () => {
    const result = { serviceable: true, valid: true, rule: { id: "synthetic", name: "Test", effect: "allow", rule_type: "sector", rule_value: "KY11", enabled: true } };
    db.rpc.mockResolvedValue({ data: result, error: null } as never);
    await expect(checkServiceAreaPrivately("ky11aa")).resolves.toEqual(result);
    expect(db.rpc).toHaveBeenCalledWith("admin_check_service_area_postcode", { p_postcode: "KY1 1AA" });
  });

  it("surfaces authorization errors without bypassing the server policy", async () => {
    const query = { insert: jest.fn().mockResolvedValue({ error: { message: "denied" } }) };
    db.from.mockReturnValue(query as never);
    await expect(saveServiceAreaRule({ name:"Test", effect:"allow", rule_type:"district", rule_value:"KY1", enabled:false, priority:0, notes:"" })).rejects.toThrow("denied");
  });
});
