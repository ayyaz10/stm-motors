import { useEffect, useMemo, useState } from "react";
import Select, {
  type SingleValue,
  type StylesConfig,
} from "react-select";
import CreatableSelect from "react-select/creatable";
import { findCatalogueFuel, findCatalogueMake, findCatalogueModel, formatDvsaEngineLabel, formatEngineOptionLabels, isPureElectricFuel, normalizeVehicleText } from "../../lib/vehicleNormalization";
import {
  fetchVehicleMakes,
  fetchVehicleMetadataForModels,
  fetchVehicleModels,
  type VehicleMakeRecord,
  type VehicleModelMetadata,
  type VehicleModelRecord,
} from "../../lib/vehicles";
import type { DvsaYearSuggestion } from "../../lib/dvsaMot";
import validatePostcode, { formatPostcode } from "../../utils/postcode";

interface CarDetailsFormData {
  vehicleModelId: number | null;
  make: string;
  model: string;
  fuel: string;
  engine: string;
  year: string;
  postcode: string;
}

type DisabledField = "model" | "fuel" | "engine" | "year";

interface CarDetailsFormProps {
  formData: CarDetailsFormData;
  setFormData: React.Dispatch<React.SetStateAction<CarDetailsFormData>>;
  disabledStates: Record<DisabledField, boolean>;
  setDisabled: (key: DisabledField, value: boolean) => void;
  goToNextStep: () => void;
  goToPreviousStep: () => void;
  yearSuggestion?: DvsaYearSuggestion | null;
  hasDvsaVehicle?: boolean;
}

interface SelectOption {
  value: string;
  label: string;
  recordId?: number;
}

const TOP_MAKES = [
  "Audi",
  "BMW",
  "Citroen",
  "Ford",
  "Honda",
  "Hyundai",
  "Kia",
  "Mercedes-Benz",
  "MINI",
  "Nissan",
  "Peugeot",
  "Renault",
  "Toyota",
  "Vauxhall",
  "Volkswagen",
  "Volvo",
];

const LEGACY_MAKES_CACHE_KEY = "vehicle_makes_cache_v1";
const LEGACY_MODELS_CACHE_PREFIX = "vehicle_models_cache_v1_";

const selectStyles: StylesConfig<SelectOption, false> = {
  control: (base, state) => ({
    ...base,
    minHeight: "56px",
    borderRadius: "1rem",
    borderColor: state.isFocused ? "#1c69d4" : "#e2e8f0",
    backgroundColor: "#f8fafc",
    boxShadow: state.isFocused ? "0 0 0 4px rgba(28,105,212,0.12)" : "none",
    paddingLeft: "0.2rem",
    "&:hover": {
      borderColor: "#1c69d4",
    },
  }),
  menu: (base) => ({
    ...base,
    zIndex: 30,
    borderRadius: "1rem",
    overflow: "hidden",
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    boxShadow: "0 16px 40px -18px rgba(15,23,42,0.16)",
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "#1c69d4"
      : state.isFocused
        ? "#eff6ff"
        : "#ffffff",
    color: state.isSelected ? "#ffffff" : "#0f172a",
    cursor: "pointer",
    paddingBlock: "0.85rem",
  }),
  placeholder: (base) => ({
    ...base,
    color: "#94a3b8",
  }),
  singleValue: (base) => ({
    ...base,
    color: "#0f172a",
  }),
  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: "#e2e8f0",
  }),
  dropdownIndicator: (base) => ({
    ...base,
    color: "#1c69d4",
    "&:hover": {
      color: "#1557b3",
    },
  }),
};

