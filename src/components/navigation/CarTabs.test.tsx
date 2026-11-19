import { fireEvent, render, screen } from "@testing-library/react";
import CarTabs from "./CarTabs";

test("keeps the manual entry tab available alongside registration lookup", () => {
  const setActiveTab = jest.fn();
  render(<CarTabs activeTab="details" setActiveTab={setActiveTab} />);
  expect(screen.getByRole("tab", { name: "Manual vehicle details" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Number plate" }));
  expect(setActiveTab).toHaveBeenCalledWith("plate");
  fireEvent.click(screen.getByRole("tab", { name: "Manual vehicle details" }));
  expect(setActiveTab).toHaveBeenCalledWith("details");
});
