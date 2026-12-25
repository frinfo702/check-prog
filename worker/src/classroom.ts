import { DurableObject } from "cloudflare:workers";

import type { Env } from "./types";
import { seatFor } from "./seatmap";

type Kind = "question" | "check";
/** A waiting call per seat ("1A:l"); raisedAt is when the seat first joined the queue. */
type Call = { question?: true; check?: true; raisedAt: number };
type Raised = Record<string, Call>;
type StoredCall = {
  question?: true;
  check?: true;
  raisedAt?: number;
  expiresAt?: number;
};

/** Calls saved by the previous 5-minute-expiry version travelled with expiresAt. */
const LEGACY_TTL_MS = 5 * 60 * 1000;

/**
 * Shared state for one classroom. Every WebSocket client gets the same seat board.
 * A call stays up until the student withdraws it, and the queue is ordered by when
 * the seat first called.
 */
export class Classroom extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/api/reset") {
      // The Worker has already checked RESET_TOKEN
      await this.ctx.storage.put("raised", {});
      this.broadcast({ type: "state", raised: {} });
      return Response.json({ ok: true });
    }
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("websocket が必要です", { status: 426 });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const raised = await this.raised();
    server.send(JSON.stringify({ type: "state", raised }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    if (typeof message !== "string") return;
    let msg: { type?: string; kind?: Kind; student_id?: string };
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (msg.type !== "raise" && msg.type !== "withdraw") return;
    if (msg.type === "raise" && msg.kind !== "question" && msg.kind !== "check")
      return;

    const seat = await seatFor(this.env.SEATMAP_SECRET, msg.student_id ?? "");
    if (!seat) {
      ws.send(
        JSON.stringify({ type: "error", message: "学籍番号が見つかりません" }),
      );
      return;
    }

    const raised = await this.raised();
    if (msg.type === "raise") {
      const current = raised[seat];
      raised[seat] = {
        ...current,
        [msg.kind as Kind]: true,
        // Adding the other kind keeps the student's original place in the queue
        raisedAt: current?.raisedAt ?? Date.now(),
      };
    } else {
      // State is keyed by seat, so a withdraw clears only that seat
      delete raised[seat];
    }
    await this.ctx.storage.put("raised", raised);
    this.broadcast({ type: "state", raised });
  }

  /** Clears an alarm left behind by the 5-minute-expiry version; calls no longer expire. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
  }

  private async raised(): Promise<Raised> {
    const stored =
      (await this.ctx.storage.get<Record<string, StoredCall>>("raised")) ?? {};
    const raised: Raised = {};
    for (const [seat, call] of Object.entries(stored)) {
      const raisedAt =
        typeof call.raisedAt === "number"
          ? call.raisedAt
          : typeof call.expiresAt === "number"
            ? call.expiresAt - LEGACY_TTL_MS
            : 0;
      const next: Call = { raisedAt };
      if (call.question) next.question = true;
      if (call.check) next.check = true;
      raised[seat] = next;
    }
    return raised;
  }

  private broadcast(payload: unknown): void {
    const body = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(body);
      } catch {
        // Ignore connections that are already closed
      }
    }
  }
}
