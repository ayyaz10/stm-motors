import { createReadStream } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL(".", import.meta.url)));
const staffRoot = resolve(projectRoot, "dist", "staff");
const indexHtml = await readFile(resolve(staffRoot, "index.html"), "utf8");
const mimeTypes = { ".css": "text/css", ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml" };

if (/\/(?:staff\/)+(?:assets|images)\//i.test(indexHtml)) throw new Error("Staff index contains a nested /staff asset path.");

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  const relativePath = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  let filePath = resolve(staffRoot, relativePath);
  if (filePath !== staffRoot && !filePath.startsWith(`${staffRoot}${sep}`)) return response.writeHead(403).end();
  try { await access(filePath); } catch {
    if (extname(relativePath)) return response.writeHead(404).end("Not found");
    filePath = resolve(staffRoot, "index.html");
  }
  response.setHeader("Content-Type", mimeTypes[extname(filePath)] ?? "application/octet-stream");
  createReadStream(filePath).pipe(response);
});

await new Promise((resolveListen, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolveListen); });
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const servedHtml = await (await fetch(origin)).text();
  const assetPaths = [...servedHtml.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map((match) => match[1]);
  const imagePaths = [...servedHtml.matchAll(/(?:href|content)="(\/(?:images\/[^\"]+|stm-social-card\.svg))"/g)].map((match) => match[1]);
  if (!assetPaths.some((path) => path.endsWith(".js")) || !assetPaths.some((path) => path.endsWith(".css"))) throw new Error("Missing root-relative JS or CSS references.");
  for (const path of [...assetPaths, ...imagePaths]) {
    const response = await fetch(`${origin}${path}`);
    if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}.`);
    const expectedType = mimeTypes[extname(path)];
    if (expectedType && !(response.headers.get("content-type") ?? "").toLowerCase().startsWith(expectedType)) throw new Error(`${path} has an incorrect MIME type.`);
  }
  for (const route of ["/", "/bookings", "/dashboard"]) {
    const response = await fetch(`${origin}${route}`);
    if (!response.ok || !(await response.text()).includes('<div id="root"></div>')) throw new Error(`${route} did not return the Staff app shell.`);
  }
  const missingAsset = await fetch(`${origin}/assets/missing.js`);
  if (missingAsset.status !== 404 || (missingAsset.headers.get("content-type") ?? "").includes("text/html")) throw new Error("Missing JS asset did not return a non-HTML 404.");
  console.log(`Staff root HTTP verification passed: ${assetPaths.join(", ")}; images: ${imagePaths.join(", ")}; routes: /, /bookings, /dashboard; missing asset: 404.`);
} finally {
  await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
}
