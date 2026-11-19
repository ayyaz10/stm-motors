import { ArrowRight, CarFront, MapPin } from "lucide-react";
import { useId, useState } from "react";
import {
  createHomepageQuoteHandoff,
  saveHomepageQuoteDraft,
} from "../../lib/homepageQuoteHandoff";
import { navigateTo } from "../../lib/navigation";
import { isValidUkRegistration, normalizeUkRegistration } from "../../lib/dvsaMot";
import { formatPostcode, validatePostcode } from "../../lib/ukPostcode";

const POSTCODE_ERROR = "Enter a full UK postcode, for example EH12 5EY.";

const validateRegistration = (value: string) => {
  if (!value.trim()) return "Vehicle registration is required.";
  if (!isValidUkRegistration(value)) return "Enter a valid UK registration number.";
  return "";
};

interface HeroQuickStartFormProps {
  postcode: string;
  registration: string;
  onPostcodeChange: (value: string) => void;
  onRegistrationChange: (value: string) => void;
}

function HeroQuickStartForm({
  postcode,
  registration,
  onPostcodeChange,
  onRegistrationChange,
}: HeroQuickStartFormProps) {
  const fieldIdPrefix = useId();
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [touched, setTouched] = useState({ registration: false, postcode: false });
  const registrationErrorId = `${fieldIdPrefix}-registration-error`;
  const postcodeErrorId = `${fieldIdPrefix}-postcode-error`;
  const registrationError = validateRegistration(registration);
  const postcodeValid = validatePostcode(postcode);
  const postcodeError = postcodeValid ? "" : POSTCODE_ERROR;
  const isFormValid = !registrationError && postcodeValid;
  const showRegistrationError = Boolean(registrationError) &&
    ((touched.registration && Boolean(registration.trim())) || hasSubmitted);
  const showPostcodeError = Boolean(postcodeError) &&
    ((touched.postcode && Boolean(postcode.trim())) || hasSubmitted);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasSubmitted(true);
    setTouched({ registration: true, postcode: true });
    if (!isFormValid) return;

    const canonicalPostcode = formatPostcode(postcode);
    const values = { registration, postcode: canonicalPostcode };
    onPostcodeChange(canonicalPostcode);
    saveHomepageQuoteDraft(values);
    createHomepageQuoteHandoff({
      ...values,
      registration: normalizeUkRegistration(registration),
    });
    navigateTo("/book");
  };

  const handlePostcodeBlur = () => {
    setTouched((current) => ({ ...current, postcode: true }));
    if (postcodeValid) onPostcodeChange(formatPostcode(postcode));
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="rounded-[1.55rem] border border-white/55 bg-white/96 p-3 shadow-[0_28px_90px_-50px_rgba(15,23,42,0.42)] backdrop-blur-sm sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_12.25rem] lg:items-start">
          <div className="space-y-2">
            <label
              className={`relative flex min-h-14 items-center rounded-[1rem] border px-4 text-slate-900 ${
                showRegistrationError
                  ? "border-rose-300 bg-rose-50/85"
                  : "border-slate-200 bg-slate-50/92"
              }`}
            >
              <CarFront className="absolute left-3 h-4 w-4 text-[#1c69d4]/70" />
              <input
                type="text"
                name="registration"
                aria-label="Vehicle registration"
                required
                maxLength={10}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="Vehicle registration"
                className="w-full border-0 bg-transparent pl-7 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                value={registration}
                onChange={(event) => onRegistrationChange(event.target.value)}
                onBlur={() => setTouched((current) => ({ ...current, registration: true }))}
                aria-invalid={showRegistrationError}
                aria-describedby={showRegistrationError ? registrationErrorId : undefined}
              />
            </label>
            {showRegistrationError ? (
              <p id={registrationErrorId} className="text-sm text-rose-700" role="alert">
                {registrationError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <label
              className={`relative flex min-h-14 items-center rounded-[1rem] border px-4 text-slate-900 ${
                showPostcodeError
                  ? "border-rose-300 bg-rose-50/85"
                  : "border-slate-200 bg-slate-50/92"
              }`}
            >
              <MapPin className="absolute left-3 h-4 w-4 text-[#1c69d4]/70" />
              <input
                type="text"
                name="postcode"
                aria-label="Postcode"
                required
                maxLength={32}
                autoComplete="postal-code"
                autoCapitalize="characters"
                placeholder="Enter postcode"
                className="w-full border-0 bg-transparent pl-7 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                value={postcode}
                onChange={(event) => onPostcodeChange(event.target.value)}
                onBlur={handlePostcodeBlur}
                aria-invalid={showPostcodeError}
                aria-describedby={showPostcodeError ? postcodeErrorId : undefined}
              />
            </label>
            {showPostcodeError ? (
              <p id={postcodeErrorId} className="text-sm text-rose-700" role="alert">
                {POSTCODE_ERROR}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-[1rem] bg-[#1c69d4] px-5 text-sm font-semibold text-white shadow-[0_18px_40px_-30px_rgba(28,105,212,0.55)] transition hover:bg-[#1557b3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c69d4] focus-visible:ring-offset-2"
          >
            Get Started
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </form>
  );
}

export default HeroQuickStartForm;


