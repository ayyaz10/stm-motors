import { act, fireEvent, render, screen } from "@testing-library/react";
import { submitMechanicApplication } from "../lib/mechanicApplications";
import { findLoqateAddresses, retrieveLoqateAddress } from "../lib/loqateAddressLookup";
import MechanicApplicationPage from "./MechanicApplicationPage";

jest.mock("../lib/mechanicApplications", () => ({
  ...jest.requireActual("../lib/mechanicApplications"),
  submitMechanicApplication: jest.fn(),
}));

jest.mock("../lib/loqateAddressLookup", () => ({
  findLoqateAddresses: jest.fn(),
  retrieveLoqateAddress: jest.fn(),
}));

jest.mock("../components/forms/GoogleRecaptchaField", () => ({
  __esModule: true,
  default: ({ onTokenChange }: { onTokenChange: (token: string) => void }) => (
    <button type="button" onClick={() => onTokenChange("fixture-token")}>
      Complete CAPTCHA
    </button>
  ),
}));

describe("MechanicApplicationPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/mechanic/apply");
    (findLoqateAddresses as jest.Mock).mockReset().mockResolvedValue([]);
    (retrieveLoqateAddress as jest.Mock).mockReset();
  });

  test("presents useful mechanic information without approval or review sections", () => {
    render(<MechanicApplicationPage />);

    expect(
      screen.getByRole("heading", {
        name: "Join STM Motors for more local work and flexibility.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "A practical way to grow your workload" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Straightforward from details to jobs" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Local opportunities")).toBeInTheDocument();
    expect(screen.getByText("How are jobs matched to me?")).toBeInTheDocument();
    expect(screen.queryByText(/approval process/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/review process/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/approved mechanic/i)).not.toBeInTheDocument();
  });

  test("keeps the existing mechanic application form available", () => {
    render(<MechanicApplicationPage />);

    expect(
      screen.getByRole("heading", { name: "Mechanic application" }),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("First name")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Last name")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  test("finds and selects an address for the mechanic postcode", async () => {
    jest.useFakeTimers();
    const selectedAddress = {
      id: "GB|RM|B|mechanic-mobile", buildingName: null, buildingNumber: "4", street: "Market Street", locality: null,
      city: "Milton Keynes", county: "Buckinghamshire", postcode: "MK1 2AB", country: "United Kingdom",
      line1: "4 Market Street", line2: null, line3: null,
      formattedAddress: "4 Market Street, Milton Keynes, MK1 2AB, United Kingdom",
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([
      { id: selectedAddress.id, text: "4 Market Street", description: "Milton Keynes, MK1 2AB" },
    ]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);

    try {
      render(<MechanicApplicationPage />);
      const postcode = screen.getByRole("combobox", { name: "Postcode" });
      fireEvent.change(postcode, { target: { value: "MK1 2AB" } });
      await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
      fireEvent.click(screen.getByRole("option", { name: "4 Market Street, Milton Keynes, MK1 2AB" }));
      await act(async () => { await Promise.resolve(); });

      expect(findLoqateAddresses).toHaveBeenCalledWith("MK1 2AB", expect.any(AbortSignal));
      expect(retrieveLoqateAddress).toHaveBeenCalledWith("MK1 2AB", selectedAddress.id, expect.any(AbortSignal));
      expect(postcode).toHaveValue("MK1 2AB");
      expect(screen.getByText(selectedAddress.formattedAddress)).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  test("captures the marketing source and optional referral details at the end", () => {
    window.localStorage.setItem(
      "stm-mechanic-application-draft",
      JSON.stringify({ currentStep: 3, formState: {}, hasQualifications: null }),
    );

    render(<MechanicApplicationPage />);

    const sourceSelect = screen.getByLabelText(
      "How did you hear about STM Motors?",
    );
    expect(sourceSelect).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Google search" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Friend or colleague referral" }),
    ).toBeInTheDocument();

    fireEvent.change(sourceSelect, {
      target: { value: "friend_or_colleague" },
    });

    expect(
      screen.getByLabelText(/Who can we thank for the referral/i),
    ).toBeInTheDocument();
  });
  test("reuses the saved reference after a lost response and ignores concurrent submits", async () => {
    const draftKey = "stm-mechanic-application-draft";
    const siteKey = globalThis as { __STM_RECAPTCHA_SITE_KEY__?: string };
    const previousSiteKey = siteKey.__STM_RECAPTCHA_SITE_KEY__;
    const submit = jest.mocked(submitMechanicApplication);
    siteKey.__STM_RECAPTCHA_SITE_KEY__ = "fixture-site-key";
    window.localStorage.setItem(
      draftKey,
      JSON.stringify({
        currentStep: 3,
        hasQualifications: false,
        formState: {
          firstName: "Ava",
          lastName: "Miller",
          email: "applicant@example.test",
          phone: "07000000000",
          postcode: "AB12 3CD",
          mechanicType: "mobile_mechanic",
          yearsExperience: "4",
          serviceRadiusMiles: "10",
          insuranceHeld: ["public_liability"],
          servicesOffered: ["oil_change"],
          workTypes: ["mobile_repair"],
          hasDiagnosticTools: true,
          hasServiceVan: false,
          referralSource: "google_search",
        },
      }),
    );

    try {
      submit.mockRejectedValueOnce(new Error("The response was lost."));
      const first = render(<MechanicApplicationPage />);
      fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
      const button = screen.getByRole("button", { name: "Submit application" });
      act(() => {
        fireEvent.click(button);
        fireEvent.click(button);
      });
      expect(await screen.findByText("The response was lost.")).toBeInTheDocument();
      expect(submit).toHaveBeenCalledTimes(1);
      const applicationId = submit.mock.calls[0][2];
      expect(JSON.parse(window.localStorage.getItem(draftKey)!).applicationId).toBe(applicationId);
      first.unmount();

      submit.mockResolvedValueOnce({
        id: applicationId,
        firstName: "Ava",
        lastName: "Miller",
        email: "applicant@example.test",
        postcode: "AB12 3CD",
        mechanicType: "mobile_mechanic",
      });
      render(<MechanicApplicationPage />);
      fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
      fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
      expect(await screen.findByRole("heading", { name: /Thanks, Ava/ })).toBeInTheDocument();
      expect(submit).toHaveBeenLastCalledWith(expect.anything(), "fixture-token", applicationId);
      expect(window.localStorage.getItem(draftKey)).toBeNull();
    } finally {
      siteKey.__STM_RECAPTCHA_SITE_KEY__ = previousSiteKey;
      submit.mockReset();
    }
  });

});
