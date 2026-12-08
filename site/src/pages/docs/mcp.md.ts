import type { APIRoute } from "astro";
import { mcpMd } from "../../lib/docs-md";

export const GET: APIRoute = () => new Response(mcpMd(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
