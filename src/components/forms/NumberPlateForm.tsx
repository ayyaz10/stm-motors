import { useCallback, useEffect, useRef, useState } from "react";
import { formatPostcode, validatePostcode } from "../../utils/postcode";
import {
  isValidUkRegistration,
  normalizeUkRegistration,
  type DvsaVehicle,
} from "../../lib/dvsaMot";
import { lookupDvsaVehicle } from "../../lib/dvsaLookup";

interface NumberPlateFormProps {
  formData: { registration: string; postcode: string };
  setFormData: React.Dispatch<React.SetStateAction<{ registration: string; postcode: string }>>;
  goToNextStep: () => void;
  goToPreviousStep: () => void;
  verifiedVehicle: DvsaVehicle | null;
  onVehicleFound: (vehicle: DvsaVehicle) => void;
  onVehicleLookupCleared: () => void;
  onCompleteManually: () => void;
  autoLookupRequestId?: string | null;
}

const registrationErrorId = "registration-error";
const postcodeErrorId = "plate-postcode-error";
const lookupFailureMessage = "Vehicle lookup is temporarily unavailable. Please try again or enter your details manually.";

function NumberPlateForm({
  formData,
  setFormData,
  goToNextStep,
  goToPreviousStep,
  onVehicleFound,
  verifiedVehicle,
  onVehicleLookupCleared,
  onCompleteManually,
  autoLookupRequestId = null,
}: NumberPlateFormProps) {
  const [errors, setErrors] = useState({ registration: "", postcode: "" });
  const [touched, setTouched] = useState({ registration: false, postcode: false });
  const [lookupError, setLookupError] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const lookupRequestIdRef = useRef(0);
  const lookupInFlightRef = useRef(false);
  const autoLookupStartedRef = useRef<string | null>(null);

  const validateField = (name: string, value: string) => {
    if (name === "registration") {
      if (!value.trim()) return "Registration number is required.";
      if (!isValidUkRegistration(value)) return "Enter a valid UK registration number.";
      return "";
    }
    if (name === "postcode") {
      if (!validatePostcode(value)) return "Enter a full UK postcode, for example EH12 5EY.";
      return "";
    }
    return "";
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    if (name === "registration" && normalizeUkRegistration(value) !== normalizeUkRegistration(formData.registration)) {
      lookupRequestIdRef.current += 1;
      lookupInFlightRef.current = false;
      setLookupLoading(false);
      setLookupError("");
      onVehicleLookupCleared();
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (touched[name as keyof typeof touched]) {
      setErrors((prev) => ({ ...prev, [name]: validateField(name, value) }));
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const finalValue = name === "postcode" && validatePostcode(value)
      ? formatPostcode(value)
      : value;
    if (name === "postcode") {
      setFormData((prev) => ({ ...prev, postcode: finalValue }));
    }
    setErrors((prev) => ({ ...prev, [name]: validateField(name, finalValue) }));
  };

  const isFormValid = () =>
    isValidUkRegistration(formData.registration) &&
    formData.postcode.trim() !== "" && validatePostcode(formData.postcode);

  const runVehicleLookup = useCallback(async (registrationValue: string) => {
    if (lookupInFlightRef.current) return;
    lookupInFlightRef.current = true;
    const requestId = ++lookupRequestIdRef.current;
    setLookupLoading(true);
    setLookupError("");
    try {
      const vehicle = await lookupDvsaVehicle(normalizeUkRegistration(registrationValue));
      if (requestId !== lookupRequestIdRef.current) return;
      onVehicleFound(vehicle);
    } catch (error) {
      if (requestId !== lookupRequestIdRef.current) return;
      setLookupError(error instanceof Error ? error.message : lookupFailureMessage);
    } finally {
      if (requestId === lookupRequestIdRef.current) {
        lookupInFlightRef.current = false;
        setLookupLoading(false);
      }
    }
  }, [onVehicleFound]);

  useEffect(() => {
    if (
      !autoLookupRequestId ||
      autoLookupStartedRef.current === autoLookupRequestId ||
      !isValidUkRegistration(formData.registration) ||
      !formData.postcode.trim() ||
      !validatePostcode(formData.postcode)
    ) {
      return;
    }

    autoLookupStartedRef.current = autoLookupRequestId;
    void runVehicleLookup(formData.registration);
  }, [autoLookupRequestId, formData.postcode, formData.registration, runVehicleLookup]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors = {
      registration: validateField("registration", formData.registration),
      postcode: validateField("postcode", formData.postcode),
    };
    setTouched({ registration: true, postcode: true });
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const registration = normalizeUkRegistration(formData.registration);
    if (verifiedVehicle?.registration === registration) {
      goToNextStep();
      return;
    }

    await runVehicleLookup(registration);
  };

  const showOptionalVehicleFieldsMissing = Boolean(
    verifiedVehicle && (!verifiedVehicle.make || !verifiedVehicle.model || !verifiedVehicle.fuelType),
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-2">
        <label className="public-label" htmlFor="registration">Registration number</label>
        <input
          id="registration"
          className="public-input"
          type="text"
          name="registration"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={10}
          placeholder="AB12 CDE"
          value={formData.registration}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-invalid={Boolean(touched.registration && errors.registration)}
          aria-describedby={touched.registration && errors.registration ? registrationErrorId : undefined}
        />
        <p className="text-sm text-[var(--public-muted)]">Enter the registration you want us to use for your booking.</p>
        {touched.registration && errors.registration ? <p id={registrationErrorId} className="public-field-error">{errors.registration}</p> : null}
      </div>

      <div className="space-y-2">
        <label className="public-label" htmlFor="plate-postcode">Postcode</label>
        <input
          id="plate-postcode"
          className="public-input"
          type="text"
          name="postcode"
          inputMode="text"
          autoComplete="postal-code"
          placeholder="SW1A 1AA"
          value={formData.postcode}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-invalid={Boolean(touched.postcode && errors.postcode)}
          aria-describedby={touched.postcode && errors.postcode ? postcodeErrorId : undefined}
        />
        <p className="text-sm text-[var(--public-muted)]">We use your postcode to confirm local availability and pricing.</p>
        {touched.postcode && errors.postcode ? <p id={postcodeErrorId} className="public-field-error">{errors.postcode}</p> : null}
      </div>

      {lookupError ? <div className="public-error-banner" role="alert">{lookupError}</div> : null}

      {verifiedVehicle ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5" aria-live="polite" aria-label="Vehicle found">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-800">Vehicle identified</p>
              <h3 className="mt-1 break-words text-xl font-bold text-slate-950">
                {[verifiedVehicle.make, verifiedVehicle.model].filter(Boolean).join(" ") || "Vehicle details"}
              </h3>
            </div>
            <span className="shrink-0 rounded-md border border-slate-300 bg-[#f4c542] px-3 py-1.5 text-sm font-bold tracking-widest text-slate-950" aria-label={`Registration ${verifiedVehicle.registration}`}>
              {verifiedVehicle.registration}
            </span>
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
            {verifiedVehicle.fuelType ? <div><dt className="text-slate-500">Fuel</dt><dd className="font-medium text-slate-900">{verifiedVehicle.fuelType}</dd></div> : null}
            {verifiedVehicle.primaryColour ? <div><dt className="text-slate-500">Colour</dt><dd className="font-medium text-slate-900">{verifiedVehicle.primaryColour}</dd></div> : null}
          </dl>
          {showOptionalVehicleFieldsMissing ? <p className="mt-4 text-sm text-slate-700">Some vehicle details weren&apos;t available. Please complete the missing fields.</p> : null}
          <button type="button" onClick={onCompleteManually} className="mt-4 text-sm font-semibold text-[#1c69d4] underline underline-offset-2">Edit vehicle details</button>
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={goToPreviousStep} className="public-btn-secondary w-full">Previous</button>
        <button className="public-btn-primary w-full" type="submit" disabled={!isFormValid() || lookupLoading}>
          {lookupLoading ? "Looking up vehicle..." : verifiedVehicle?.registration === normalizeUkRegistration(formData.registration) ? "Continue" : "Look up vehicle"}
        </button>
      </div>
    </form>
  );
}

export default NumberPlateForm;





