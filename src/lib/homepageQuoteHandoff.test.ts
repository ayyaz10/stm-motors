import {
  consumeHomepageQuoteHandoff,
  createHomepageQuoteHandoff,
  readHomepageQuoteDraft,
  saveHomepageQuoteDraft,
} from "./homepageQuoteHandoff";

describe("homepage quote handoff", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("keeps the draft for returning to the homepage and consumes a handoff once", () => {
    const values = {
      registration: "AB12CDE",
      postcode: "eh12  5ey",
    };
    saveHomepageQuoteDraft(values);
    createHomepageQuoteHandoff(values);

    expect(readHomepageQuoteDraft()).toEqual({ ...values, postcode: "eh12  5ey" });
    expect(window.location.search).toBe("");
    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      ...values,
      postcode: "EH12 5EY",
      serviceCategory: "",
    });
    expect(consumeHomepageQuoteHandoff()).toBeNull();
  });
});
