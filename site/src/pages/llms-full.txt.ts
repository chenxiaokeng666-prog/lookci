import type { APIRoute } from "astro";
import { docsMd, guidesMd, mcpMd } from "../lib/docs-md";

export const GET: APIRoute = () =>
  new Response([docsMd(), mcpMd(), guidesMd()].join("\n---\n\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
