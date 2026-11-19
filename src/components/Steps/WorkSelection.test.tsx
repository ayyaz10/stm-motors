import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { VehiclePricingLoadState } from "../../lib/useVehicleServicePricing";
import WorkSelection from "./WorkSelection";

const vehiclePricingState: VehiclePricingLoadState = {
  status: "success",
  error: null,
  pricing: {
    mappingReason: "small_model_rule",
    vehicleCategory: "small",
    vehicleModelId: 774,
    pricesByServiceId: {
      "brake-pads-front-all": {
        price: 87,
        pricingType: "estimated",
        serviceId: "brake-pads-front-all",
      },
    },
  },
};

function WorkSelectionHarness({
  initialSelectedWorks = [],
  pricingState = vehiclePricingState,
  registration = '',
  preferredServiceCategoryId,
  onGoToVehicleStep = jest.fn(),
}: {
  initialSelectedWorks?: string[];
  pricingState?: VehiclePricingLoadState;
  registration?: string;
  preferredServiceCategoryId?: string;
  onGoToVehicleStep?: () => void;
}) {
  const [selectedWorks, setSelectedWorks] = useState<string[]>(
    initialSelectedWorks,
  );

  return (
    <WorkSelection
      formPlateData={{ registration, postcode: "" }}
      formDetailsData={{
        vehicleModelId: 774,
        make: "Ford",
        model: "FORD FIESTA",
        fuel: "PETROL",
        engine: "1201cc to 1300cc",
        year: "2020",
        postcode: "SW1A 1AA",
      }}
      vehiclePricingState={pricingState}
      selectedWorks={selectedWorks}
      setSelectedWorks={setSelectedWorks}
      preferredServiceCategoryId={preferredServiceCategoryId}
      goToNextStep={jest.fn()}
      goToPreviousStep={jest.fn()}
      goToVehicleStep={onGoToVehicleStep}
    />
  );
}

describe("booking work selection pricing", () => {
  test("adds a selected service and its vehicle price immediately", async () => {
    const user = userEvent.setup();
    render(<WorkSelectionHarness />);

    expect(screen.queryByText("Update selected services")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        (content) => content.length === 3 && content.endsWith("87"),
      ),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", {
        name: /Brake pads replacement - front/i,
      }),
    );

    expect(screen.getByRole("heading", { name: "£87" })).toBeInTheDocument();
    expect(
      screen.getByText(
        /Includes estimated parts, labour and mobile mechanic visit\. Final price is confirmed after we verify your vehicle and required parts\. In most cases, the price stays the same\./i,
      ),
    ).toBeInTheDocument();
  });


  test("shows only available vehicle summary details and offers a change action", async () => {
    const user = userEvent.setup();
    const onGoToVehicleStep = jest.fn();
    render(<WorkSelectionHarness onGoToVehicleStep={onGoToVehicleStep} />);

    expect(screen.getByText("Ford FORD FIESTA")).toBeInTheDocument();
    expect(screen.getByText("Year 2020 | PETROL")).toBeInTheDocument();
    expect(screen.queryByText(/to be confirmed/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change vehicle" }));
    expect(onGoToVehicleStep).toHaveBeenCalledTimes(1);
  });
  test("includes registration in the summary for the number plate method", () => {
    render(<WorkSelectionHarness registration="AB12CDE" />);
    expect(screen.getByText("Registration AB12CDE | Year 2020 | PETROL")).toBeInTheDocument();
  });
  test("carries the homepage service category into service selection for review", () => {
    render(<WorkSelectionHarness preferredServiceCategoryId="brake-services" />);
    expect(screen.getByText("Selected on the homepage. Choose the service you need from this category.")).toBeInTheDocument();
  });
  test("shows the from-price disclaimer for variable repair pricing", () => {
    const fromPricingState: VehiclePricingLoadState = {
      status: "success",
      error: null,
      pricing: {
        mappingReason: "suv_body_type",
        vehicleCategory: "suv_premium",
        vehicleModelId: 774,
        pricesByServiceId: {
          "suspension-repairs": {
            price: 272,
            pricingType: "from",
            serviceId: "suspension-repairs",
          },
        },
      },
    };

    render(
      <WorkSelectionHarness
        initialSelectedWorks={["suspension-repairs"]}
        pricingState={fromPricingState}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "From £272" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Starting price includes estimated parts, labour and mobile mechanic visit\. The final price depends on the exact fault, parts required and vehicle specification\. We will confirm the final price before any work begins\./i,
      ),
    ).toBeInTheDocument();
  });
});
