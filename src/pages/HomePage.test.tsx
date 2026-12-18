import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { findLoqateAddresses, retrieveLoqateAddress } from "../lib/loqateAddressLookup";
import HomePage from "./HomePage";
import { consumeHomepageQuoteHandoff } from "../lib/homepageQuoteHandoff";

jest.mock("../lib/navigation", () => ({
  navigateTo: jest.fn(),
}));
jest.mock("../lib/loqateAddressLookup", () => ({
  findLoqateAddresses: jest.fn(),
  retrieveLoqateAddress: jest.fn(),
}));

describe("homepage quote entry points", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    (findLoqateAddresses as jest.Mock).mockReset();
    (findLoqateAddresses as jest.Mock).mockResolvedValue([]);
    (retrieveLoqateAddress as jest.Mock).mockReset();
  });

  afterEach(() => jest.useRealTimers());

  test("hero validates and hands registration and canonical postcode to booking", async () => {
    jest.useFakeTimers();
    render(<HomePage />);
    const heroButton = screen.getByRole("button", { name: "Get Started" });
    const heroForm = heroButton.closest("form") as HTMLFormElement;

    fireEvent.submit(heroForm);
    expect(within(heroForm).getByText("Vehicle registration is required.")).toBeInTheDocument();
    expect(within(heroForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "invalid" },
    });
    fireEvent.change(within(heroForm).getByRole("combobox", { name: "Postcode" }), {
      target: { value: "bad postcode" },
    });
    fireEvent.click(within(heroForm).getByRole("button", { name: "Get Started" }));
    expect(within(heroForm).getByText("Enter a valid UK registration number.")).toBeInTheDocument();
    expect(within(heroForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "ab12 cde" },
    });
    fireEvent.change(within(heroForm).getByRole("combobox", { name: "Postcode" }), {
      target: { value: "eh12  5ey" },
    });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    fireEvent.click(within(heroForm).getByRole("button", { name: "Get Started" }));

    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      registration: "AB12CDE",
      postcode: "EH12 5EY",
      serviceCategory: "",
    });
  });

  test("instant quote validates and hands its registration and postcode to booking", () => {
    const { container } = render(<HomePage />);
    const quoteForm = Array.from(container.querySelectorAll("form")).at(-1) as HTMLFormElement;

    fireEvent.submit(quoteForm);
    expect(within(quoteForm).getByText("Registration number is required.")).toBeInTheDocument();
    expect(within(quoteForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "invalid" },
    });
    fireEvent.change(within(quoteForm).getByRole("combobox", { name: "Postcode" }), {
      target: { value: "bad postcode" },
    });
    fireEvent.click(within(quoteForm).getByRole("button", { name: "Get an Instant Quote" }));
    expect(within(quoteForm).getByText("Enter a valid registration number.")).toBeInTheDocument();
    expect(within(quoteForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "xy34 zzz" },
    });
    fireEvent.change(within(quoteForm).getByRole("combobox", { name: "Postcode" }), {
      target: { value: "cf101ep" },
    });
    fireEvent.click(within(quoteForm).getByRole("button", { name: "Get an Instant Quote" }));

    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      registration: "XY34ZZZ",
      postcode: "CF10 1EP",
      serviceCategory: "",
    });
  });

  test("lower quote CTA finds and hands off a selected address on mobile", async () => {
    jest.useFakeTimers();
    const longAddress = "Unit 12, Riverside Business and Residential Development, 12345678901234567890 Long Market Street, North Queensferry, Kirkcaldy, Fife, KY1 2FN, United Kingdom";
    const selectedAddress = {
      id: "GB|RM|B|cta-mobile", buildingName: null, buildingNumber: "4", street: "Market Street", locality: null,
      city: "Kirkcaldy", county: "Fife", postcode: "KY1 2FN", country: "United Kingdom",
      line1: "4 Market Street", line2: null, line3: null,
      formattedAddress: longAddress,
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([
      { id: selectedAddress.id, text: "4 Market Street", description: "Kirkcaldy, KY1 2FN" },
    ]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });

    const { container } = render(<HomePage />);
    const quoteForm = Array.from(container.querySelectorAll("form")).at(-1) as HTMLFormElement;
    const postcode = within(quoteForm).getByRole("combobox", { name: "Postcode" });
    Object.defineProperty(postcode, "getBoundingClientRect", { configurable: true, value: () => ({
      x: 16, y: 500, left: 16, right: 374, top: 500, bottom: 556, width: 358, height: 56, toJSON: () => ({}),
    }) });
    const addressContainer = postcode.closest("[data-address-form-container]") as HTMLElement;
    Object.defineProperty(addressContainer, "getBoundingClientRect", { configurable: true, value: () => ({
      x: 16, y: 390, left: 16, right: 374, top: 390, bottom: 650, width: 358, height: 260, toJSON: () => ({}),
    }) });

    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "AB12 CDE" },
    });
    fireEvent.change(postcode, { target: { value: "KY1 2FN" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    const option = await screen.findByRole("option", { name: "4 Market Street, Kirkcaldy, KY1 2FN" });
    const popup = screen.getByRole("listbox").parentElement as HTMLElement;
    await waitFor(() => expect(popup).toHaveStyle({ position: "fixed" }));
    expect(Number.parseFloat(popup.style.left)).toBeGreaterThanOrEqual(8);
    expect(Number.parseFloat(popup.style.left) + Number.parseFloat(popup.style.width)).toBeLessThanOrEqual(382);

    fireEvent.click(option);
    await act(async () => { await Promise.resolve(); });
    expect(within(quoteForm).getByText(selectedAddress.formattedAddress)).toBeInTheDocument();
    const selectedStatus = within(quoteForm).getByRole("status");
    expect(selectedStatus).toHaveClass("relative", "min-w-0", "bg-emerald-50", "text-emerald-900");
    expect(selectedStatus).not.toHaveClass("absolute");
    expect(within(selectedStatus).getByText(longAddress)).toHaveClass("break-words", "[overflow-wrap:anywhere]");
    expect(within(selectedStatus).getByRole("button", { name: "Change address" })).toHaveClass("shrink-0", "whitespace-nowrap");
    expect(addressContainer).not.toHaveClass("pb-12");

    fireEvent.submit(quoteForm);
    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      registration: "AB12CDE", postcode: "KY1 2FN", selectedAddress,
    });
  });

  test("lower quote CTA keeps a long selected address in flow at desktop width", async () => {
    jest.useFakeTimers();
    const longAddress = "Unit 12, Riverside Business and Residential Development, 12345678901234567890 Long Market Street, North Queensferry, Kirkcaldy, Fife, KY1 2FN, United Kingdom";
    const selectedAddress = {
      id: "GB|RM|B|cta-desktop", buildingName: null, buildingNumber: "4", street: "Market Street", locality: null,
      city: "Kirkcaldy", county: "Fife", postcode: "KY1 2FN", country: "United Kingdom",
      line1: "4 Market Street", line2: null, line3: null, formattedAddress: longAddress,
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([
      { id: selectedAddress.id, text: "4 Market Street", description: "Kirkcaldy, KY1 2FN" },
    ]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });

    const { container } = render(<HomePage />);
    const quoteForm = Array.from(container.querySelectorAll("form")).at(-1) as HTMLFormElement;
    fireEvent.change(within(quoteForm).getByRole("combobox", { name: "Postcode" }), { target: { value: "KY1 2FN" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    fireEvent.click(await screen.findByRole("option", { name: "4 Market Street, Kirkcaldy, KY1 2FN" }));
    await act(async () => { await Promise.resolve(); });

    const selectedStatus = within(quoteForm).getByRole("status");
    expect(within(selectedStatus).getByText(longAddress)).toBeInTheDocument();
    expect(within(selectedStatus).getByRole("button", { name: "Change address" })).toBeVisible();
    expect(selectedStatus).not.toHaveClass("absolute");
  });

  test("hero and lower quote keep independent values, lookups, and booking handoffs", async () => {
    jest.useFakeTimers();
    const heroAddress = {
      id: "GB|hero", buildingName: null, buildingNumber: "1", street: "High Street", locality: null,
      city: "Edinburgh", county: "Midlothian", postcode: "EH12 5EY", country: "United Kingdom",
      line1: "1 High Street", line2: null, line3: null, formattedAddress: "1 High Street, Edinburgh, EH12 5EY, United Kingdom",
    };
    const quoteAddress = {
      id: "GB|quote", buildingName: null, buildingNumber: "4", street: "Market Street", locality: null,
      city: "Cardiff", county: "South Glamorgan", postcode: "CF10 1EP", country: "United Kingdom",
      line1: "4 Market Street", line2: null, line3: null, formattedAddress: "4 Market Street, Cardiff, CF10 1EP, United Kingdom",
    };
    (findLoqateAddresses as jest.Mock).mockImplementation((postcode: string) => Promise.resolve([
      { id: postcode === "EH12 5EY" ? heroAddress.id : quoteAddress.id, text: "Address", description: postcode },
    ]));
    (retrieveLoqateAddress as jest.Mock).mockImplementation((_postcode: string, id: string) =>
      Promise.resolve(id === heroAddress.id ? heroAddress : quoteAddress));

    const { container } = render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const quoteForm = Array.from(container.querySelectorAll("form")).at(-1) as HTMLFormElement;
    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), { target: { value: "AB12 CDE" } });
    fireEvent.change(within(heroForm).getByRole("combobox", { name: "Postcode" }), { target: { value: "EH12 5EY" } });
    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" }), { target: { value: "XY34 ZZZ" } });
    fireEvent.change(within(quoteForm).getByRole("combobox", { name: "Postcode" }), { target: { value: "CF10 1EP" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(findLoqateAddresses).toHaveBeenCalledTimes(2);
    expect(findLoqateAddresses).toHaveBeenCalledWith("EH12 5EY", expect.any(AbortSignal));
    expect(findLoqateAddresses).toHaveBeenCalledWith("CF10 1EP", expect.any(AbortSignal));

    fireEvent.click(await screen.findByRole("option", { name: "Address, EH12 5EY" }));
    fireEvent.click(await screen.findByRole("option", { name: "Address, CF10 1EP" }));
    await act(async () => { await Promise.resolve(); });
    expect(within(heroForm).getByRole("textbox", { name: "Vehicle registration" })).toHaveValue("AB12 CDE");
    expect(within(heroForm).getByRole("combobox", { name: "Postcode" })).toHaveValue("EH12 5EY");
    expect(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" })).toHaveValue("XY34 ZZZ");
    expect(within(quoteForm).getByRole("combobox", { name: "Postcode" })).toHaveValue("CF10 1EP");
    expect(within(heroForm).getByText(heroAddress.formattedAddress)).toBeInTheDocument();
    expect(within(quoteForm).getByText(quoteAddress.formattedAddress)).toBeInTheDocument();

    fireEvent.submit(quoteForm);
    expect(consumeHomepageQuoteHandoff()).toMatchObject({ registration: "XY34ZZZ", postcode: "CF10 1EP", selectedAddress: quoteAddress });
    fireEvent.submit(heroForm);
    expect(consumeHomepageQuoteHandoff()).toMatchObject({ registration: "AB12CDE", postcode: "EH12 5EY", selectedAddress: heroAddress });
  });

  test("hero loads, selects, and hands a Loqate address to /book", async () => {
    jest.useFakeTimers();
    const selectedAddress = {
      id: "GB|RM|B|12345|ENG", buildingName: null, buildingNumber: "1", street: "High Street", locality: null,
      city: "Edinburgh", county: "Midlothian", postcode: "EH12 5EY", country: "United Kingdom",
      line1: "1 High Street", line2: null, line3: null, formattedAddress: "1 High Street, Edinburgh, EH12 5EY, United Kingdom",
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([{ id: selectedAddress.id, text: "1 High Street", description: "Edinburgh, EH12 5EY" }]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), { target: { value: "AB12 CDE" } });
    fireEvent.change(within(heroForm).getByRole("combobox", { name: "Postcode" }), { target: { value: "eh125ey" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(findLoqateAddresses).toHaveBeenCalledWith("EH12 5EY", expect.any(AbortSignal));
    const postcodeInput = within(heroForm).getByRole("combobox", { name: "Postcode" });
    fireEvent.click(screen.getByRole("option", { name: "1 High Street, Edinburgh, EH12 5EY" }));
    await act(async () => { await Promise.resolve(); });
    expect(within(heroForm).getByText(selectedAddress.formattedAddress)).toBeInTheDocument();
    expect(within(heroForm).getByRole("status")).not.toHaveClass("rounded-2xl", "border", "bg-emerald-50/90");
    expect(postcodeInput).toHaveValue("eh125ey");
    expect(screen.queryByRole("listbox", { name: "Address suggestions" })).not.toBeInTheDocument();
    fireEvent.click(within(heroForm).getByRole("button", { name: "Get Started" }));
    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      registration: "AB12CDE", postcode: "EH12 5EY", selectedAddress,
    });
    jest.useRealTimers();
  });

  test("changing the postcode ignores an older in-flight address response", async () => {
    jest.useFakeTimers();
    let resolveOld!: (value: { id: string; text: string; description: string }[]) => void;
    let resolveNew!: (value: { id: string; text: string; description: string }[]) => void;
    (findLoqateAddresses as jest.Mock)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNew = resolve; }));
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcodeInput = within(heroForm).getByRole("combobox", { name: "Postcode" });
    fireEvent.change(postcodeInput, { target: { value: "EH12 5EY" } });
    await act(async () => { jest.advanceTimersByTime(350); });
    fireEvent.change(postcodeInput, { target: { value: "M1 1AE" } });
    await act(async () => { jest.advanceTimersByTime(350); });
    resolveNew([{ id: "new-id", text: "2 New Street", description: "Manchester, M1 1AE" }]);
    await act(async () => { await Promise.resolve(); });
    resolveOld([{ id: "old-id", text: "1 Old Street", description: "Edinburgh, EH12 5EY" }]);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("option", { name: "2 New Street, Manchester, M1 1AE" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "1 Old Street, Edinburgh, EH12 5EY" })).not.toBeInTheDocument();
    expect(retrieveLoqateAddress).not.toHaveBeenCalled();
  });

  test("keeps the hero input-only and looks up only after a complete postcode debounce", async () => {
    jest.useFakeTimers();
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    expect(screen.queryByRole("listbox", { name: "Address suggestions" })).not.toBeInTheDocument();

    fireEvent.change(postcode, { target: { value: "KY1 2F" } });
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(findLoqateAddresses).not.toHaveBeenCalled();

    fireEvent.change(postcode, { target: { value: "KY1 2FN" } });
    await act(async () => { jest.advanceTimersByTime(349); });
    expect(findLoqateAddresses).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); await Promise.resolve(); });
    expect(findLoqateAddresses).toHaveBeenCalledTimes(1);
    expect(findLoqateAddresses).toHaveBeenCalledWith("KY1 2FN", expect.any(AbortSignal));
    expect(await screen.findByText("No addresses found for this postcode.")).toBeInTheDocument();
  });

  test("supports keyboard selection, closes after selection and reopens cached suggestions", async () => {
    jest.useFakeTimers();
    const selectedAddress = {
      id: "GB|RM|B|keyboard", buildingName: null, buildingNumber: "2", street: "Station Road", locality: null,
      city: "Kirkcaldy", county: "Fife", postcode: "KY1 2FN", country: "United Kingdom",
      line1: "2 Station Road", line2: null, line3: null,
      formattedAddress: "2 Station Road, Kirkcaldy, KY1 2FN, United Kingdom",
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([
      { id: selectedAddress.id, text: "2 Station Road", description: "Kirkcaldy, KY1 2FN" },
      { id: "other", text: "3 Station Road", description: "Kirkcaldy, KY1 2FN" },
    ]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    fireEvent.change(postcode, { target: { value: "KY1 2FN" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(screen.getAllByRole("option")).toHaveLength(2);

    fireEvent.keyDown(postcode, { key: "ArrowDown" });
    const enter = createEvent.keyDown(postcode, { key: "Enter" });
    fireEvent(postcode, enter);
    expect(enter.defaultPrevented).toBe(true);
    await act(async () => { await Promise.resolve(); });
    expect(retrieveLoqateAddress).toHaveBeenCalledWith("KY1 2FN", selectedAddress.id, expect.any(AbortSignal));
    expect(within(heroForm).getByText(selectedAddress.formattedAddress)).toBeInTheDocument();
    expect(within(heroForm).getByRole("status")).not.toHaveClass("rounded-2xl", "border", "bg-emerald-50/90");
    expect(screen.queryByRole("listbox", { name: "Address suggestions" })).not.toBeInTheDocument();

    fireEvent.click(within(heroForm).getByRole("button", { name: "Change address" }));
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(findLoqateAddresses).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox", { name: "Address suggestions" })).not.toBeInTheDocument();
  });

  test("preserves a selected address for formatting-only changes and clears it for a new postcode", async () => {
    jest.useFakeTimers();
    const selectedAddress = {
      id: "GB|RM|B|format", buildingName: null, buildingNumber: "1", street: "Park Road", locality: null,
      city: "Edinburgh", county: null, postcode: "EH12 5EY", country: "United Kingdom",
      line1: "1 Park Road", line2: null, line3: null,
      formattedAddress: "1 Park Road, Edinburgh, EH12 5EY, United Kingdom",
    };
    (findLoqateAddresses as jest.Mock).mockResolvedValue([{ id: selectedAddress.id, text: "1 Park Road", description: "Edinburgh, EH12 5EY" }]);
    (retrieveLoqateAddress as jest.Mock).mockResolvedValue(selectedAddress);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    fireEvent.change(postcode, { target: { value: "eh125ey" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    fireEvent.click(screen.getByRole("option", { name: "1 Park Road, Edinburgh, EH12 5EY" }));
    await act(async () => { await Promise.resolve(); });
    fireEvent.change(postcode, { target: { value: "EH12   5EY" } });
    expect(within(heroForm).getByText(selectedAddress.formattedAddress)).toBeInTheDocument();
    expect(within(heroForm).getByRole("status")).not.toHaveClass("rounded-2xl", "border", "bg-emerald-50/90");
    expect(findLoqateAddresses).toHaveBeenCalledTimes(1);

    fireEvent.change(postcode, { target: { value: "M1 1AE" } });
    expect(within(heroForm).queryByText(selectedAddress.formattedAddress)).not.toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(findLoqateAddresses).toHaveBeenCalledTimes(2);
  });

  test("shows an inline retry after provider failure and keeps Get Started available", async () => {
    jest.useFakeTimers();
    (findLoqateAddresses as jest.Mock)
      .mockRejectedValueOnce(new Error("provider unavailable"))
      .mockResolvedValueOnce([{ id: "retry", text: "1 Main Street", description: "Edinburgh, EH12 5EY" }]);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    fireEvent.change(postcode, { target: { value: "EH12 5EY" } });
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(await screen.findByText("We couldn't load addresses. Please try again.")).toBeInTheDocument();
    expect(within(heroForm).getByRole("button", { name: "Get Started" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await act(async () => { jest.advanceTimersByTime(350); await Promise.resolve(); });
    expect(screen.getByRole("option", { name: "1 Main Street, Edinburgh, EH12 5EY" })).toBeInTheDocument();
  });

  test("renders long suggestion labels with wrapping and a viewport-anchored portal", async () => {
    const longLabel = "Flat 12, The Very Long Building Name at 1 Example Road, Edinburgh, EH12 5EY, United Kingdom";
    (findLoqateAddresses as jest.Mock).mockResolvedValue([{ id: "long", text: longLabel, description: "" }]);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    Object.defineProperty(postcode, "getBoundingClientRect", { configurable: true, value: () => ({ x: 24, y: 140, left: 24, right: 366, top: 140, bottom: 196, width: 342, height: 56, toJSON: () => ({}) }) });
    fireEvent.change(postcode, { target: { value: "EH12 5EY" } });
    await screen.findByRole("option", { name: longLabel });
    await waitFor(() => expect(screen.getByRole("listbox").parentElement).toHaveStyle({ position: "fixed", left: "24px", width: "342px" }));
    expect(screen.getByRole("option", { name: longLabel })).toHaveClass("break-words");
  });

  test.each([390, 768, 1024, 1366, 1920])("keeps the floating list within a %i px viewport", async (viewportWidth) => {
    (findLoqateAddresses as jest.Mock).mockResolvedValue([{ id: "viewport", text: "1 Example Road", description: "Edinburgh, EH12 5EY" }]);
    render(<HomePage />);
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    const postcode = within(heroForm).getByRole("combobox", { name: "Postcode" });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: viewportWidth });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const inputWidth = Math.min(440, viewportWidth - 48);
    const inputLeft = Math.max(24, viewportWidth - inputWidth - 24);
    Object.defineProperty(postcode, "getBoundingClientRect", { configurable: true, value: () => ({ x: inputLeft, y: 140, left: inputLeft, right: inputLeft + inputWidth, top: 140, bottom: 196, width: inputWidth, height: 56, toJSON: () => ({}) }) });
    const formCard = postcode.closest("[data-address-form-container]") as HTMLElement;
    Object.defineProperty(formCard, "getBoundingClientRect", { configurable: true, value: () => ({ x: 16, y: 100, left: 16, right: viewportWidth - 16, top: 100, bottom: 300, width: viewportWidth - 32, height: 200, toJSON: () => ({}) }) });
    fireEvent.change(postcode, { target: { value: "EH12 5EY" } });
    await screen.findByRole("option", { name: "1 Example Road, Edinburgh, EH12 5EY" });
    const popup = screen.getByRole("listbox").parentElement as HTMLElement;
    await waitFor(() => expect(popup).toHaveStyle({ position: "fixed" }));
    const left = Number.parseFloat(popup.style.left);
    const width = Number.parseFloat(popup.style.width);
    expect(left).toBeGreaterThanOrEqual(8);
    expect(left + width).toBeLessThanOrEqual(viewportWidth - 8);
    if (viewportWidth >= 1024) expect(width).toBeGreaterThan(inputWidth);
    else expect(width).toBe(inputWidth);
  });
  test("homepage keeps the six benefit cards and responsive hero form grid classes", () => {
    const { container } = render(<HomePage />);
    const whyHeading = screen.getByRole("heading", { name: "Why Choose Us" });
    const whySection = whyHeading.closest("section") as HTMLElement;
    expect(within(whySection).getAllByRole("heading", { level: 3 })).toHaveLength(6);
    expect(within(whySection).getByText(
      "Choose a time that suits you. We'll come to your home or workplace, saving you a trip to the garage.",
    )).toBeInTheDocument();
    expect(whySection.querySelector(".md\\:grid-cols-2.lg\\:grid-cols-3")).toBeInTheDocument();
    const heroForm = screen.getByRole("button", { name: "Get Started" }).closest("form") as HTMLFormElement;
    expect(heroForm.querySelector(".sm\\:grid-cols-2.lg\\:grid-cols-\\[minmax\\(0\\,1fr\\)_minmax\\(0\\,1fr\\)_12\\.25rem\\]"))
      .toBeInTheDocument();
    expect(container.querySelector("#instant-quote form .grid:not([class*=grid-cols])"))
      .toBeInTheDocument();
  });
});

