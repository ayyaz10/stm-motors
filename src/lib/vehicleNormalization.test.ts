import {
  findCatalogueFuel,
  findCatalogueMake,
  findCatalogueModel,
  formatFuelLabel,
  formatEngineOptionLabel,
  formatEngineOptionLabels,
  formatEngineSizeLitres,
  isPureElectricFuel,
} from "./vehicleNormalization";
import type { VehicleMakeRecord, VehicleModelEngineSizeRecord, VehicleModelFuelRecord, VehicleModelRecord } from "./vehicles";

const make = (name: string, id = 1): VehicleMakeRecord => ({ id, name, sort_order: 1, is_popular: true });
const model = (name: string, id: number, makeId = 1): VehicleModelRecord => ({ id, make_id: makeId, name, sort_order: 1, is_popular: true });
const fuel = (fuel_type: string, id: number): VehicleModelFuelRecord => ({ id, model_id: 1, fuel_type, sort_order: 1 });
const engine = (engine_size_simple: number, engine_size_desc: string, id = 1): VehicleModelEngineSizeRecord => ({ id, model_id: 1, engine_size_simple, engine_size_desc, sort_order: 1 });

describe("vehicle catalogue matching", () => {
  test("matches make case insensitively and normalises model whitespace and punctuation", () => {
    expect(findCatalogueMake("  HYUNDAI ", [make("Hyundai")])?.id).toBe(1);
    expect(findCatalogueModel("Hyundai", "  i-10  ", [model("HYUNDAI I10", 11)])?.id).toBe(11);
  });

  test("removes a repeated manufacturer prefix only within that make", () => {
    expect(findCatalogueModel("Hyundai", "HYUNDAI I10", [model("I10", 11)])?.id).toBe(11);
    expect(findCatalogueModel("Kia", "HYUNDAI I10", [model("I10", 11)])).toBeNull();
  });

  test("uses explicit scoped aliases and does not confuse similar model names", () => {
    expect(findCatalogueModel("Hyundai", "I 20", [model("i20", 12)])?.id).toBe(12);
    expect(findCatalogueModel("Volkswagen", "VW Golf", [model("Golf Plus", 1), model("Golf", 2)])?.id).toBe(2);
    expect(findCatalogueModel("Nissan", "X-Trail", [model("Qashqai", 3)])).toBeNull();
    expect(findCatalogueModel("Hyundai", "I10", [model("i10", 11), model("i20", 12)])?.id).toBe(11);
  });

  test("prefers a valid catalogue id and retains unknown model values as unresolved", () => {
    expect(findCatalogueModel("Hyundai", "Unknown", [model("i10", 11)], 11)?.id).toBe(11);
    expect(findCatalogueModel("Hyundai", "Unknown", [model("i10", 11)])).toBeNull();
  });

  test("maps petrol and diesel while keeping hybrid types distinct", () => {
    const fuels = [fuel("PETROL", 1), fuel("DIESEL", 2), fuel("PETROL HYBRID", 3), fuel("PLUG-IN HYBRID", 4), fuel("ELECTRIC", 5), fuel("Hybrid Electric (Clean)", 6)];
    expect(findCatalogueFuel("Petrol", fuels)?.id).toBe(1);
    expect(findCatalogueFuel("DIESEL", fuels)?.id).toBe(2);
    expect(formatFuelLabel("PETROL")).toBe("Petrol");
    expect(formatFuelLabel("DIESEL")).toBe("Diesel");
    expect(formatFuelLabel("ELECTRIC")).toBe("Electric");
    expect(findCatalogueFuel("Petrol Hybrid", fuels)?.id).toBe(3);
    expect(findCatalogueFuel("Plug-in Hybrid", fuels)?.id).toBe(4);
    expect(findCatalogueFuel("Hybrid", fuels)?.id).toBe(6);
    expect(findCatalogueFuel("Hybrid Electric (Clean)", fuels)?.id).toBe(6);
    expect(formatFuelLabel("Hybrid Electric (Clean)")).toBe("Hybrid");
    expect(isPureElectricFuel("Electric")).toBe(true);
    expect(isPureElectricFuel("Petrol Plug-in Hybrid")).toBe(false);
    expect(isPureElectricFuel("Electric Diesel")).toBe(false);
    expect(isPureElectricFuel("Hybrid Electric (Clean)")).toBe(false);
  });
});

describe("engine size presentation", () => {
  test.each([[998, "1.0L"], [1197, "1.2L"], [1498, "1.5L"], [1598, "1.6L"], [1998, "2.0L"]])(
    "formats %i cc as %s without changing the source record",
    (cc, expected) => {
      const record = engine(Number(cc), `${cc} cc`);
      expect(formatEngineSizeLitres(Number(cc))).toBe(expected);
      expect(formatEngineOptionLabel(record)).toBe(expected);
      expect(record.engine_size_simple).toBe(cc);
      expect(record.id).toBe(1);
    },
  );

  test("formats catalogue ranges, disambiguates duplicate litre labels, and leaves missing CC labels intact", () => {
    expect(formatEngineOptionLabel(engine(1000, "901cc to 1000cc"))).toBe("1.0L");
    expect(formatEngineOptionLabels([engine(998, "998 cc", 1), engine(1000, "901cc to 1000cc", 2)])).toEqual(["1.0L (998 cc)", "1.0L (901cc to 1000cc)"]);
    expect(formatEngineOptionLabel(engine(0, "Unknown displacement"))).toBe("Unknown displacement");
  });
});
