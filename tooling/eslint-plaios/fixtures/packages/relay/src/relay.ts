import type * as Domain from "@plaios/core";
import type { InputInterface as Receiver } from "@plaios/core/domain";

type Sender = Domain.OutputInterface;

export class Relay implements Receiver, Sender {
  readonly channel = "test";

  async start() {}
  async stop() {}
  async write() {}
}
