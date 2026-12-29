import type { InputMessage } from "../input/input-interface.js";

export interface ContextFragment {
  label: string;
  text: string;
}

/** Execution outcomes, without arguments, private reasoning or raw tool output. */
export interface TurnTrace {
  runId: string;
  tools: readonly {
    capabilityId: string;
    ok: boolean;
    durationMs: number;
    errorCode?: string;
  }[];
}

/** Context is supporting evidence. It never replaces the caller's original request. */
export interface ContextProvider {
  contextFor(message: InputMessage): Promise<readonly ContextFragment[]>;
  recordTurn?(message: InputMessage, answer: string, trace: TurnTrace): Promise<void>;
  close?(): Promise<void>;
}
