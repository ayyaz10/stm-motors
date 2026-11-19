import { useMemo, useRef, useState } from "react";
import { Car, CheckCircle2, Wrench } from "lucide-react";
import PricingDisclaimer from "../PricingDisclaimer";
import { getServicePricingSummary, services } from "../../data/services";
import { createBooking, type CreatedBooking } from "../../lib/bookings";
import type { PostcodeCoverageResult } from "../../lib/postcodeLookup";
import type { VehiclePricingLoadState } from "../../lib/useVehicleServicePricing";
import { getSelectedVehiclePricingSummary } from "../../lib/vehiclePricing";
import {
  normalizeAvailabilityDays,
  type BookingAvailabilityState,
} from "../../lib/availability";
import validatePostcode, { formatPostcode } from "../../utils/postcode";
import { trackAnalyticsEvent, trackGoogleAdsConversion } from "../../lib/googleTracking";
import {
  marketingReferralSourceOptions,
  needsMarketingReferralDetails,
  type MarketingReferralSource,
} from "../../lib/referralSources";

interface BookingUserDetails {
  fullName: string;
  phone: string;
  email: string;
  street1: string;
  street2: string;
  city: string;
  postcode: string;
  carRegistration: string;
  workNotes: string;
  referralSource: MarketingReferralSource | "";
  referralDetails: string;
}

interface UserDetailsProps {
  selectedWorks: string[];
  formPlateData: {
    registration: string;
    postcode: string;
  };
  formDetailsData: {
    vehicleModelId: number | null;
    make: string;
    model: string;
    fuel: string;
    engine: string;
    year: string;
    postcode: string;
  };
  vehiclePricingState: VehiclePricingLoadState;
  bookingAvailability: BookingAvailabilityState;
  userDetails: BookingUserDetails;
  setUserDetails: React.Dispatch<React.SetStateAction<BookingUserDetails>>;
  setCreatedBooking: React.Dispatch<React.SetStateAction<CreatedBooking | null>>;
  goToNextStep: () => void;
  goToPreviousStep: () => void;
  checkPostcodeCoverage: (postcode: string) => Promise<PostcodeCoverageResult>;
}

const todayDateKey = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const inputClassName = "public-input border border-[var(--public-border)]";
const sectionCardClassName =
  "rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5 lg:p-6";

