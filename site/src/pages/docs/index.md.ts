import type { APIRoute } from "astro";
import { docsMd } from "../../lib/docs-md";

export const GET: APIRoute = () => new Response(docsMd(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
