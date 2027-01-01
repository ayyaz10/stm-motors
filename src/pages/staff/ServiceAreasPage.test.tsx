import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  checkServiceAreaPrivately,
  listServiceAreaRules,
  saveServiceAreaRule,
  type ServiceAreaRule,
} from "../../lib/serviceAreas";
import ServiceAreasPage from "./ServiceAreasPage";

jest.mock("../../lib/serviceAreas", () => ({
  checkServiceAreaPrivately: jest.fn(),
  listServiceAreaRules: jest.fn(),
  saveServiceAreaRule: jest.fn(),
}));

const listRules = jest.mocked(listServiceAreaRules);
const saveRule = jest.mocked(saveServiceAreaRule);
const checkPostcode = jest.mocked(checkServiceAreaPrivately);

const rule: ServiceAreaRule = {
  id: "rule-1",
  name: "Kirkcaldy",
  effect: "allow",
  rule_type: "sector",
  rule_value: "KY1 1",
  enabled: true,
  priority: 0,
  notes: "Confirmed core sector",
  created_at: "2026-12-31T00:00:00Z",
  updated_at: "2026-12-31T00:00:00Z",
};

describe("Admin service-area management", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listRules.mockResolvedValue([rule]);
    saveRule.mockResolvedValue(undefined);
  });

  it("adds an enabled postcode sector rule", async () => {
    render(<ServiceAreasPage />);
    await screen.findAllByText("Kirkcaldy");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Thornton" } });
    fireEvent.change(screen.getByLabelText("Rule type"), { target: { value: "sector" } });
    fireEvent.change(screen.getByLabelText("Postcode rule"), { target: { value: "KY1 4" } });
    fireEvent.click(screen.getByLabelText("Enabled"));
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));

    await waitFor(() => expect(saveRule).toHaveBeenCalledWith({
      name: "Thornton",
      effect: "allow",
      rule_type: "sector",
      rule_value: "KY1 4",
      enabled: true,
      priority: 0,
      notes: "",
    }, undefined));
  });

  it("edits a rule and can disable it", async () => {
    render(<ServiceAreasPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Postcode rule"), { target: { value: "KY1 2" } });
    fireEvent.click(screen.getByLabelText("Enabled"));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(saveRule).toHaveBeenCalledWith({
      name: "Kirkcaldy",
      effect: "allow",
      rule_type: "sector",
      rule_value: "KY1 2",
      enabled: false,
      priority: 0,
      notes: "Confirmed core sector",
    }, "rule-1"));
  });

  it("uses the private postcode checker and shows the matched rule", async () => {
    checkPostcode.mockResolvedValue({
      serviceable: true,
      valid: true,
      rule: { id: rule.id, name: rule.name, effect: rule.effect, rule_type: rule.rule_type, rule_value: rule.rule_value, enabled: true },
    });
    render(<ServiceAreasPage />);
    fireEvent.change(await screen.findByLabelText("Enter postcode"), { target: { value: "ky11aa" } });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText("Covered")).toBeInTheDocument();
    expect(screen.getByText(/Matched: Kirkcaldy/)).toBeInTheDocument();
    expect(checkPostcode).toHaveBeenCalledWith("ky11aa");
  });
});
