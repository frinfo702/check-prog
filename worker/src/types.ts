export interface Env {
  CLASSROOM: DurableObjectNamespace;
  SEATMAP_SECRET: string;
  /** Bearer token for POST /api/reset; unset disables the endpoint. */
  RESET_TOKEN?: string;
}
