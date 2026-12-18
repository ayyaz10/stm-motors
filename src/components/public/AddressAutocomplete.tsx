import { Check, LoaderCircle, MapPin } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState } from "react";
import { formatPostcode, validatePostcode } from "../../lib/ukPostcode";
import { findLoqateAddresses, retrieveLoqateAddress, type LoqateAddressSuggestion, type SelectedLoqateAddress } from "../../lib/loqateAddressLookup";

interface AddressAutocompleteProps {
  value: string;
  selectedAddress: SelectedLoqateAddress | null;
  onValueChange: (value: string) => void;
  onSelectedAddressChange: (address: SelectedLoqateAddress | null) => void;
  lookupEnabled?: boolean;
  onFocus?: () => void;
  onRetrievingChange?: (retrieving: boolean) => void;
  onBlur?: () => void;
  invalid?: boolean;
  describedBy?: string;
  selectedAddressDisplay?: "overlay" | "flow";
}
type Result = { postcode: string; state: "idle" | "loading" | "ready" | "empty" | "error"; options: LoqateAddressSuggestion[] };

export default function AddressAutocomplete({ value, selectedAddress, onValueChange, onSelectedAddressChange, onRetrievingChange, lookupEnabled = true, onFocus, onBlur, invalid = false, describedBy, selectedAddressDisplay = "overlay" }: AddressAutocompleteProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const retrieveController = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const [result, setResult] = useState<Result>({ postcode: "", state: "idle", options: [] });
  const [retry, setRetry] = useState(0);
  const [retrievingId, setRetrievingId] = useState("");
  const [retrieveErrorId, setRetrieveErrorId] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<React.CSSProperties>();
  const canonical = validatePostcode(value) ? formatPostcode(value) : "";
  const current = result.postcode === canonical ? result : canonical ? { postcode: canonical, state: "loading" as const, options: [] } : { postcode: "", state: "idle" as const, options: [] };
  const selected = selectedAddress?.postcode === canonical ? selectedAddress : null;
  const listId = id + "-addresses";
  const statusId = id + "-status";
  const visible = open && current.state !== "idle";

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; retrieveController.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!canonical || !lookupEnabled) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setResult({ postcode: canonical, state: "loading", options: [] });
      void findLoqateAddresses(canonical, controller.signal).then((options) => {
        if (cancelled || controller.signal.aborted) return;
        setResult({ postcode: canonical, state: options.length ? "ready" : "empty", options });
      }).catch(() => {
        if (!cancelled && !controller.signal.aborted) setResult({ postcode: canonical, state: "error", options: [] });
      });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); controller.abort(); };
  }, [canonical, lookupEnabled, retry]);

  useEffect(() => {
    if (!visible) return;
    let frame = 0;
    const update = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (!rect) return;
      const formRect = rootRef.current?.closest("[data-address-form-container]")?.getBoundingClientRect();
      const viewport = window.visualViewport;
      const topEdge = viewport?.offsetTop ?? 0;
      const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight);
      const below = Math.max(0, bottomEdge - rect.bottom - 8);
      const above = Math.max(0, rect.top - topEdge - 8);
      const flip = below < 190 && above > below;
      const height = Math.max(100, Math.min(360, flip ? above : below));
      const desktopWidth = window.innerWidth >= 1024;
      const maxWithinForm = formRect ? Math.max(0, formRect.right - Math.max(formRect.left, 8) - 16) : window.innerWidth - 16;
      const width = desktopWidth
        ? Math.min(Math.max(rect.width, 560), maxWithinForm, window.innerWidth - 16)
        : Math.min(rect.width, window.innerWidth - 16);
      const minLeft = Math.max(8, desktopWidth && formRect ? formRect.left + 8 : 8);
      const maxLeft = Math.max(minLeft, Math.min(window.innerWidth - width - 8, desktopWidth && formRect ? formRect.right - width - 8 : window.innerWidth - width - 8));
      const left = Math.max(minLeft, Math.min(rect.left, maxLeft));
      setPosition({ position: "fixed", zIndex: 10000, left, top: flip ? Math.max(topEdge + 4, rect.top - height - 6) : rect.bottom + 6, width, maxHeight: height });
    };
    const schedule = () => { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(update); };
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }, [visible, current.state, current.options.length]);

  useEffect(() => {
    if (!visible) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (rootRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      setOpen(false);
      setActiveIndex(-1);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [visible]);

  const choose = async (item: LoqateAddressSuggestion) => {
    if (selected?.id === item.id) { setOpen(false); return; }
    retrieveController.current?.abort();
    const controller = new AbortController();
    retrieveController.current = controller;
    setRetrievingId(item.id);
    setRetrieveErrorId("");
    onRetrievingChange?.(true);
    try {
      const address = await retrieveLoqateAddress(canonical, item.id, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      onSelectedAddressChange(address);
      setRetrievingId("");
      setOpen(false);
      setActiveIndex(-1);
      onRetrievingChange?.(false);
    } catch {
      if (!mounted.current || controller.signal.aborted) return;
      setRetrievingId("");
      setRetrieveErrorId(item.id);
      onRetrievingChange?.(false);
    }
  };

  const handleChange = (next: string) => {
    const nextCanonical = validatePostcode(next) ? formatPostcode(next) : "";
    if (nextCanonical !== canonical) {
      retrieveController.current?.abort();
      setRetrievingId("");
      setRetrieveErrorId("");
      onRetrievingChange?.(false);
      onSelectedAddressChange(null);
      setActiveIndex(-1);
      setOpen(Boolean(nextCanonical));
    } else if (nextCanonical && !selected) setOpen(true);
    onValueChange(next);
  };

  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && open) { event.preventDefault(); setOpen(false); setActiveIndex(-1); return; }
    if (!open || current.state !== "ready" || !current.options.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((index) => (index + 1) % current.options.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => index <= 0 ? current.options.length - 1 : index - 1); }
    else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      const item = current.options[activeIndex];
      if (item) void choose(item);
    }
  };

  const retryFind = () => { setActiveIndex(-1); setOpen(true); setRetry((version) => version + 1); };
  const dropdown = visible && typeof document !== "undefined" ? createPortal(
    <div ref={menuRef} style={position} className="overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 text-slate-800 shadow-[0_22px_60px_-26px_rgba(15,23,42,0.45)]" onMouseDown={(event) => event.preventDefault()}>
      {current.state === "loading" ? <div id={statusId} role="status" aria-live="polite" className="flex min-h-12 items-center gap-2 px-3 text-sm text-slate-600"><LoaderCircle className="h-4 w-4 animate-spin text-[#1c69d4] motion-reduce:animate-none" aria-hidden="true" />Finding addresses...</div> : null}
      {current.state === "empty" ? <div id={statusId} role="status" aria-live="polite" className="px-3 py-3 text-sm text-slate-700"><p>No addresses found for this postcode.</p><button type="button" className="min-h-10 rounded-lg px-2 font-semibold text-[#1557b3] underline" onClick={retryFind}>Try again</button></div> : null}
      {current.state === "error" ? <div id={statusId} role="alert" className="px-3 py-3 text-sm text-slate-700"><p>We couldn&apos;t load addresses. Please try again.</p><button type="button" className="min-h-10 rounded-lg px-2 font-semibold text-[#1557b3] underline" onClick={retryFind}>Retry</button></div> : null}
      {current.state === "ready" ? <ul id={listId} role="listbox" aria-label="Address suggestions" aria-busy={Boolean(retrievingId)} className="max-h-full overflow-y-auto">
        {current.options.map((item, index) => <li id={listId + "-option-" + index} key={item.id} role="option" aria-label={[item.text, item.description].filter(Boolean).join(", ")} aria-selected={selected?.id === item.id} className={"flex min-h-16 cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-sm leading-5 break-words transition-colors " + (activeIndex === index ? "bg-blue-50 text-[#1557b3] ring-1 ring-inset ring-blue-100" : selected?.id === item.id ? "bg-emerald-50/70 text-emerald-900" : "text-slate-700 hover:bg-slate-50")} onMouseEnter={() => setActiveIndex(index)} onClick={() => void choose(item)}><span className="min-w-0 flex-1"><span className="block font-medium">{item.text || item.description}</span>{item.text && item.description ? <span className="mt-0.5 block text-[0.8rem] leading-5 text-slate-500">{item.description}</span> : null}</span>{selected?.id === item.id ? <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> : null}</li>)}
      </ul> : null}
      {retrievingId ? <div role="status" aria-live="polite" className="flex min-h-11 items-center gap-2 border-t border-slate-100 px-3 text-sm text-slate-600"><LoaderCircle className="h-4 w-4 animate-spin text-[#1c69d4] motion-reduce:animate-none" aria-hidden="true" />Loading selected address...</div> : null}
      {retrieveErrorId ? <div role="alert" className="border-t border-slate-100 px-3 py-2 text-sm text-rose-700"><p>We couldn&apos;t load this address. Please try again.</p><button type="button" className="min-h-10 rounded-lg px-2 font-semibold text-[#1557b3] underline" onClick={() => { const item = current.options.find((option) => option.id === retrieveErrorId); if (item) void choose(item); }}>Retry address</button></div> : null}
    </div>, document.body,
  ) : null;

  return <div ref={rootRef} className="min-w-0 space-y-1.5">
    <label htmlFor={id + "-postcode"} className={"relative flex min-h-14 items-center rounded-[1rem] border px-4 text-slate-900 " + (invalid ? "border-rose-300 bg-rose-50/85" : "border-slate-200 bg-slate-50/92")}>
      <MapPin className="absolute left-3 h-4 w-4 text-[#1c69d4]/70" aria-hidden="true" />
      <input ref={inputRef} id={id + "-postcode"} name="postcode" type="text" role="combobox" aria-label="Postcode" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible && current.state === "ready" ? listId : undefined} aria-activedescendant={visible && activeIndex >= 0 ? listId + "-option-" + activeIndex : undefined} aria-describedby={describedBy || (visible && current.state !== "ready" ? statusId : undefined)} aria-invalid={invalid} required maxLength={32} autoComplete="postal-code" autoCapitalize="characters" placeholder="Enter postcode" className="w-full min-w-0 border-0 bg-transparent pl-7 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0" value={value} onChange={(event) => handleChange(event.target.value)} onFocus={() => { onFocus?.(); if (canonical && current.state !== "idle" && !selected) setOpen(true); }} onBlur={() => {
        if (canonical) onValueChange(canonical);
        onBlur?.();
        window.setTimeout(() => {
          const active = document.activeElement;
          if (active && (rootRef.current?.contains(active) || menuRef.current?.contains(active))) return;
          setOpen(false);
        }, 0);
      }} onKeyDown={keyDown} />
    </label>
    {selected ? <div className={selectedAddressDisplay === "flow"
      ? "relative z-10 flex w-full min-w-0 items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900 sm:text-sm"
      : "absolute bottom-2 left-1/2 z-10 flex w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 flex-wrap items-center justify-center gap-x-2 text-xs leading-5 text-emerald-800"} role="status" aria-live="polite"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /><span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{selected.formattedAddress}</span><button type="button" className="min-h-8 shrink-0 whitespace-nowrap rounded-md px-1.5 font-semibold text-[#1557b3] underline underline-offset-2 hover:text-[#0c3f88] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c69d4]" onClick={() => { setOpen(true); setActiveIndex(-1); inputRef.current?.focus(); }}>Change address</button></div> : null}
    {dropdown}
  </div>;
}
