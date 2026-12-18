export default function RouteLoadingFallback() {
  return (
    <main
      className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-6 text-center"
      role="status"
      aria-live="polite"
    >
      <div>
        <p className="text-sm font-bold tracking-[0.2em] text-[#1c69d4]">
          STM MOTORS
        </p>
        <p className="mt-3 text-sm text-slate-600">Loading page…</p>
      </div>
    </main>
  );
}
