import ts from "typescript";
import { domainSymbol } from "./require-contract.mjs";
import { resolveValue, stringValue } from "./static-value.mjs";

// These are consumer views. A registry or a provider can expose more on its own instance.
const contracts = {
  assets: "AssetLibrary",
  assetJobs: "AssetJobs",
  artifacts: "ArtifactPublisher",
  memory: "Memory",
  database: "Database",
  discovery: "CapabilityCatalog",
  events: "EventBus",
  env: "Environment",
  main: "MainDirectory",
  system1: "System1",
  system2: "System2",
};

export function serviceViews(context, typeOf, property, serviceFor) {
  const source = context.sourceCode;
  const { program, esTreeNodeToTSNodeMap, tsNodeToESTreeNodeMap } = source.parserServices;
  const checker = program.getTypeChecker();
  const byService = new Map();
  const bySymbol = new Map();
  const reported = new WeakMap();
  const constructors = new Set();

  for (const [service, name] of Object.entries(contracts)) {
    const symbol = domainSymbol(program, name);

    if (!symbol) continue;

    const view = checker.getDeclaredTypeOfSymbol(symbol);

    byService.set(service, view);
    bySymbol.set(symbol, view);
  }

  function fromType(type) {
    const view = bySymbol.get(type.getSymbol());

    if (view) return view;

    if (!(type.objectFlags & ts.ObjectFlags.Mapped)) return;

    // Named Pick/Partial aliases preserve the original member declarations.
    const fields = type.getProperties();
    const name = fields[0]?.declarations?.[0]?.parent?.name;
    const original = name && bySymbol.get(checker.getSymbolAtLocation(name));

    if (original && fields.every((field) => original.getProperty(field.name))) return original;
  }

  function fromSymbol(symbol) {
    if (symbol) return fromType(checker.getNonNullableType(checker.getTypeOfSymbol(symbol)));
  }

  function optionView(receiver, key) {
    if (!receiver || typeof key !== "string" || key === "providers") return;

    const options = resolveValue(source, receiver);
    const symbol = checker.getSymbolAtLocation(esTreeNodeToTSNodeMap.get(options));

    if (constructors.has(symbol?.valueDeclaration)) return byService.get(serviceFor(key));

    if (receiver !== options) return fromSymbol(typeOf(options).getProperty(key));
  }

  function viewOf(receiver) {
    const node = resolveValue(source, receiver);
    const view = fromType(typeOf(node));

    if (view) return view;

    // Keep the declared type even when a type guard has narrowed it to a local extension.
    const symbol = checker.getSymbolAtLocation(esTreeNodeToTSNodeMap.get(node));
    const declared = fromSymbol(symbol);

    if (declared) return declared;

    // An assertion can also hide the options object itself.
    if (node.type === "MemberExpression") return optionView(node.object, property(node));

    const binding = node.type === "ObjectPattern" ? node.parent : tsNodeToESTreeNodeMap.get(symbol?.valueDeclaration);

    if (binding?.type !== "Property" || binding.parent.type !== "ObjectPattern") return;

    const key = binding.computed ? stringValue(source, binding.key) : binding.key.name ?? binding.key.value;

    return optionView(binding.parent.parent.init, key);
  }

  function report(node, view, key, receiver) {
    // The assertion and the access can refer to the same unsupported member.
    const origin = receiver ? resolveValue(source, receiver) : node;

    if (reported.get(origin) === key) return;

    reported.set(origin, key);
    context.report({
      node,
      messageId: "outsidePort",
      data: { view: view.getSymbol().name, key },
    });
  }

  function checkShape(node, view, type) {
    if (!view || type === view) return;

    const extra = type.getProperties().find((item) => !view.getProperty(item.name));

    if (extra) report(node, view, extra.name, node.expression);
  }

  return {
    registerOptions(parameter) {
      constructors.add(parameter);
    },
    option(node, service, type) {
      checkShape(node, byService.get(service), type);
    },
    access(node, receiver, key) {
      if (typeof key !== "string") return;

      const view = viewOf(receiver);

      if (view && !view.getProperty(key)) report(node, view, key, receiver);
    },
    assertion(node) {
      const view = viewOf(node.expression);

      if (view) checkShape(node, view, typeOf(node));
    },
  };
}
