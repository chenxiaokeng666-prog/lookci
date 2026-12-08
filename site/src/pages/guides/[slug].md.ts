import type { APIRoute } from "astro";
import { guideMd } from "../../lib/docs-md";
import { guides } from "../../lib/guides";

export const getStaticPaths = () => guides.map((g) => ({ params: { slug: g.slug }, props: { g } }));

export const GET: APIRoute = ({ props }) => new Response(guideMd(props.g), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
