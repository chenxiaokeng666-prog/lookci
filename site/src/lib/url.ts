const rawBase = import.meta.env.BASE_URL || "/";
const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

/** Prefix a root-relative path with Astro's configured `base` so links and assets work under subpaths like `/lookci/`. */
export function withBase(path: string): string {
  if (!path || path === "/") return base;
  if (path.startsWith("/#")) return `${base}${path.slice(1)}`;
  if (path.startsWith("#")) return path;
  return `${base}${path.replace(/^\/+/, "")}`;
}
