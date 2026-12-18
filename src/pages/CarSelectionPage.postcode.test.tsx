import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Dispatch, SetStateAction } from "react";
import type { BookingAvailabilityState } from "../lib/availability";
import CarSelectionPage from "./CarSelectionPage";
import { createHomepageQuoteHandoff } from "../lib/homepageQuoteHandoff";

type MockPlateFormData = { registration: string; postcode: string };
type MockPlateFormProps = {
  formData: MockPlateFormData;
  setFormData: Dispatch<SetStateAction<MockPlateFormData>>;
  onVehicleFound: (vehicle: { registration: string; make: string; model: string; fuelType: string; registrationDate: string | null; firstUsedDate: string | null; manufactureDate: string | null }) => void;
  goToNextStep: () => void;
  onCompleteManually: () => void;
};

jest.mock("../components/forms/NumberPlateForm", () => ({
  __esModule: true,
  default: (props: MockPlateFormProps) => (
    <div>
      <input aria-label="Mock registration" value={props.formData.registration} onChange={(event) => props.setFormData((current: { registration: string; postcode: string }) => ({ ...current, registration: event.target.value }))} />
      <input aria-label="Mock postcode" value={props.formData.postcode} onChange={(event) => props.setFormData((current: { registration: string; postcode: string }) => ({ ...current, postcode: event.target.value }))} />
      <button type="button" onClick={() => props.onVehicleFound({ registration: props.formData.registration.replace(/\s/g, "").toUpperCase(), make: "Ford", model: "Focus", fuelType: "Petrol", registrationDate: "2012-04-05", firstUsedDate: "2012-04-01", manufactureDate: "2011-12-01" })}>Identify test vehicle</button>
      <button type="button" onClick={() => props.onVehicleFound({ registration: props.formData.registration.replace(/\s/g, "").toUpperCase(), make: "Ford", model: "Focus", fuelType: "Petrol", registrationDate: "2012-04-05", firstUsedDate: "2012-04-01", manufactureDate: null })}>Identify vehicle without manufacture date</button>
      <button type="button" onClick={props.goToNextStep}>Continue plate</button>
      <button type="button" onClick={props.onCompleteManually}>Manual vehicle details</button>
    </div>
  ),
}));

jest.mock("../components/forms/CarDetailsForm", () => ({
  __esModule: true,
  default: (props: { goToNextStep: () => void; formData: { year: string }; yearSuggestion: { year: string; basis: string } | null }) => (
    <div>
      <output data-testid="manual-year">{props.formData.year}</output>
      <output data-testid="manual-year-suggestion">{props.yearSuggestion?.basis ?? "none"}</output>
      <button type="button" onClick={props.goToNextStep}>Continue manual</button>
    </div>
  ),
}));

jest.mock("../components/Steps/WorkSelection", () => ({
  __esModule: true,
  default: (props: { goToNextStep: () => void; setSelectedWorks: Dispatch<SetStateAction<string[]>>; formDetailsData: { year: string } }) => <div><div>Service selection step</div><output data-testid="quote-year">{props.formDetailsData.year}</output><button type="button" onClick={() => props.setSelectedWorks(["brake-pads-front-all"])}>Select test service</button><button type="button" onClick={props.goToNextStep}>Continue services</button></div>,
}));
jest.mock("../components/Steps/AvailabilitySelection", () => ({
  __esModule: true,
  default: (props: { goToNextStep: () => void; setAvailability: Dispatch<SetStateAction<BookingAvailabilityState>> }) => <div><button type="button" onClick={() => props.setAvailability({ dates: [{ date: "2099-01-01", grouped_windows: ["all_day"], exact_slots: [] }], mechanicNote: "" })}>Set test availability</button><button type="button" onClick={props.goToNextStep}>Continue availability</button></div>,
}));

jest.mock("../lib/seo", () => ({ usePageMetadata: jest.fn() }));
jest.mock("../lib/useVehicleServicePricing", () => ({
  useVehicleServicePricing: () => ({ status: "idle", pricing: null, error: null }),
}));

const directoryResponse = (postcode: string, country = "Scotland") => ({
  ok: true,
  status: 200,
  json: async () => ({ status: 200, result: { postcode, country } }),
}) as Response;

