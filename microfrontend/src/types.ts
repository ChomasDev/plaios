import type { ComponentType } from "react";

export type InterfaceKind =
  | "events"
  | "approvals"
  | "context"
  | "env"
  | "system1"
  | "system2"
  | "discovery"
  | "database"
  | "memory"
  | "orchestrator"
  | "agent"
  | "input"
  | "output"
  | "action";

/** One setting declared in the interface's `config` manifest field. */
export interface ConfigField {
  key: string;
  type?: "string" | "number" | "boolean" | "secret";
  required?: boolean;
  default?: unknown;
  description?: string;
  env?: string;
}

export interface ComponentInstance {
  instanceId: string;
  kind: InterfaceKind;
  id: string;
  packageId?: string;
  /** The package's name for people, from its manifest. */
  title?: string;
  version?: string;
  config: Record<string, unknown>;
  fields?: readonly ConfigField[];
}

export interface MicrofrontendProps<TData = unknown> {
  component: ComponentInstance;
  data?: TData;
  onSaveConfig?: (config: Record<string, unknown>) => void | Promise<void>;
}

export type MicrofrontendComponent<TData = unknown> = ComponentType<
  MicrofrontendProps<TData>
>;

/** One positional argument of a plugin component the model can call in OpenUI Lang. */
export interface OpenUIPropSpec {
  name: string;
  type: "string" | "string[]" | "number" | "boolean";
  optional?: boolean;
  description?: string;
}

/** A plugin component the model may use in chat answers; the backend publishes the spec, the web module the renderer. */
export interface OpenUIComponentSpec {
  name: string;
  description: string;
  props: readonly OpenUIPropSpec[];
}

export interface OpenUIComponentModule<TData = unknown, TArgs = Record<string, unknown>> extends OpenUIComponentSpec {
  component: ComponentType<MicrofrontendProps<TData> & { args: TArgs; onOpen?(instanceId: string): void }>;
}

export interface CallLine {
  role: "user" | "assistant" | "tool";
  text: string;
}

export interface CallState {
  status: "connecting" | "live" | "ended";
  /** What was said, oldest first. The last line can still be growing. */
  lines: readonly CallLine[];
  error?: string;
}

/** What a call can do on the page it was started from. Each function tells whether it worked. */
export interface CallScreen {
  /** Titles of the apps the page can show. */
  apps: readonly string[];
  /** `about` narrows what the app shows, for example one camera. */
  open(app: string, about?: string): boolean;
  close(app: string): boolean;
  /** Agents run on the page, so they go on when the call ends. Absent when the page has none. */
  agents?: {
    /** `task` is all the agent knows about what was said. */
    start(task: string): boolean;
    /** Opens the last one started here, or the latest of all. */
    show(): boolean;
  };
}

export interface LiveCall {
  mute(isMuted: boolean): void;
  end(): void;
  /** How loud each side is right now, from 0 to 1. */
  levels: { readonly user: number; readonly assistant: number };
}

/**
 * A live conversation, from a package's `startCall` export. The host draws it in a window that
 * stays open while the owner moves around, so the package only runs it.
 */
export type StartCall<TData = unknown> = (options: {
  component: ComponentInstance;
  data: TData;
  screen: CallScreen;
  onChange(state: CallState): void;
}) => LiveCall;
