import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const xml = readFileSync(join(root, "sitemap.xml"), "utf8");
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const known = new Set(urls);
if (!urls.length || known.size !== urls.length) throw new Error("Missing or duplicate sitemap URLs");
const errors = [];
for (const url of urls) {
  const u = new URL(url);
  if (u.origin !== "https://aurelis.ink") throw new Error("Unexpected sitemap origin");
  const file = join(root, u.pathname.replace(/^\//, ""), "index.html");
  const html = readFileSync(file, "utf8");
  const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
  if (canonical !== url) errors.push(url + ": canonical " + canonical);
  const og = html.match(/<meta\b[^>]*property="og:url"[^>]*content="([^"]+)"/i)?.[1];
  if (og !== url) errors.push(url + ": og:url " + og);
  for (const match of html.matchAll(/<link\b[^>]*rel="alternate"[^>]*hreflang="[^"]+"[^>]*href="([^"]+)"/gi)) {
    if (!known.has(match[1])) errors.push(url + ": alternate outside sitemap " + match[1]);
  }
}
if (errors.length) throw new Error(errors.join("\n"));
console.log("SEO URLs validated against sitemap after generation:", urls.length);
