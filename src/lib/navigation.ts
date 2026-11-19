import { getStaffBasePath } from "./staffPortal";

export function navigateTo(path: string, replace = false) {
  const nextMethod = replace ? "replaceState" : "pushState";
  const staffBasePath = getStaffBasePath(window.location.pathname, window.location.hostname);
  const targetPath = staffBasePath && path.startsWith("/") && !path.startsWith(`${staffBasePath}/`)
    ? `${staffBasePath}${path}`
    : path;
  const targetUrl = new URL(targetPath, window.location.href);

  window.history[nextMethod](null, "", targetPath);
  window.dispatchEvent(new PopStateEvent("popstate"));

  // Page-to-page SPA navigation should behave like a normal document load.
  // Hash destinations keep their intentional section-scrolling behaviour.
  if (!targetUrl.hash) {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }
}