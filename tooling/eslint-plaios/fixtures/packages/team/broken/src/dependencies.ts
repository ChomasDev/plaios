import type { Relay } from "@plaios/relay";
export { Events } from "@plaios/relay/src/index";
export * from "../../../relay/src/index.js";
const load = () => import("@plaios/relay/context");
const loadLocal = () => import(`../../../relay/src/context.js`);
const concrete = require("@plaios/relay");
type Gate = typeof import("@plaios/relay").Gate;
import RelayModule = require("@plaios/relay");
