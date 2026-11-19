import {
  formatPostcode,
  normalizePostcode,
  validatePostcode,
  validatePostcodeDetailed,
} from "./ukPostcode";

describe("UK postcode syntax and formatting", () => {
  test.each([
    ["M1 1AE", "AN NAA"],
    ["B33 8TH", "ANN NAA"],
    ["EH1 1AA", "AAN NAA"],
    ["EH12 5EY", "AANN NAA"],
    ["E1W 3TJ", "ANA NAA"],
    ["EC1A 1BB", "AANA NAA"],
    ["BT1 5GS", "AAN NAA"],
  ] as const)("accepts the %s postcode format", (postcode, format) => {
    expect(validatePostcode(postcode)).toBe(true);
    expect(validatePostcodeDetailed(postcode)).toMatchObject({
      isValid: true,
      formatted: postcode,
      format,
    });
  });

  test("accepts Edinburgh and other verified Scotland samples", () => {
    expect(validatePostcode("EH12 5EY")).toBe(true);
    expect(validatePostcode("G1 1LH")).toBe(true);
    expect(validatePostcode("KY12 5EY")).toBe(true);
  });

  test.each([
    ["eh12  5ey", "EH12 5EY"],
    [" EH12\t5EY ", "EH12 5EY"],
    ["EH125EY", "EH12 5EY"],
    ["bt1 5gs", "BT1 5GS"],
  ])("normalizes case and whitespace for %s", (input, expected) => {
      expect(validatePostcode(input)).toBe(true);
      expect(formatPostcode(input)).toBe(expected);
    });

  test("keeps letters and digits while normalizing the input", () => {
    expect(normalizePostcode("eH12  5eY")).toBe("EH125EY");
    expect(formatPostcode("eH12  5eY")).toBe("EH12 5EY");
  });

  test.each(["", "EH12", "EH12 5", "EH12-5EY", "EH12, 5EY", "QH12 5EY", "EH12 5CY"])(
    "rejects malformed or incomplete postcode %s",
    (postcode) => {
      expect(validatePostcode(postcode)).toBe(false);
      expect(validatePostcodeDetailed(postcode).error).toBe(
        "Enter a full UK postcode, for example EH12 5EY.",
      );
    },
  );

  test("supports the historically issued GIR postcode", () => {
    expect(validatePostcode("GIR0AA")).toBe(true);
    expect(formatPostcode("gir 0aa")).toBe("GIR 0AA");
  });
});
