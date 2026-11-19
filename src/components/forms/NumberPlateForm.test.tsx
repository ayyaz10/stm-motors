import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import NumberPlateForm from "./NumberPlateForm";
import type { DvsaVehicle } from "../../lib/dvsaMot";
import { lookupDvsaVehicle } from "../../lib/dvsaLookup";

jest.mock("../../lib/dvsaMot", () => ({
  isValidUkRegistration: (value: string) => /^[A-Z]{2}\d{2}[A-Z]{3}$/i.test(value.replace(/\s/g, "")),
  normalizeUkRegistration: (value: string) => value.replace(/\s/g, "").toUpperCase(),
}));
jest.mock("../../lib/dvsaLookup", () => ({ lookupDvsaVehicle: jest.fn() }));
const vehicle: DvsaVehicle = { registration: "AB12CDE", make: "Ford", model: "Focus", fuelType: "Petrol", engineSizeCc: 1498, primaryColour: "Blue", registrationDate: "2012-04-05", firstUsedDate: null, manufactureDate: null };
function setup(autoLookupRequestId?: string) {
  const callbacks = { goToNextStep: jest.fn(), goToPreviousStep: jest.fn(), onVehicleFound: jest.fn(), onVehicleLookupCleared: jest.fn(), onCompleteManually: jest.fn() };
  function Harness() {
    const [formData, setFormData] = useState({ registration: "", postcode: "" });
    const [verifiedVehicle, setVerifiedVehicle] = useState<DvsaVehicle | null>(null);
    return <NumberPlateForm formData={formData} setFormData={setFormData} verifiedVehicle={verifiedVehicle} autoLookupRequestId={autoLookupRequestId} {...callbacks} onVehicleFound={(value) => { callbacks.onVehicleFound(value); setVerifiedVehicle(value); }} onVehicleLookupCleared={() => { callbacks.onVehicleLookupCleared(); setVerifiedVehicle(null); }} />;
  }
  render(<Harness />);
  return callbacks;
}
function enterRegistration() {
  fireEvent.change(screen.getByLabelText("Registration number"), { target: { name: "registration", value: "AB12 CDE" } });
  fireEvent.change(screen.getByLabelText("Postcode"), { target: { name: "postcode", value: "SW1A 1AA" } });
}
describe("number plate lookup form", () => {
  beforeEach(() => jest.clearAllMocks());
  test("identifies the vehicle, then continues after customer confirmation", async () => {
    (lookupDvsaVehicle as jest.Mock).mockResolvedValue(vehicle);
    const callbacks = setup(); enterRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Look up vehicle" }));
    expect(await screen.findByText("Vehicle identified")).toBeInTheDocument();
    expect(screen.getByText("Ford Focus")).toBeInTheDocument();
    expect(screen.getByLabelText("Registration AB12CDE")).toBeInTheDocument();
    expect(screen.getByText("Petrol")).toBeInTheDocument();
    expect(screen.getByText("Blue")).toBeInTheDocument();
    expect(screen.queryByText("Engine")).not.toBeInTheDocument();
    expect(screen.queryByText("Registered")).not.toBeInTheDocument();
    expect(callbacks.onVehicleFound).toHaveBeenCalledWith(vehicle);
    expect(callbacks.goToNextStep).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Edit vehicle details" }));
    expect(callbacks.onCompleteManually).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(callbacks.goToNextStep).toHaveBeenCalledTimes(1);
  });
  test("clears the identified vehicle when the registration changes", async () => {
    (lookupDvsaVehicle as jest.Mock).mockResolvedValue(vehicle);
    const callbacks = setup(); enterRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Look up vehicle" }));
    expect(await screen.findByText("Vehicle identified")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Registration number"), { target: { name: "registration", value: "CD34 EFG" } });
    expect(screen.queryByText("Vehicle identified")).not.toBeInTheDocument();
    expect(callbacks.onVehicleLookupCleared).toHaveBeenCalled();
  });
  test("shows provider errors and leaves the booking controls usable", async () => {
    (lookupDvsaVehicle as jest.Mock).mockRejectedValue(new Error("We couldn't find your vehicle. Check the registration or enter your vehicle details manually."));
    const callbacks = setup(); enterRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Look up vehicle" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find your vehicle");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(callbacks.goToPreviousStep).toHaveBeenCalled();
  });
  test("starts one lookup automatically for a homepage handoff and waits for confirmation", async () => {
    (lookupDvsaVehicle as jest.Mock).mockResolvedValue(vehicle);
    const callbacks = setup("homepage-quote-1");
    enterRegistration();

    expect(await screen.findByText("Vehicle identified")).toBeInTheDocument();
    expect(lookupDvsaVehicle).toHaveBeenCalledTimes(1);
    expect(lookupDvsaVehicle).toHaveBeenCalledWith("AB12CDE");
    expect(callbacks.goToNextStep).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });
  test("allows retry after an automatic lookup failure", async () => {
    (lookupDvsaVehicle as jest.Mock)
      .mockRejectedValueOnce(new Error("We couldn't find your vehicle. Check the registration or enter your vehicle details manually."))
      .mockResolvedValueOnce(vehicle);
    setup("homepage-quote-retry");
    enterRegistration();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find your vehicle");
    expect(screen.getByLabelText("Registration number")).toHaveValue("AB12 CDE");
    expect(screen.getByLabelText("Postcode")).toHaveValue("SW1A 1AA");
    fireEvent.click(screen.getByRole("button", { name: "Look up vehicle" }));

    expect(await screen.findByText("Vehicle identified")).toBeInTheDocument();
    expect(lookupDvsaVehicle).toHaveBeenCalledTimes(2);
  });
  test("ignores an automatic lookup result after the registration changes", async () => {
    let resolveLookup!: (value: DvsaVehicle) => void;
    (lookupDvsaVehicle as jest.Mock).mockImplementation(() => new Promise<DvsaVehicle>((resolve) => { resolveLookup = resolve; }));
    const callbacks = setup("homepage-quote-stale");
    enterRegistration();
    expect(lookupDvsaVehicle).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Registration number"), { target: { name: "registration", value: "CD34 EFG" } });
    await act(async () => { resolveLookup(vehicle); });

    expect(screen.queryByText("Vehicle identified")).not.toBeInTheDocument();
    expect(callbacks.onVehicleFound).not.toHaveBeenCalled();
  });
  test("ignores a late response after the customer changes registration", async () => {
    let resolveLookup!: (value: DvsaVehicle) => void;
    (lookupDvsaVehicle as jest.Mock).mockImplementation(() => new Promise<DvsaVehicle>((resolve) => { resolveLookup = resolve; }));
    const callbacks = setup();
    enterRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Look up vehicle" }));
    expect(screen.getByRole("button", { name: "Looking up vehicle..." })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Registration number"), { target: { name: "registration", value: "CD34 EFG" } });
    await act(async () => { resolveLookup(vehicle); });
    expect(screen.queryByText("Vehicle identified")).not.toBeInTheDocument();
    expect(callbacks.onVehicleFound).not.toHaveBeenCalled();
  });});
