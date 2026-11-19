import { lookupDvsaVehicle } from "./dvsaLookup";
import { supabase } from "./supabase";
import { isValidUkRegistration } from "./dvsaMot";

jest.mock("./supabase", () => ({ supabase: { functions: { invoke: jest.fn() } } }));
const invoke = supabase.functions.invoke as jest.Mock;
const vehicle = {
  registration: "AB12CDE", make: "Ford", model: "Focus", fuelType: "Petrol",
  engineSizeCc: 1498, primaryColour: "Blue", registrationDate: "2012-04-05",
  firstUsedDate: null, manufactureDate: null,
};

describe("DVSA lookup client", () => {
  beforeEach(() => jest.clearAllMocks());
  test("calls the controlled function with a normalized registration and maps its typed response", async () => {
    invoke.mockResolvedValue({ data: { success: true, vehicle }, error: null });
    await expect(lookupDvsaVehicle("ab12 cde")).resolves.toEqual(vehicle);
    expect(invoke).toHaveBeenCalledWith("hyper-processor", { body: { registration: "AB12CDE" } });
  });
  test("rejects invalid input before making a request", async () => {
    expect(isValidUkRegistration("not a plate")).toBe(false);
    await expect(lookupDvsaVehicle("not a plate")).rejects.toThrow("Enter a valid UK registration number.");
    expect(invoke).not.toHaveBeenCalled();
  });
  test.each([
    [404, "We couldn't find your vehicle"],
    [429, "Too many lookup attempts"],
    [503, "Vehicle lookup is temporarily unavailable"],
  ])("maps server status %s to a safe customer message", async (status, expected) => {
    invoke.mockResolvedValue({ data: null, error: { context: { status } } });
    await expect(lookupDvsaVehicle("AB12CDE")).rejects.toThrow(expected);
  });
  test("does not leak unexpected function errors or mismatched response data", async () => {
    invoke.mockResolvedValue({ data: { success: false, error: "secret token detail" }, error: null });
    await expect(lookupDvsaVehicle("AB12CDE")).rejects.toThrow("Vehicle lookup is temporarily unavailable");
    invoke.mockResolvedValue({ data: { success: true, vehicle: { ...vehicle, registration: "XY34ZZZ" } }, error: null });
    await expect(lookupDvsaVehicle("AB12CDE")).rejects.toThrow("Vehicle lookup is temporarily unavailable");
  });
});
