/** A passive display can render data, never code or tool calls. */
export type DisplayContent =
  | { kind: "clear" }
  | { kind: "text"; title: string; body: string }
  | { kind: "list"; title: string; items: readonly string[] }
  | { kind: "chart"; title: string; values: readonly { label: string; value: number }[] }
  | { kind: "image" | "video"; title: string; url: string };

export type DisplayFrame = DisplayContent & {
  id: string;
  expiresAt: string;
};

export interface DisplayOrigin {
  channel: string;
  device?: string;
  room?: string;
  userId: string;
  originalText: string;
}

export interface DisplayOutput {
  /** The originating adapter supplies the device identity. Models never choose a target. */
  present(
    content: DisplayContent,
    origin: DisplayOrigin,
    options: { shared: boolean; signal?: AbortSignal },
  ): Promise<{ delivered: boolean; reason?: string }>;
}
