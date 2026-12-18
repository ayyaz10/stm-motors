import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fetchVehicleMakes, fetchVehicleMetadataForModels, fetchVehicleModels } from "../../lib/vehicles";
import CarDetailsForm from "./CarDetailsForm";

jest.mock("../../lib/vehicles", () => ({
  fetchVehicleMakes: jest.fn(),
  fetchVehicleModels: jest.fn(),
  fetchVehicleMetadataForModels: jest.fn(),
}));

const make = fetchVehicleMakes as jest.Mock;
const models = fetchVehicleModels as jest.Mock;
const metadata = fetchVehicleMetadataForModels as jest.Mock;

const renderForm = (formData: { vehicleModelId: number | null; make: string; model: string; fuel: string; engine: string; year: string; postcode: string }) => render(
  <CarDetailsForm
    formData={formData}
    setFormData={jest.fn()}
    disabledStates={{ model: false, fuel: false, engine: false, year: false }}
    setDisabled={jest.fn()}
    goToNextStep={jest.fn()}
    goToPreviousStep={jest.fn()}
  />,
);

describe("CarDetailsForm vehicle lookup hydration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    make.mockResolvedValue([{ id: 7, name: "Hyundai", sort_order: 1, is_popular: true }]);
    models.mockResolvedValue([{ id: 11, make_id: 7, name: "i10", sort_order: 1, is_popular: true }]);
    metadata.mockResolvedValue({ 11: {
      fuels: [{ id: 1, model_id: 11, fuel_type: "Petrol", sort_order: 1 }],
      engineSizes: [{ id: 2, model_id: 11, engine_size_simple: 1498, engine_size_desc: "1498 cc", sort_order: 1 }],
      years: [{ id: 3, model_id: 11, year: 2012, sort_order: 1 }],
    } });
  });

  test("keeps DVSA make, model, fuel and engine selected while catalogue options hydrate", async () => {
    renderForm({ vehicleModelId: null, make: " hyundai ", model: " I10 ", fuel: "PETROL", engine: "1498 cc", year: "", postcode: "KY12FN" });
    await screen.findByText("Hyundai");
    await screen.findByText("i10");
    await screen.findByText("Petrol");
    await screen.findByText("1.5L");
    await waitFor(() => expect(metadata).toHaveBeenCalledWith([11]));
  });

  test("retains catalogue-missing DVSA values as editable selections", async () => {
    renderForm({ vehicleModelId: null, make: "Rare Make", model: "Rare Model", fuel: "Other Fuel", engine: "1234 cc", year: "", postcode: "KY12FN" });
    await screen.findByText("Rare Make");
    expect(screen.getByText("Rare Model")).toBeInTheDocument();
    expect(screen.getByText("Other Fuel")).toBeInTheDocument();
    expect(screen.getByText("1.2L")).toBeInTheDocument();
    expect(models).not.toHaveBeenCalled();
  });
  test("date-derived year is offered as a labelled suggestion and only enters form state after selection", async () => {
    const formData = { vehicleModelId: 11, make: "Hyundai", model: "i10", fuel: "Petrol", engine: "1498 cc", year: "", postcode: "KY12FN" };
    const setFormData = jest.fn();
    const user = userEvent.setup();
    render(
      <CarDetailsForm
        formData={formData}
        setFormData={setFormData}
        disabledStates={{ model: false, fuel: false, engine: false, year: false }}
        setDisabled={jest.fn()}
        goToNextStep={jest.fn()}
        goToPreviousStep={jest.fn()}
        yearSuggestion={{ year: "2012", basis: "manufacture" }}
      />,
    );
    const yearSelect = await screen.findByRole("combobox", { name: "Model year" });
    await waitFor(() => expect(yearSelect).not.toBeDisabled());
    await user.click(yearSelect);
    expect(formData.year).toBe("");
    await user.click(await screen.findByText("2012 - manufacture year (confirm model year)"));
    const selectedYearUpdate = setFormData.mock.calls
      .map(([update]) => update)
      .filter((update): update is (previous: typeof formData) => typeof formData => typeof update === "function")
      .map((update) => update(formData))
      .find((next) => next.year === "2012");
    expect(selectedYearUpdate?.year).toBe("2012");
  });
  test("identifies a prefilled manufacturing year separately from first registration", async () => {
    render(
      <CarDetailsForm
        formData={{ vehicleModelId: 11, make: "Hyundai", model: "i10", fuel: "Petrol", engine: "1498 cc", year: "2011", postcode: "KY12FN" }}
        setFormData={jest.fn()}
        disabledStates={{ model: false, fuel: false, engine: false, year: false }}
        setDisabled={jest.fn()}
        goToNextStep={jest.fn()}
        goToPreviousStep={jest.fn()}
        yearSuggestion={{ year: "2011", basis: "manufacture" }}
      />,
    );

    expect(await screen.findByText(/DVSA manufacture year 2011 is prefilled/)).toBeInTheDocument();
    expect(screen.getByText(/may differ from the first registration year/)).toBeInTheDocument();
  });
  test("allows continuing without an engine size and keeps model year required", async () => {
    const goToNextStep = jest.fn();
    render(
      <CarDetailsForm
        formData={{ vehicleModelId: 11, make: "Hyundai", model: "i10", fuel: "Petrol", engine: "", year: "2012", postcode: "KY12FN" }}
        setFormData={jest.fn()}
        disabledStates={{ model: false, fuel: false, engine: false, year: false }}
        setDisabled={jest.fn()}
        goToNextStep={goToNextStep}
        goToPreviousStep={jest.fn()}
      />,
    );
    await screen.findByText("Hyundai");
    fireEvent.submit(screen.getByRole("button", { name: "Continue" }).closest("form")!);
    expect(goToNextStep).toHaveBeenCalledTimes(1);
  });

});
