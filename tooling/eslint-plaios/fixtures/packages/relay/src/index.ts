import type { Environment, ApprovalGate as Policy, EventBus, Capability as Action } from "@plaios/core/domain";
import type { CapabilityDiscovery as Registry } from "@plaios/core/domain";

export { Relay as PublicRelay } from "./relay.js";

export const Gate = class implements Policy {
  async authorize() {
    return { status: "allowed" } as const;
  }
};

export class Events implements EventBus {
  async publish() {}

  subscribe() {
    return () => {};
  }
}

export class Source implements Environment {
  get(key: string) { return process.env[key]; }
  declare getAll: Environment["getAll"];
  declare getRequired: Environment["getRequired"];
  declare getOrDefault: Environment["getOrDefault"];
  declare has: Environment["has"];
}

export class Unrelated {}

export class Directory implements Registry {
  declare register: Registry["register"];
  declare discover: Registry["discover"];
  declare get: Registry["get"];
}

export class Task implements Action<string, string> {
  declare readonly manifest: Action["manifest"];
  declare execute: Action<string, string>["execute"];
  declare uiComponents: Action["uiComponents"];
  declare docs: Action["docs"];
}
