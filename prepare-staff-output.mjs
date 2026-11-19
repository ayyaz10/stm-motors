import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL(".", import.meta.url)));
const outputRoot = resolve(projectRoot, "dist");
const staffRoot = resolve(outputRoot, "staff");
const staffHtmlPath = resolve(staffRoot, "index.html");
const rootHtmlPath = resolve(outputRoot, "index.html");
const requireMain = process.argv.includes("--require-main");

async function requireFile(path, label) {
  try {
    await access(path, constants.R_OK);
  } catch {
    throw new Error(`Missing ${label}: ${path}`);
  }
}

if (requireMain) await requireFile(rootHtmlPath, "main production index");
await requireFile(staffHtmlPath, "Staff production index");

const staffHtml = await readFile(staffHtmlPath, "utf8");
const staffAssetReferences = [...staffHtml.matchAll(/(?:src|href)=\"([^\"]*\/assets\/[^\"]+)\"/g)]
  .map((match) => match[1]);

if (staffAssetReferences.length === 0) {
  throw new Error("Staff index does not reference any bundled assets.");
}

const incorrectAsset = staffAssetReferences.find((assetPath) => !assetPath.startsWith("/assets/"));
if (incorrectAsset) {
  throw new Error(`Staff asset path must start with /assets/ for the subdomain root: ${incorrectAsset}`);
}

if (/\/(?:staff\/)+(?:assets|images)\//i.test(staffHtml)) {
  throw new Error("Staff index contains a nested /staff asset URL that will not resolve at the subdomain root.");
}

const staffAssetDirectory = resolve(staffRoot, "assets");
if ((await readdir(staffAssetDirectory)).length === 0) {
  throw new Error("Staff assets directory is empty.");
}

const staffHtaccess = `Options -MultiViews\n\n<IfModule mod_rewrite.c>\n  RewriteEngine On\n  RewriteBase /\n\n  RewriteRule ^index\\.html$ - [L]\n\n  # Serve existing files and directories directly.\n  RewriteCond %{REQUEST_FILENAME} -f [OR]\n  RewriteCond %{REQUEST_FILENAME} -d\n  RewriteRule . - [L]\n\n  # Missing file-like paths (JS, CSS, images, fonts, maps) should stay 404s.\n  RewriteCond %{REQUEST_URI} \\.[^/]+$\n  RewriteRule . - [L]\n\n  # Only extensionless application routes receive the Staff app shell.\n  RewriteRule ^ index.html [L]\n</IfModule>\n`;
await mkdir(staffRoot, { recursive: true });
await writeFile(resolve(staffRoot, ".htaccess"), staffHtaccess, "utf8");

if (requireMain) {
  const rootIndex = await readFile(rootHtmlPath, "utf8");
  if (!rootIndex.includes("/assets/")) {
    throw new Error("Main index does not reference its root assets.");
  }
}

console.log(`Verified main and Staff production output. Staff assets: ${staffAssetReferences.join(", ")}`);
