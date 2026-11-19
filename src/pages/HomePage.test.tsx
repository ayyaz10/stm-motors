import { fireEvent, render, screen, within } from "@testing-library/react";
import HomePage from "./HomePage";
import { consumeHomepageQuoteHandoff } from "../lib/homepageQuoteHandoff";

jest.mock("../lib/navigation", () => ({
  navigateTo: jest.fn(),
}));

describe("homepage quote entry points", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  test("hero validates and hands registration and canonical postcode to booking", () => {
    render(<HomePage />);
    const heroButton = screen.getByRole("button", { name: "Get Started" });
    const heroForm = heroButton.closest("form") as HTMLFormElement;

    fireEvent.submit(heroForm);
    expect(within(heroForm).getByText("Vehicle registration is required.")).toBeInTheDocument();
    expect(within(heroForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "invalid" },
    });
    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Postcode" }), {
      target: { value: "bad postcode" },
    });
    fireEvent.click(within(heroForm).getByRole("button", { name: "Get Started" }));
    expect(within(heroForm).getByText("Enter a valid UK registration number.")).toBeInTheDocument();
    expect(within(heroForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "ab12 cde" },
    });
    fireEvent.change(within(heroForm).getByRole("textbox", { name: "Postcode" }), {
      target: { value: "eh12  5ey" },
    });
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
    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Postcode" }), {
      target: { value: "bad postcode" },
    });
    fireEvent.click(within(quoteForm).getByRole("button", { name: "Get an Instant Quote" }));
    expect(within(quoteForm).getByText("Enter a valid registration number.")).toBeInTheDocument();
    expect(within(quoteForm).getByText("Enter a full UK postcode, for example EH12 5EY.")).toBeInTheDocument();

    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Vehicle registration" }), {
      target: { value: "xy34 zzz" },
    });
    fireEvent.change(within(quoteForm).getByRole("textbox", { name: "Postcode" }), {
      target: { value: "cf101ep" },
    });
    fireEvent.click(within(quoteForm).getByRole("button", { name: "Get an Instant Quote" }));

    expect(consumeHomepageQuoteHandoff()).toMatchObject({
      registration: "XY34ZZZ",
      postcode: "CF10 1EP",
      serviceCategory: "",
    });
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

