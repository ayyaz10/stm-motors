import { checkPostcodeCoverage, lookupPostcode } from "./postcodeLookup";
import { isServiceablePostcode } from "./serviceAreas";

jest.mock("./serviceAreas", () => ({ isServiceablePostcode: jest.fn() }));
const serviceable = jest.mocked(isServiceablePostcode);

const response = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe("postcode directory and coverage outcomes", () => {
  it.each([
    ["EH12 5EY", "Scotland"],
    ["M1 1AE", "England"],
    ["CF10 1EP", "Wales"],
    ["BT1 5GS", "Northern Ireland"],
  ])("covers %s in %s", async (postcode, country) => {
    serviceable.mockResolvedValue(true);
    const fetcher = jest.fn().mockResolvedValue(
      response(200, { status: 200, result: { postcode, country } }),
    );
    await expect(checkPostcodeCoverage(postcode, fetcher)).resolves.toMatchObject({
      status: "covered",
      country,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toContain(encodeURIComponent(postcode));
  });

  it("normalizes a lowercase postcode before the directory request", async () => {
    const fetcher = jest.fn().mockResolvedValue(
      response(200, { status: 200, result: { postcode: "EH12 5EY", country: "Scotland" } }),
    );
    await expect(lookupPostcode("eh125ey", fetcher)).resolves.toMatchObject({
      status: "found",
      postcode: "EH12 5EY",
    });
    expect(fetcher.mock.calls[0][0]).toContain("EH12%205EY");
  });

  it("distinguishes a valid postcode outside coverage", async () => {
    serviceable.mockResolvedValue(false);
    const fetcher = jest.fn().mockResolvedValue(
      response(200, { status: 200, result: { postcode: "KY1 2ZZ", country: "Scotland" } }),
    );
    await expect(checkPostcodeCoverage("JE2 3QA", fetcher)).resolves.toMatchObject({
      status: "outside-coverage",
      postcode: "JE2 3QA",
    });
  });

  it("uses rules rather than country membership for UK coverage", async () => {
    serviceable.mockResolvedValue(false);
    const fetcher = jest.fn().mockResolvedValue(
      response(200, { status: 200, result: { postcode: "M1 1AE", country: "England" } }),
    );
    await expect(checkPostcodeCoverage("M1 1AE", fetcher)).resolves.toMatchObject({
      status: "outside-coverage",
    });
  });

  it("reports directory misses separately from provider failures", async () => {
    await expect(lookupPostcode("EH12 5EY", jest.fn().mockResolvedValue(response(404, {}))))
      .resolves.toMatchObject({ status: "not-found" });
    await expect(lookupPostcode("EH12 5EY", jest.fn().mockRejectedValue(new Error("offline"))))
      .resolves.toMatchObject({ status: "error" });
    await expect(lookupPostcode("EH12 5EY", jest.fn().mockResolvedValue(response(503, {}))))
      .resolves.toMatchObject({ status: "error" });
  });
});