const clearLegacyVehicleCache = () => {
  try {
    localStorage.removeItem(LEGACY_MAKES_CACHE_KEY);

    const keysToRemove: string[] = [];

    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);

      if (key?.startsWith(LEGACY_MODELS_CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    console.warn("Failed to clear legacy vehicle cache:", error);
  }
};

function CarDetailsForm({
  formData,
  setFormData,
  disabledStates,
  setDisabled,
  goToNextStep,
  goToPreviousStep,
  yearSuggestion = null,
  hasDvsaVehicle = false,
}: CarDetailsFormProps) {
  const [postcodeError, setPostcodeError] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [makes, setMakes] = useState<VehicleMakeRecord[]>([]);
  const [models, setModels] = useState<VehicleModelRecord[]>([]);
  const [metadataByModelId, setMetadataByModelId] = useState<
    Record<number, VehicleModelMetadata>
  >({});
  const [makesLoading, setMakesLoading] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [hasLoadedMakes, setHasLoadedMakes] = useState(false);
  const [loadedModelsMakeId, setLoadedModelsMakeId] = useState<number | null>(
    null,
  );
  const [apiError, setApiError] = useState("");

  useEffect(() => {
    clearLegacyVehicleCache();
  }, []);

  useEffect(() => {
    let ignore = false;

    const loadMakes = async () => {
      try {
        setMakesLoading(true);
        setApiError("");

        const vehicleMakes = await fetchVehicleMakes();

        if (!ignore) {
          setMakes(vehicleMakes);

          if (!vehicleMakes.length) {
            setApiError(
              "Vehicle data is not available right now. Please try again shortly.",
            );
          }
        }
      } catch (error) {
        console.error("Failed to fetch makes:", error);

        if (!ignore) {
          setApiError(
            "Unable to load vehicle makes right now. Please try again shortly.",
          );
        }
      } finally {
        if (!ignore) {
          setMakesLoading(false);
          setHasLoadedMakes(true);
        }
      }
    };

    void loadMakes();

    return () => {
      ignore = true;
    };
  }, []);

  const selectedMake = findCatalogueMake(formData.make, makes);

  useEffect(() => {
    let ignore = false;

    const loadModels = async () => {
      if (!selectedMake) {
        setModels([]);
        setMetadataByModelId({});
        setLoadedModelsMakeId(null);
        return;
      }

      try {
        setModelsLoading(true);
        setLoadedModelsMakeId(null);
        setApiError("");

        const vehicleModels = await fetchVehicleModels(selectedMake.id);

        if (!ignore) {
          setModels(vehicleModels);
          setLoadedModelsMakeId(selectedMake.id);
        }
      } catch (error) {
        console.error("Failed to fetch models:", error);

        if (!ignore) {
          setModels([]);
          setMetadataByModelId({});
          setApiError(
            "Unable to load models for the selected make right now.",
          );
        }
      } finally {
        if (!ignore) {
          setModelsLoading(false);
        }
      }
    };

    void loadModels();

    return () => {
      ignore = true;
    };
  }, [selectedMake]);

  useEffect(() => {
    let ignore = false;

    const loadMetadata = async () => {
      if (!models.length) {
        setMetadataByModelId({});
        return;
      }

      try {
        setMetadataLoading(true);
        setApiError("");

        const metadata = await fetchVehicleMetadataForModels(
          models.map((model) => model.id),
        );

        if (!ignore) {
          setMetadataByModelId(metadata);
        }
      } catch (error) {
        console.error("Failed to fetch vehicle metadata:", error);

        if (!ignore) {
          setMetadataByModelId({});
          setApiError(
            "Unable to load fuel, engine, and year information right now.",
          );
        }
      } finally {
        if (!ignore) {
          setMetadataLoading(false);
        }
      }
    };

    void loadMetadata();

    return () => {
      ignore = true;
    };
  }, [models, selectedMake]);

  const makeOptions = useMemo<SelectOption[]>(() => {
    const top = makes
      .filter((make) => make.is_popular || TOP_MAKES.includes(make.name))
      .map((make) => ({
        value: make.name,
        label: make.name,
      }));

    const rest = makes
      .filter((make) => !make.is_popular && !TOP_MAKES.includes(make.name))
      .map((make) => ({
        value: make.name,
        label: make.name,
      }));

    const options: SelectOption[] = [...top, ...rest];
    if (formData.make && !options.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.make))) {
      options.unshift({ value: formData.make, label: formData.make });
    }
    return options;
  }, [formData.make, makes]);

  const matchedCatalogueModel = selectedMake && loadedModelsMakeId === selectedMake.id
    ? findCatalogueModel(selectedMake.name, formData.model, models, formData.vehicleModelId)
    : null;

  const modelOptions = useMemo<SelectOption[]>(
    () => {
      const options: SelectOption[] = models.map((model) => ({ value: model.name, label: model.name, recordId: model.id }));
      if (formData.model && !matchedCatalogueModel && !options.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.model))) {
        options.unshift({ value: formData.model, label: formData.model });
      }
      return options;
    },
    [formData.model, matchedCatalogueModel, models],
  );

  const selectedModel = matchedCatalogueModel;

  useEffect(() => {
    if (selectedModel && formData.vehicleModelId !== selectedModel.id) {
      setFormData((prev) => ({
        ...prev,
        vehicleModelId: selectedModel.id,
      }));
    }
  }, [formData.vehicleModelId, selectedModel, setFormData]);

  const selectedModelMetadata = selectedModel
    ? metadataByModelId[selectedModel.id]
    : null;

  const fallbackYearOptions = useMemo<SelectOption[]>(
    () =>
      Array.from({ length: 25 }, (_, index) => {
        const year = String(new Date().getFullYear() - index);

        return { value: year, label: year };
      }),
    [],
  );

  const fuelOptions = useMemo<SelectOption[]>(() => {
    const options = (selectedModelMetadata?.fuels || []).map((fuel) => ({ value: fuel.fuel_type, label: fuel.fuel_type }));
    const matchingFuel = selectedModelMetadata ? findCatalogueFuel(formData.fuel, selectedModelMetadata.fuels) : null;
    if (formData.fuel && !matchingFuel && !options.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.fuel))) {
      options.unshift({ value: formData.fuel, label: formData.fuel });
    }
    return options;
  }, [formData.fuel, selectedModelMetadata]);

  const engineOptions = useMemo<SelectOption[]>(() => {
    const engines = selectedModelMetadata?.engineSizes || [];
    const labels = formatEngineOptionLabels(engines);
    const options: SelectOption[] = engines.map((engineSize, index) => ({
      value: engineSize.engine_size_simple != null && engineSize.engine_size_simple > 0 ? `${engineSize.engine_size_simple} cc` : engineSize.engine_size_desc,
      label: labels[index],
      recordId: engineSize.id,
    }));
    if (formData.engine && !options.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.engine))) {
      const cc = formData.engine.match(/^\s*(\d+)\s*cc\s*$/i)?.[1];
      const label = cc ? formatDvsaEngineLabel(Number(cc)) : formData.engine;
      options.unshift({ value: formData.engine, label });
    }
    return options;
  }, [formData.engine, selectedModelMetadata]);

  const yearOptions = useMemo<SelectOption[]>(() => {
    const metadataYearOptions = (selectedModelMetadata?.years || []).map(
      (year) => ({
        value: String(year.year),
        label: String(year.year),
      }),
    );

    const options = metadataYearOptions.length ? metadataYearOptions : fallbackYearOptions;
    if (yearSuggestion && options.some((option) => option.value === yearSuggestion.year)) {
      const basis = yearSuggestion.basis === "manufacture"
        ? "manufacture year"
        : yearSuggestion.basis === "first-used"
          ? "first used year"
          : "registration year";
      const suggestion = options.find((option) => option.value === yearSuggestion.year)!;
      suggestion.label = `${yearSuggestion.year} - ${basis} (confirm model year)`;
    }
    if (formData.year && !options.some((option) => option.value === formData.year)) options.unshift({ value: formData.year, label: formData.year });
    return options;
  }, [fallbackYearOptions, formData.year, selectedModelMetadata, yearSuggestion]);

  useEffect(() => {
    if (hasLoadedMakes && formData.make && selectedMake && formData.make !== selectedMake.name) {
      setFormData((prev) => ({ ...prev, make: selectedMake.name }));
    }
    if (selectedMake && loadedModelsMakeId === selectedMake.id && selectedModel && formData.model !== selectedModel.name) {
      setFormData((prev) => ({ ...prev, model: selectedModel.name, vehicleModelId: selectedModel.id }));
    }
    if (selectedModelMetadata && formData.fuel) {
      const matchedFuel = findCatalogueFuel(formData.fuel, selectedModelMetadata.fuels);
      if (matchedFuel && formData.fuel !== matchedFuel.fuel_type) setFormData((prev) => ({ ...prev, fuel: matchedFuel.fuel_type }));
    }

    if (selectedModelMetadata && formData.year) {
      const matchedYear = selectedModelMetadata.years.find((item) => String(item.year) === formData.year);
      if (matchedYear && formData.year !== String(matchedYear.year)) setFormData((prev) => ({ ...prev, year: String(matchedYear.year) }));
    }
  }, [formData.fuel, formData.make, formData.model, formData.year, hasLoadedMakes, loadedModelsMakeId, selectedMake, selectedModel, selectedModelMetadata, setFormData]);

  useEffect(() => {
    setDisabled("model", !formData.make);
    setDisabled("fuel", !formData.model);
    setDisabled("engine", !formData.fuel || isPureElectricFuel(formData.fuel));
    setDisabled("year", !formData.fuel);
  }, [formData.fuel, formData.make, formData.model, setDisabled]);

  const validatePostcodeField = (postcode: string) => {
    if (!postcode.trim()) {
      setPostcodeError("Enter a full UK postcode, for example EH12 5EY.");
      return false;
    }

    if (!validatePostcode(postcode)) {
      setPostcodeError("Enter a full UK postcode, for example EH12 5EY.");
      return false;
    }

    setPostcodeError("");
    return true;
  };

  const handleMakeChange = (selectedOption: SingleValue<SelectOption>) => {
    const value = selectedOption?.value || "";

    setFormData((prev) => ({
      ...prev,
      vehicleModelId: null,
      make: value,
      model: "",
      fuel: "",
      engine: "",
      year: "",
    }));

    setModels([]);
    setMetadataByModelId({});
    setDisabled("model", !value);
    setDisabled("fuel", true);
    setDisabled("engine", true);
    setDisabled("year", true);
  };

  const handleModelChange = (selectedOption: SingleValue<SelectOption>) => {
    const value = selectedOption?.value || "";

    setFormData((prev) => ({
      ...prev,
      vehicleModelId: selectedOption?.recordId ?? null,
      model: value,
      fuel: "",
      engine: "",
      year: "",
    }));

    setDisabled("fuel", true);
    setDisabled("engine", true);
    setDisabled("year", true);
  };

  const handleFuelChange = (selectedOption: SingleValue<SelectOption>) => {
    const value = selectedOption?.value || "";
    const isElectric = isPureElectricFuel(value);

    setFormData((prev) => ({
      ...prev,
      fuel: value,
      engine: "",
      year: "",
    }));

    setDisabled("engine", !value || isElectric);
    setDisabled("year", !value);
  };

  const handleEngineChange = (selectedOption: SingleValue<SelectOption>) => {
    const value = selectedOption?.value || "";

    setFormData((prev) => ({
      ...prev,
      engine: value,
      year: "",
    }));

    setDisabled("year", !formData.fuel);
  };

  const handleYearChange = (selectedOption: SingleValue<SelectOption>) => {
    const value = selectedOption?.value || "";

    setFormData((prev) => ({
      ...prev,
      year: value,
    }));
  };

  const handlePostcodeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;

    setFormData((prev) => ({
      ...prev,
      postcode: value,
    }));

    if (touched.postcode) {
      validatePostcodeField(value);
    }
  };

  const handlePostcodeBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    const formatted = formatPostcode(event.target.value);

    setTouched((prev) => ({
      ...prev,
      postcode: true,
    }));

    setFormData((prev) => ({
      ...prev,
      postcode: formatted,
    }));

    validatePostcodeField(formatted);
  };

  const isFormValid = () => {
    const requiredFields: Array<keyof CarDetailsFormData> = [
      "make",
      "model",
      "fuel",
      "year",
      "postcode",
    ];
    const allFieldsFilled = requiredFields.every((field) => Boolean(formData[field]));
    const isPostcodeValid = validatePostcode(formData.postcode || "");

    return allFieldsFilled && isPostcodeValid;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    setTouched({
      make: true,
      model: true,
      fuel: true,
      engine: true,
      year: true,
      postcode: true,
    });

    const isPostcodeValid = validatePostcodeField(formData.postcode || "");

    const requiredFields: Array<keyof CarDetailsFormData> = [
      "make",
      "model",
      "fuel",
      "year",
    ];

    const allFieldsFilled = requiredFields.every((field) => Boolean(formData[field]));
    if (allFieldsFilled && isPostcodeValid) {
      goToNextStep();
    }
  };

  const selectFieldClassName = "text-[0.98rem]";

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {apiError ? (
        <div className="public-error-banner">
          {apiError}
        </div>
      ) : null}

      <div className="grid gap-4 sm:gap-5">
        <div className="space-y-2">
          <label className="public-label" htmlFor="make">
            Make
          </label>
          <CreatableSelect
            inputId="make"
            options={makeOptions}
            value={makeOptions.find((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.make)) || null}
            onChange={handleMakeChange}
            onCreateOption={(value) => handleMakeChange({ value, label: value })}
            formatCreateLabel={(value) => `Use ${value}`}
            isValidNewOption={(input) => Boolean(formData.make) && !makeOptions.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(input))}
            isLoading={makesLoading}
            isSearchable
            placeholder={makesLoading ? "Loading makes..." : "Select a make"}
            styles={selectStyles}
            className={selectFieldClassName}
            classNamePrefix="car-select"
            noOptionsMessage={() =>
              makes.length ? "No makes found" : "No makes available"
            }
          />
        </div>

        <div className="space-y-2">
          <label className="public-label" htmlFor="model">
            Model
          </label>
          <CreatableSelect
            inputId="model"
            options={modelOptions}
            value={modelOptions.find((option) => option.recordId === selectedModel?.id) || modelOptions.find((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.model)) || null}
            onChange={handleModelChange}
            onCreateOption={(value) => handleModelChange({ value, label: value })}
            formatCreateLabel={(value) => `Use ${value}`}
            isValidNewOption={(input) => Boolean(input.trim()) && !models.some((model) => findCatalogueModel(selectedMake?.name || "", input, [model])) && !modelOptions.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(input))}
            isLoading={modelsLoading}
            isSearchable
            isDisabled={disabledStates.model || modelsLoading || !formData.make}
            placeholder={
              modelsLoading
                ? "Loading models..."
                : !formData.make
                  ? "Select make first"
                  : "Select a model"
            }
            styles={selectStyles}
            className={selectFieldClassName}
            classNamePrefix="car-select"
            noOptionsMessage={() =>
              formData.make ? "No models found for this make" : "Select make first"
            }
          />
        </div>

        <div className="space-y-2">
          <label className="public-label" htmlFor="fuel">
            Fuel type
          </label>
          <CreatableSelect
            inputId="fuel"
            options={fuelOptions}
            value={fuelOptions.find((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.fuel)) || (selectedModelMetadata && (() => { const match = findCatalogueFuel(formData.fuel, selectedModelMetadata.fuels); return match ? fuelOptions.find((option) => option.value === match.fuel_type) || null : null; })()) || null}
            onChange={handleFuelChange}
            onCreateOption={(value) => handleFuelChange({ value, label: value })}
            formatCreateLabel={(value) => `Use ${value}`}
            isValidNewOption={(input) => Boolean(input.trim()) && !selectedModelMetadata?.fuels.some((fuel) => findCatalogueFuel(input, [fuel])) && !fuelOptions.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(input))}
            isLoading={metadataLoading}
            isSearchable
            isDisabled={
              disabledStates.fuel ||
              metadataLoading ||
              !formData.model
            }
            placeholder={
              !formData.model
                ? "Select model first"
                : metadataLoading
                  ? "Loading fuel types..."
                  : !fuelOptions.length
                    ? "Select or enter a fuel type"
                    : "Select a fuel type"
            }
            styles={selectStyles}
            className={selectFieldClassName}
            classNamePrefix="car-select"
            noOptionsMessage={() => "No fuel types found"}
          />
        </div>

        <div className="space-y-2">
          <label className="public-label" htmlFor="engine">
            Engine size
          </label>
          <CreatableSelect
            inputId="engine"
            options={engineOptions}
            value={
              engineOptions.find((option) => normalizeVehicleText(option.value) === normalizeVehicleText(formData.engine)) || null
            }
            onChange={handleEngineChange}
            onCreateOption={(value) => handleEngineChange({ value, label: value })}
            formatCreateLabel={(value) => `Use ${value}`}
            isValidNewOption={(input) => Boolean(input.trim()) && !engineOptions.some((option) => normalizeVehicleText(option.value) === normalizeVehicleText(input))}
            isLoading={metadataLoading}
            isSearchable
            isDisabled={
              disabledStates.engine ||
              metadataLoading ||
              !formData.fuel
            }
            placeholder={
              isPureElectricFuel(formData.fuel)
                ? "Not needed for electric vehicles"
                : metadataLoading
                  ? "Loading engine sizes..."
                  : !formData.fuel
                    ? "Select fuel type first"
                    : !engineOptions.length
                      ? "Optional: enter if known"
                      : "Select an engine size (optional)"
            }
            styles={selectStyles}
            className={selectFieldClassName}
            classNamePrefix="car-select"
            noOptionsMessage={() => "No engine sizes found"}
          />
        </div>

        <div className="space-y-2">
          <label className="public-label" htmlFor="year">
            Model year
          </label>
          {yearSuggestion?.basis === "manufacture" && formData.year === yearSuggestion.year ? (
            <p className="text-sm text-[var(--public-muted)]">
              DVSA manufacture year {yearSuggestion.year} is prefilled. It may differ from the first registration year; review or change the model year below.
            </p>
          ) : yearSuggestion ? (
            <p className="text-sm text-[var(--public-muted)]">
              DVSA {yearSuggestion.basis === "manufacture" ? "manufacture date" : yearSuggestion.basis === "first-used" ? "first-used date" : "registration date"} suggests {yearSuggestion.year}. {yearOptions.some((option) => option.value === yearSuggestion.year) ? "Choose it below to confirm the model year, or select a different year." : "That year is not listed for this catalogue model. Please choose the correct supported model year below."}
            </p>
          ) : hasDvsaVehicle ? (
            <p className="text-sm text-[var(--public-muted)]">
              DVSA did not provide a reliable date to suggest a year. Select the model year manually.
            </p>
          ) : null}
          <Select
            inputId="year"
            options={yearOptions}
            value={yearOptions.find((option) => option.value === formData.year) || null}
            onChange={handleYearChange}
            isLoading={metadataLoading}
            isSearchable
            isDisabled={
              disabledStates.year ||
              metadataLoading
            }
            placeholder={
              !formData.fuel
                ? "Select fuel type first"
                : metadataLoading
                  ? "Loading years..."
                  : "Select a year"
            }
            styles={selectStyles}
            className={selectFieldClassName}
            classNamePrefix="car-select"
            noOptionsMessage={() => "No years found"}
          />
        </div>

        <div className="space-y-2">
          <label className="public-label" htmlFor="manual-postcode">
            Postcode
          </label>
          <input
            id="manual-postcode"
            className="public-input"
            type="text"
            name="postcode"
            autoComplete="postal-code"
            placeholder="SW1A 1AA"
            value={formData.postcode || ""}
            onChange={handlePostcodeChange}
            onBlur={handlePostcodeBlur}
            aria-invalid={Boolean(touched.postcode && postcodeError)}
            aria-describedby={touched.postcode && postcodeError ? "manual-postcode-error" : undefined}
          />
          <p className="text-sm text-[var(--public-muted)]">
            We use this to confirm where the booking will take place.
          </p>
          {touched.postcode && postcodeError ? (
            <p id="manual-postcode-error" className="public-field-error">
              {postcodeError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={goToPreviousStep}
          className="public-btn-secondary w-full"
        >
          Previous
        </button>

        <button
          type="submit"
          className="public-btn-primary w-full"
          disabled={!isFormValid()}
        >
          Continue
        </button>
      </div>
    </form>
  );
}

export default CarDetailsForm;