describe("booking postcode coverage gate", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState({}, "", "/book");
    Object.defineProperty(window, "scrollTo", { configurable: true, value: jest.fn() });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      writable: true,
      value: jest.fn().mockResolvedValue(directoryResponse("EH12 5EY")),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (globalThis as { fetch?: typeof fetch }).fetch;
  });

  test("prefills the manufacturing year in manual details while keeping registration year separate", async () => {
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" });
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Identify test vehicle" }));
    fireEvent.click(screen.getByRole("button", { name: "Manual vehicle details" }));

    expect(screen.getByTestId("manual-year")).toHaveTextContent("2011");
    expect(screen.getByTestId("manual-year-suggestion")).toHaveTextContent("manufacture");
  });

  test("does not substitute first-use or registration year when manufacture date is unavailable", async () => {
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" });
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Identify vehicle without manufacture date" }));
    fireEvent.click(screen.getByRole("button", { name: "Manual vehicle details" }));

    expect(screen.getByTestId("manual-year")).toBeEmptyDOMElement();
    expect(screen.getByTestId("manual-year-suggestion")).toHaveTextContent("first-used");
  });

  test("uses the manufacturing year in the plate lookup quote details", async () => {
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" });
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Identify test vehicle" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue plate" }));

    expect(await screen.findByText("Service selection step")).toBeInTheDocument();
    expect(screen.getByTestId("quote-year")).toHaveTextContent("2011");
  });

  test("checks the homepage handoff postcode and permits plate confirmation when covered", async () => {
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "eh125ey" });
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith(
      "https://api.postcodes.io/postcodes/EH12%205EY",
      expect.any(Object),
    );
    await waitFor(() => expect(screen.queryByText("Checking postcode availability…")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Identify test vehicle" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue plate" }));
    expect(await screen.findByText("Service selection step")).toBeInTheDocument();
  });

  test("prefills the selected address, allows editing, and preserves it when registration changes", async () => {
    const address = {
      id: "GB|RM|B|12345|ENG", buildingName: null, buildingNumber: "1", street: "High Street", locality: null,
      city: "Edinburgh", county: "Midlothian", postcode: "EH12 5EY", country: "United Kingdom",
      line1: "1 High Street", line2: "Flat 2", line3: null,
      formattedAddress: "1 High Street, Flat 2, Edinburgh, EH12 5EY, United Kingdom",
    };
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" }, address);
    render(<CarSelectionPage />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Identify test vehicle" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue plate" }));
    fireEvent.click(screen.getByRole("button", { name: "Select test service" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue services" }));
    fireEvent.click(screen.getByRole("button", { name: "Set test availability" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue availability" }));
    const street = await screen.findByLabelText("Street address 1");
    expect(street).toHaveValue("1 High Street");
    expect(screen.getByLabelText("Street address 2")).toHaveValue("Flat 2");
    expect(screen.getByLabelText("City")).toHaveValue("Edinburgh");
    expect(screen.getByLabelText("Postcode")).toHaveValue("EH12 5EY");
    fireEvent.change(street, { target: { value: "2 New Road" } });
    expect(street).toHaveValue("2 New Road");
    fireEvent.click(screen.getAllByRole("button", { name: "Vehicle" })[0]);
    fireEvent.change(screen.getByLabelText("Mock registration"), { target: { value: "CD34EFG" } });
    fireEvent.click(screen.getByRole("button", { name: "Identify test vehicle" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue plate" }));
    fireEvent.click(screen.getByRole("button", { name: "Select test service" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue services" }));
    fireEvent.click(screen.getByRole("button", { name: "Set test availability" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue availability" }));
    expect(await screen.findByLabelText("Street address 1")).toHaveValue("2 New Road");
    expect(screen.getByLabelText("Postcode")).toHaveValue("EH12 5EY");
  });

  test("checks a direct manual vehicle postcode before service selection", async () => {
    window.localStorage.setItem("carSelectionData", JSON.stringify({
      activeTab: "details",
      currentStep: 1,
      furthestVisitedStep: 1,
      formDetailsData: {
        vehicleModelId: null,
        make: "Ford",
        model: "Focus",
        fuel: "Petrol",
        engine: "1.5L",
        year: "2018",
        postcode: "eh12  5ey",
      },
    }));
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Checking postcode availability…")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Continue manual" }));
    expect(await screen.findByText("Service selection step")).toBeInTheDocument();
  });

  test("does not let an older postcode response overwrite a corrected postcode", async () => {
    let resolveFirst!: (response: Response) => void;
    let resolveSecond!: (response: Response) => void;
    (globalThis.fetch as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" });
    render(<CarSelectionPage />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("Mock postcode"), { target: { value: "M1 1AE" } });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    await act(async () => { resolveFirst(directoryResponse("EH12 5EY", "Channel Islands")); });
    expect(screen.getByText("Checking postcode availability…")).toBeInTheDocument();
    await act(async () => { resolveSecond(directoryResponse("M1 1AE", "England")); });
    await waitFor(() => expect(screen.queryByText("Checking postcode availability…")).not.toBeInTheDocument());
    expect(screen.queryByText("We don’t currently cover this postcode.")).not.toBeInTheDocument();
  });

  test("shows the coverage message for a valid postcode outside the UK-wide service area", async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue(directoryResponse("JE2 3QA", "Channel Islands"));
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "JE2 3QA" });
    render(<CarSelectionPage />);

    expect(await screen.findByText("We don’t currently cover this postcode.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact STM Motors" })).toHaveAttribute("href", "/contact");
  });

  test("lets customers retry a postcode provider failure", async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
      .mockResolvedValueOnce(directoryResponse("EH12 5EY", "Scotland"));
    createHomepageQuoteHandoff({ registration: "AB12CDE", postcode: "EH12 5EY" });
    render(<CarSelectionPage />);

    expect(await screen.findByText("We couldn’t check your postcode right now. Please try again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try postcode check again" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("We couldn’t check your postcode right now. Please try again.")).not.toBeInTheDocument());
  });
});
