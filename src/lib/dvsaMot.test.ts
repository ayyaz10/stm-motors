import { getDvsaYearSuggestion, isValidUkRegistration, mapDvsaVehicleResponse, normalizeUkRegistration } from "./dvsaMot";

describe("DVSA vehicle mapping", () => {
  test("normalizes current-format registrations and maps available fields", () => {
    expect(normalizeUkRegistration(" ab12 cde ")).toBe("AB12CDE");
    expect(isValidUkRegistration("AB12 CDE")).toBe(true);
    expect(mapDvsaVehicleResponse([{
      registration: "AB12CDE",
      make: "Ford",
      model: "Focus",
      fuelType: "Petrol",
      engineSize: "1498",
      primaryColour: "Blue",
      registrationDate: "2012-04-05",
      firstUsedDate: "2012-04-05",
      manufactureDate: "2012-02-01",
      motTests: [{ odometerValue: "12345" }],
    }], "AB12 CDE")).toEqual({
      registration: "AB12CDE",
      make: "Ford",
      model: "Focus",
      fuelType: "Petrol",
      engineSizeCc: 1498,
      primaryColour: "Blue",
      registrationDate: "2012-04-05",
      firstUsedDate: "2012-04-05",
      manufactureDate: "2012-02-01",
    });
  });

  test.each([["1498", 1498], [1498, 1498]])("maps engine size %s as exact CC", (engineSize, expected) => {
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", engineSize }], "AB12CDE")?.engineSizeCc).toBe(expected);
  });
  test.each([undefined, null, "", "unknown", "1,498", "1498.5", "0", "35", "30001", 1e100])("rejects invalid or implausible engine size %s", (engineSize) => {
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", engineSize }], "AB12CDE")?.engineSizeCc).toBeNull();
  });
  test("preserves missing optional data as null and ignores untrusted MOT mileage", () => {
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", motTests: [{ odometerValue: "999999" }] }], "AB12CDE")).toEqual({
      registration: "AB12CDE", make: null, model: null, fuelType: null,
      engineSizeCc: null, primaryColour: null, registrationDate: null,
      firstUsedDate: null, manufactureDate: null,
    });
  });

  test("suggests manufacture year before first-used and registration year without treating it as confirmed", () => {
    expect(getDvsaYearSuggestion({ manufactureDate: "2011-12-31", firstUsedDate: "2012-01-01", registrationDate: "2012-02-01" })).toEqual({ year: "2011", basis: "manufacture" });
    expect(getDvsaYearSuggestion({ manufactureDate: null, firstUsedDate: null, registrationDate: "2012-02-01" })).toEqual({ year: "2012", basis: "registration" });
    expect(getDvsaYearSuggestion({ manufactureDate: null, firstUsedDate: null, registrationDate: null })).toBeNull();
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", registrationDate: "2012-04-05" }], "AB12CDE")?.registrationDate).toBe("2012-04-05");
  });
  test("rejects impossible calendar dates", () => {
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", registrationDate: "2012-02-30" }], "AB12CDE")?.registrationDate).toBeNull();
  });
  test("rejects malformed, invalid and mismatched results", () => {
    expect(isValidUkRegistration("not a plate")).toBe(false);
    expect(isValidUkRegistration("AB00 CDE")).toBe(false);
    expect(isValidUkRegistration("QI12 CDE")).toBe(false);
    expect(mapDvsaVehicleResponse({ registration: "AB12CDE" }, "AB12CDE")).toBeNull();
    expect(mapDvsaVehicleResponse([{ registration: "XY34ZZZ" }], "AB12CDE")).toBeNull();
    expect(mapDvsaVehicleResponse([{ registration: "AB12CDE", engineSize: "unknown", registrationDate: "not-a-date" }], "AB12CDE")).toMatchObject({ engineSizeCc: null, registrationDate: null });
  });
});
