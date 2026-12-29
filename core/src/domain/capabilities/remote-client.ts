import type { CapabilityResult } from "./capability-result.js";
import type { CapabilityExecutionContext } from "./capability.js";

/** Remote operations used across capabilities. Credentials stay with the transport. */
export interface RemoteClient {
  listDevices(): readonly { id: string; name: string; os: string }[];
  execute(
    input: {
      action: "exec" | "open_url";
      deviceId?: string | null;
      command: string;
      text?: string | null;
    },
    context: CapabilityExecutionContext,
  ): Promise<CapabilityResult<{
    deviceId: string | null;
    stdout: string;
    stderr: string;
    summary: string;
  }>>;
}
