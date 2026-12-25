import type { Env } from "./types";
import { seatFor } from "./seatmap";

export { Classroom } from "./classroom";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/ws") {
      return env.CLASSROOM.getByName("main").fetch(request);
    }

    if (pathname === "/api/lookup" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as {
        student_id?: string;
      } | null;
      const seat = await seatFor(env.SEATMAP_SECRET, body?.student_id ?? "");
      if (!seat) return Response.json({ error: "not_found" }, { status: 404 });
      const [desk, side] = seat.split(":");
      return Response.json({ desk, side });
    }

    if (pathname === "/api/reset" && request.method === "POST") {
      if (!(await authorized(request, env.RESET_TOKEN))) {
        return new Response("Not found", { status: 404 });
      }
      return env.CLASSROOM.getByName("main").fetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** Compares SHA-256 digests so the check takes the same time whatever the token length. */
async function authorized(request: Request, token?: string): Promise<boolean> {
  if (!token) return false;
  const given = request.headers.get("Authorization") ?? "";
  const digest = (text: string) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(given), digest(`Bearer ${token}`)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
