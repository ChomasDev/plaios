import type * as Domain from "@plaios/core/domain";

export default class implements Domain.ContextProvider {
  constructor(private readonly options: {
    database: Domain.Database;
    events?: Domain.EventBus;
    capabilityDiscovery?: Domain.CapabilityCatalog;
    env?: Domain.Environment;
  }) {}

  async contextFor() {
    const text = this.options.env?.get("LOCAL_NAME");
    const label = this.options.env?.get("LOCAL_LABEL") ?? "test";

    return text ? [{ text, label }] : [];
  }
}
