import { findLoqateAddresses } from "./loqateAddressLookup";

const payload = {
  data: {
    success: true,
    addresses: [{ id: "GB|TEST|1", text: "1 Example Road", description: "Edinburgh, EH12 5EY" }],
  },
  error: null,
};
const asInvoke = (invoke: jest.Mock) => invoke as unknown as Parameters<typeof findLoqateAddresses>[2];

describe("Loqate address lookup request reuse", () => {
  test("shares in-flight requests and caches results by canonical postcode", async () => {
    let resolveRequest!: (value: typeof payload) => void;
    const invoke = jest.fn(() => new Promise<typeof payload>((resolve) => { resolveRequest = resolve; }));
    const first = findLoqateAddresses("eh12 5ey", undefined, asInvoke(invoke));
    const second = findLoqateAddresses("EH125EY", undefined, asInvoke(invoke));
    expect(invoke).toHaveBeenCalledTimes(1);
    resolveRequest(payload);
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual(secondResult);

    await findLoqateAddresses("EH12   5EY", undefined, asInvoke(invoke));
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  test("expires its short-lived cache", async () => {
    jest.useFakeTimers();
    const invoke = jest.fn().mockResolvedValue(payload);
    try {
      await findLoqateAddresses("M1 1AE", undefined, asInvoke(invoke));
      await findLoqateAddresses("m11ae", undefined, asInvoke(invoke));
      expect(invoke).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(120_001);
      await findLoqateAddresses("M1 1AE", undefined, asInvoke(invoke));
      expect(invoke).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  test("passes AbortSignal through to the Edge Function request", async () => {
    const controller = new AbortController();
    const invoke = jest.fn().mockResolvedValue(payload);
    await findLoqateAddresses("CF10 1EP", controller.signal, asInvoke(invoke));
    expect(invoke).toHaveBeenCalledWith("loqate-address-lookup", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });
});
