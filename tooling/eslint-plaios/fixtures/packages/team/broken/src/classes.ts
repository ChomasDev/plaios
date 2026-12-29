import type { AIProvider, Environment, InputInterface, ContextProvider } from "@plaios/core";

interface EventBus {}
abstract class Base implements Environment {}

export class Adapter implements InputInterface {}
export class Derived extends Base {}
export class Local implements EventBus {}
export class Wrong implements ContextProvider {}
export class Missing {}
export class Legacy implements AIProvider {}