function UserDetails({
  selectedWorks,
  formPlateData,
  formDetailsData,
  vehiclePricingState,
  bookingAvailability,
  userDetails,
  setUserDetails,
  setCreatedBooking,
  goToNextStep,
  goToPreviousStep,
  checkPostcodeCoverage,
}: UserDetailsProps) {
  const [errors, setErrors] = useState({
    fullName: "",
    phone: "",
    email: "",
    street1: "",
    city: "",
    postcode: "",
    carRegistration: "",
    referralSource: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submissionIdempotencyKeyRef = useRef<string | null>(null);
  const submissionFingerprintRef = useRef<string | null>(null);
  const latestPostcodeRef = useRef(userDetails.postcode);
  latestPostcodeRef.current = userDetails.postcode;

  const selectedServiceObjects = useMemo(
    () => services.filter((service) => selectedWorks.includes(service.id)),
    [selectedWorks],
  );

  const fallbackTotalPrice = useMemo(
    () =>
      selectedServiceObjects.reduce(
        (total, service) => total + service.price,
        0,
      ),
    [selectedServiceObjects],
  );
  const fallbackPricingSummary = useMemo(
    () => getServicePricingSummary(selectedWorks, fallbackTotalPrice),
    [fallbackTotalPrice, selectedWorks],
  );
  const estimatedPricingSummary = useMemo(
    () =>
      getSelectedVehiclePricingSummary(
        selectedWorks,
        vehiclePricingState.pricing,
      ),
    [selectedWorks, vehiclePricingState.pricing],
  );
  const pricingDisplayLabel =
    estimatedPricingSummary?.displayLabel ?? fallbackPricingSummary.displayLabel;
  const pricingHelperText =
    vehiclePricingState.status === "loading"
      ? "Calculating the estimated price for your vehicle..."
      : fallbackPricingSummary.helperText;

  const fallbackRegistration =
    formPlateData.registration ||
    `${formDetailsData.make} ${formDetailsData.model} ${formDetailsData.year}`.trim();

  const displayedRegistration =
    userDetails.carRegistration.trim() || fallbackRegistration || "Registration to be confirmed";
  const displayedPostcode = formatPostcode(
    userDetails.postcode || formPlateData.postcode || formDetailsData.postcode || "",
  );
  const vehicleTitle =
    [formDetailsData.make, formDetailsData.model, formDetailsData.year]
      .filter(Boolean)
      .join(" ") || "Vehicle details to be confirmed";
  const vehicleMeta = [formDetailsData.fuel, formDetailsData.engine]
    .filter(Boolean)
    .join(" / ");

  const normalizeSpaces = (value: string) => value.replace(/\s+/g, " ").trim();

  const validateName = (value: string) => {
    const cleaned = normalizeSpaces(value);

    if (!cleaned) return "Full name is required.";
    if (cleaned.length < 2) return "Full name is too short.";
    if (cleaned.length > 60) return "Full name is too long.";
    if (!/^[a-zA-Z\s'-]+$/.test(cleaned)) {
      return "Enter a valid full name.";
    }

    return "";
  };

  const validatePhone = (value: string) => {
    const cleaned = value.replace(/\s+/g, "").trim();

    if (!cleaned) return "Phone number is required.";
    if (!/^\+?[0-9]{10,15}$/.test(cleaned)) {
      return "Enter a valid phone number.";
    }

    return "";
  };

  const validateEmail = (value: string) => {
    const cleaned = value.trim().toLowerCase();

    if (!cleaned) return "Email is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      return "Enter a valid email address.";
    }

    return "";
  };

  const validateStreet1 = (value: string) => {
    const cleaned = normalizeSpaces(value);

    if (!cleaned) return "Street address is required.";
    if (cleaned.length < 5) return "Enter a fuller street address.";
    if (cleaned.length > 100) return "Street address is too long.";

    return "";
  };

  const validateCity = (value: string) => {
    const cleaned = normalizeSpaces(value);

    if (!cleaned) return "City is required.";
    if (cleaned.length < 2) return "City is too short.";
    if (cleaned.length > 50) return "City is too long.";
    if (!/^[a-zA-Z\s'-]+$/.test(cleaned)) {
      return "Enter a valid city.";
    }

    return "";
  };

  const validatePostcodeField = (value: string) => {
    const cleaned = value.trim().toUpperCase();

    if (!cleaned) return "Enter a full UK postcode, for example EH12 5EY.";
    if (!validatePostcode(cleaned)) return "Enter a full UK postcode, for example EH12 5EY.";

    return "";
  };

  const validateCarRegistration = (value: string) => {
    const cleaned = value.replace(/\s+/g, "").trim().toUpperCase();

    if (!cleaned) return "Car registration is required.";
    if (cleaned.length < 2 || cleaned.length > 10) {
      return "Enter a valid registration number.";
    }
    if (!/^[A-Z0-9]+$/.test(cleaned)) {
      return "Enter a valid registration number.";
    }

    return "";
  };

  const validateField = (name: string, value: string) => {
    switch (name) {
      case "fullName":
        return validateName(value);
      case "phone":
        return validatePhone(value);
      case "email":
        return validateEmail(value);
      case "street1":
        return validateStreet1(value);
      case "city":
        return validateCity(value);
      case "postcode":
        return validatePostcodeField(value);
      case "carRegistration":
        return validateCarRegistration(value);
      case "referralSource":
        return value ? "" : "Tell us how you heard about STM Motors.";
      default:
        return "";
    }
  };

  const getValidationErrors = () => ({
    fullName: validateName(userDetails.fullName),
    phone: validatePhone(userDetails.phone),
    email: validateEmail(userDetails.email),
    street1: validateStreet1(userDetails.street1),
    city: validateCity(userDetails.city),
    postcode: validatePostcodeField(userDetails.postcode),
    carRegistration: validateCarRegistration(userDetails.carRegistration),
    referralSource: userDetails.referralSource
      ? ""
      : "Tell us how you heard about STM Motors.",
  });

  const updateField = (name: keyof BookingUserDetails, value: string) => {
    setUserDetails((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (name in errors) {
      setErrors((prev) => ({
        ...prev,
        [name]: validateField(name, value),
      }));
    }

    if (submitError) {
      setSubmitError("");
    }
  };

  const handleChange = (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = event.target;
    updateField(name as keyof BookingUserDetails, value);
  };

  const handleBlur = (
    event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = event.target;

    let finalValue = value;

    if (name === "postcode") {
      finalValue = formatPostcode(value);
      updateField("postcode", finalValue);
    }

    if (name in errors) {
      setErrors((prev) => ({
        ...prev,
        [name]: validateField(name, finalValue),
      }));
    }
  };

  const buildBookingPayload = () => {
    const cleanedRegistration =
      userDetails.carRegistration.trim() || fallbackRegistration;

    return {
      full_name: normalizeSpaces(userDetails.fullName),
      phone: userDetails.phone.replace(/\s+/g, ""),
      email: userDetails.email.trim().toLowerCase(),
      street_address_1: normalizeSpaces(userDetails.street1),
      street_address_2: userDetails.street2
        ? normalizeSpaces(userDetails.street2)
        : null,
      city: normalizeSpaces(userDetails.city),
      postcode: formatPostcode(userDetails.postcode),
      car_registration: cleanedRegistration.replace(/\s+/g, "").toUpperCase(),
      make: formDetailsData.make.trim() || null,
      model: formDetailsData.model.trim() || null,
      fuel: formDetailsData.fuel.trim() || null,
      engine: formDetailsData.engine.trim() || null,
      year: formDetailsData.year.trim() || null,
      vehicle_model_id: formDetailsData.vehicleModelId,
      selected_services: selectedWorks,
      total_price:
        estimatedPricingSummary?.totalPrice ?? fallbackPricingSummary.fixedTotal,
      availability: normalizeAvailabilityDays(bookingAvailability.dates, {
        minDate: todayDateKey(),
      }),
      availability_note: bookingAvailability.mechanicNote.trim() || null,
      work_notes: userDetails.workNotes
        ? normalizeSpaces(userDetails.workNotes)
        : null,
      referral_source: userDetails.referralSource as MarketingReferralSource,
      referral_details: userDetails.referralDetails
        ? normalizeSpaces(userDetails.referralDetails)
        : null,
    };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError("");

    const nextErrors = getValidationErrors();
    setErrors(nextErrors);

    if (
      normalizeAvailabilityDays(bookingAvailability.dates, {
        minDate: todayDateKey(),
      }).length === 0
    ) {
      setSubmitError(
        "Select at least one date and availability window before submitting.",
      );
      return;
    }

    if (Object.values(nextErrors).some(Boolean)) {
      const firstErrorField = Object.keys(nextErrors).find(
        (key) => nextErrors[key as keyof typeof nextErrors],
      );

      if (firstErrorField) {
        const element = document.querySelector(
          `[name="${firstErrorField}"]`,
        ) as HTMLElement | null;

        element?.scrollIntoView({ behavior: "smooth", block: "center" });
        element?.focus();
      }

      return;
    }

    try {
      setIsSubmitting(true);
      const postcodeAtCheck = formatPostcode(userDetails.postcode);
      const postcodeResult = await checkPostcodeCoverage(postcodeAtCheck);
      if (formatPostcode(latestPostcodeRef.current) !== postcodeAtCheck) return;
      if (postcodeResult.status !== "covered") {
        const message = postcodeResult.status === "not-found"
          ? "We couldn’t find that postcode. Check it and try again."
          : postcodeResult.status === "outside-coverage"
            ? "We don’t currently cover this postcode."
            : "We couldn’t check your postcode right now. Please try again.";
        setSubmitError(message);
        return;
      }
      const bookingPayload = buildBookingPayload();
      const submissionFingerprint = JSON.stringify(bookingPayload);

      if (
        !submissionIdempotencyKeyRef.current ||
        submissionFingerprintRef.current !== submissionFingerprint
      ) {
        submissionIdempotencyKeyRef.current =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `booking-${Date.now()}`;
        submissionFingerprintRef.current = submissionFingerprint;
      }

      const booking = await createBooking(bookingPayload, {
        idempotencyKey: submissionIdempotencyKeyRef.current,
      });

      setCreatedBooking(booking);
      trackAnalyticsEvent("booking_submitted", { source: "service" });
      trackGoogleAdsConversion("booking");
      submissionIdempotencyKeyRef.current = null;
      submissionFingerprintRef.current = null;
      goToNextStep();
    } catch (error) {
      console.error("Booking submission failed:", error);
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Something went wrong while submitting your booking.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderSectionHeading = (stepNumber: number, title: string) => (
    <div className="flex items-center gap-3">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1c69d4] text-sm font-semibold text-white">
        {stepNumber}
      </span>
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-[#1c69d4]">
        {title}
      </h2>
    </div>
  );

  const renderField = ({
    autoComplete,
    id,
    label,
    name,
    placeholder,
    type = "text",
    value,
  }: {
    autoComplete?: string;
    id: string;
    label: string;
    name: keyof BookingUserDetails;
    placeholder: string;
    type?: string;
    value: string;
  }) => {
    const error = errors[name as keyof typeof errors];
    const describedBy = error ? `${id}-error` : undefined;

    return (
      <div className="space-y-2">
        <label className="public-label" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          className={inputClassName}
          type={type}
          name={name}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
        {error ? (
          <p id={`${id}-error`} className="public-field-error">
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <section className="overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-[0_24px_70px_-42px_rgba(15,23,42,0.35)]">
        <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1c69d4]">
              Booking summary
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Your vehicle, selected work and estimated price at a glance.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            Details ready to review
          </div>
        </div>

        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-12 lg:p-6">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0d3978] via-[#1456ad] to-[#1c69d4] p-5 text-white lg:col-span-4 lg:p-6">
            <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10" />
            <p className="relative text-[0.7rem] font-bold uppercase tracking-[0.2em] text-blue-100">
              Estimated price
            </p>
            <h2 className="relative mt-3 text-4xl font-bold tracking-tight">
              {vehiclePricingState.status === "loading"
                ? "Calculating..."
                : pricingDisplayLabel}
            </h2>
            {estimatedPricingSummary ? (
              <PricingDisclaimer
                hasFromPricing={estimatedPricingSummary.hasFromPrices}
                className="relative mt-3 text-xs leading-5 text-blue-100"
              />
            ) : (
              <p className="relative mt-3 text-xs leading-5 text-blue-100">
                {pricingHelperText}
              </p>
            )}
            <div className="relative mt-5 border-t border-white/20 pt-4 text-xs leading-5 text-blue-100">
              Parts, labour and the mobile mechanic visit are included where shown.
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1c69d4]">
                <Car aria-hidden="true" className="h-5 w-5" />
              </span>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                Vehicle information
              </p>
            </div>
            <p className="mt-4 text-base font-bold leading-6 text-slate-950">
              {vehicleTitle}
            </p>
            {vehicleMeta ? (
              <p className="mt-1 text-sm leading-6 text-slate-600">{vehicleMeta}</p>
            ) : null}
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Registration</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {displayedRegistration}
                </dd>
              </div>
              {displayedPostcode ? (
                <div>
                  <dt className="text-xs text-slate-500">Postcode</dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {displayedPostcode}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1c69d4]">
                  <Wrench aria-hidden="true" className="h-5 w-5" />
                </span>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                  Selected services
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                {selectedServiceObjects.length}
              </span>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {selectedServiceObjects.map((service) => (
                <div key={service.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-semibold leading-5 text-slate-950">
                    {service.name}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Estimated labour: {service.labourTime}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={sectionCardClassName}>
        {renderSectionHeading(1, "Your details")}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {renderField({
            id: "full-name",
            label: "Full name",
            name: "fullName",
            placeholder: "Your full name",
            autoComplete: "name",
            value: userDetails.fullName,
          })}
          {renderField({
            id: "email",
            label: "Email address",
            name: "email",
            placeholder: "you@example.com",
            type: "email",
            autoComplete: "email",
            value: userDetails.email,
          })}
        </div>
      </section>

      <section className={sectionCardClassName}>
        {renderSectionHeading(2, "Work details")}
        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
            Share any useful details about the problem, symptoms, or previous
            work so the mechanic has better context before the visit.
          </div>

          <div className="space-y-2">
            <label className="public-label" htmlFor="work-notes">
              Service notes
            </label>
            <textarea
              id="work-notes"
              name="workNotes"
              className={`${inputClassName} min-h-32 resize-y`}
              placeholder="Describe anything the mechanic should know before the appointment."
              value={userDetails.workNotes}
              onChange={handleChange}
              onBlur={handleBlur}
            />
          </div>
        </div>
      </section>

      <section className={sectionCardClassName}>
        {renderSectionHeading(3, "Booking address & phone")}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <label className="public-label" htmlFor="street1">
              Street address 1
            </label>
            <input
              id="street1"
              className={inputClassName}
              type="text"
              name="street1"
              autoComplete="address-line1"
              placeholder="Street address"
              value={userDetails.street1}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={Boolean(errors.street1)}
              aria-describedby={errors.street1 ? "street1-error" : undefined}
            />
            {errors.street1 ? (
              <p id="street1-error" className="public-field-error">
                {errors.street1}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <label className="public-label" htmlFor="street2">
              Street address 2
            </label>
            <input
              id="street2"
              className={inputClassName}
              type="text"
              name="street2"
              autoComplete="address-line2"
              placeholder="Apartment, suite, or optional details"
              value={userDetails.street2}
              onChange={handleChange}
            />
          </div>

          {renderField({
            id: "city",
            label: "City",
            name: "city",
            placeholder: "City",
            autoComplete: "address-level2",
            value: userDetails.city,
          })}
          {renderField({
            id: "postcode",
            label: "Postcode",
            name: "postcode",
            placeholder: "SW1A 1AA",
            autoComplete: "postal-code",
            value: userDetails.postcode,
          })}
          {renderField({
            id: "phone",
            label: "Phone number",
            name: "phone",
            placeholder: "07...",
            autoComplete: "tel",
            value: userDetails.phone,
          })}

          <p className="text-sm text-[var(--public-muted)] md:col-span-2">
            We will use this phone number for booking updates if needed.
          </p>
        </div>
      </section>

      <section className={sectionCardClassName}>
        {renderSectionHeading(4, "Car registration")}
        <div className="mt-6 space-y-4">
          <p className="text-sm leading-6 text-[var(--public-muted)]">
            Please provide the registration number for this booking.
          </p>

          {renderField({
            id: "car-registration",
            label: "Registration number",
            name: "carRegistration",
            placeholder: "AB12 CDE",
            autoComplete: "off",
            value: userDetails.carRegistration,
          })}

          {!userDetails.carRegistration && fallbackRegistration ? (
            <p className="text-sm text-[var(--public-muted)]">
              Suggested registration: {fallbackRegistration}
            </p>
          ) : null}
        </div>
      </section>

      <section className={sectionCardClassName}>
        {renderSectionHeading(5, "How did you hear about us?")}
        <div className="mt-6 space-y-4">
          <div className="space-y-2">
            <label className="public-label" htmlFor="referral-source">
              How did you hear about STM Motors?
            </label>
            <select
              id="referral-source"
              name="referralSource"
              className={inputClassName}
              value={userDetails.referralSource}
              onChange={(event) => {
                const nextSource = event.target.value as MarketingReferralSource | "";
                updateField("referralSource", nextSource);
                if (!needsMarketingReferralDetails(nextSource)) {
                  updateField("referralDetails", "");
                }
              }}
              onBlur={(event) =>
                setErrors((previous) => ({
                  ...previous,
                  referralSource: validateField("referralSource", event.target.value),
                }))
              }
              aria-invalid={Boolean(errors.referralSource)}
              aria-describedby={
                errors.referralSource ? "referral-source-error" : undefined
              }
            >
              <option value="">Select an option</option>
              {marketingReferralSourceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.referralSource ? (
              <p id="referral-source-error" className="public-field-error">
                {errors.referralSource}
              </p>
            ) : null}
          </div>

          {needsMarketingReferralDetails(userDetails.referralSource) ? (
            <div className="space-y-2">
              <label className="public-label" htmlFor="referral-details">
                {userDetails.referralSource === "other"
                  ? "Please tell us where you found us"
                  : "Who can we thank for the referral?"}
                <span className="ml-2 font-normal text-slate-500">Optional</span>
              </label>
              <input
                id="referral-details"
                name="referralDetails"
                className={inputClassName}
                type="text"
                maxLength={200}
                placeholder={
                  userDetails.referralSource === "other"
                    ? "Tell us a little more"
                    : "Name or business (if you know it)"
                }
                value={userDetails.referralDetails}
                onChange={handleChange}
              />
            </div>
          ) : null}
        </div>
      </section>

      {submitError ? (
        <div
          className="public-error-banner"
          role="alert"
        >
          {submitError}
          {submitError === "We couldn’t find that postcode. Check it and try again." || submitError === "We don’t currently cover this postcode." ? (
            <a className="ml-2 font-semibold underline" href="/contact">Contact STM Motors</a>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:justify-between">
        <button
          type="button"
          onClick={goToPreviousStep}
          disabled={isSubmitting}
          className="public-btn-secondary w-full sm:w-auto"
        >
          Previous
        </button>

        <button
          type="submit"
          disabled={isSubmitting}
          className="public-btn-primary w-full sm:w-auto"
        >
          {isSubmitting ? "Submitting..." : "Submit booking"}
        </button>
      </div>
    </form>
  );
}

export default UserDetails;

