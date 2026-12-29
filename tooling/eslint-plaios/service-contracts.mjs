import ts from "typescript";
import { services, validEnvironmentKey } from "./manifest.mjs";
import { domainSymbol, runtimeClass } from "./require-contract.mjs";
import { serviceViews } from "./service-views.mjs";
import { destructuredKey, resolveValue, stringValue } from "./static-value.mjs";
import { owner } from "./workspace.mjs";

const unavailable = new Set(["approvals", "contextProviders", "discovery"]);
const catalogNames = new Set(["capabilityDiscovery", "catalog", "discovery"]);
const environmentReads = new Set(["get", "getRequired", "getOrDefault", "has"]);

function serviceFor(name, type) {
  if (name === "capabilityDiscovery") return "discovery";

  if (name === "providers") return "env";

  if (name === "economyModel") return "system2";

  if (name === "model" && ["System2", "AIProvider"].includes(type)) return "system2";

  if (services.has(name)) return name;
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      untyped: "Use a typed domain contract for injected '{{key}}' in {{name}}.",
      undeclared: "{{name}} receives '{{key}}'. Declare '{{service}}' in required or optional.",
      required: "{{name}} requires '{{key}}'. Move '{{service}}' from optional to required.",
      unavailable: "The host does not inject '{{key}}' into {{name}}.",
      catalog: "Consumers receive CapabilityCatalog. Only the host registers capabilities.",
      scoped: "The host supplies {{view}} for '{{key}}', without provider methods.",
      outsidePort: "The injected {{view}} does not expose '{{key}}'. Use its domain contract.",
      environment: "Declare '{{key}}' in environmentKeys or config.env before reading it.",
      reserved: "Plugins cannot read the reserved environment key '{{key}}'.",
    },
  },
  create(context) {
    const plugin = owner(context.settings.plaios, context.filename);

    if (!plugin) return {};

    const { program, esTreeNodeToTSNodeMap, tsNodeToESTreeNodeMap } = context.sourceCode.parserServices;
    const checker = program.getTypeChecker();
    const discovery = domainSymbol(program, "CapabilityDiscovery");
    const catalog = domainSymbol(program, "CapabilityCatalog");
    const roles = new Map();
    const views = serviceViews(context, typeOf, property, serviceFor);

    function property(node) {
      return node.computed ? stringValue(context.sourceCode, node.property) : node.property.name;
    }

    function typeOf(node) {
      return checker.getNonNullableType(checker.getTypeAtLocation(esTreeNodeToTSNodeMap.get(node)));
    }

    function enclosingRoles(node) {
      const implementation = context.sourceCode.getAncestors(node).find((item) => roles.has(item));

      return roles.get(implementation);
    }

    function checkOption(role, parameter, option) {
      const key = option.name;
      const original = checker.getTypeOfSymbol(option);
      const type = checker.getNonNullableType(original);
      const port = type.getSymbol()?.name;
      const service = serviceFor(key, port);
      const data = { name: role.name, key, service };
      const node = tsNodeToESTreeNodeMap.get(option.valueDeclaration) ?? parameter;
      const report = (messageId) => context.report({ node, messageId, data });

      const configuredModel = key === "model" && service && role.configKeys.includes("model");

      if (unavailable.has(key) || configuredModel ||
          (key === "providers" && role.kind !== "env") || (key === "env" && role.kind === "env")) {
        return report("unavailable");
      }

      if (!service) return;

      if ((original.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) || !type.getProperties().length) {
        report("untyped");
      }

      if (key === "capabilityDiscovery" && port !== "CapabilityDiscovery" && type.getProperty("register")) {
        report("catalog");
      }

      if ((key === "database" && port === "DatabaseProvider") || (key === "events" && port === "EventBusProvider")) {
        const view = key === "database" ? "Database" : "EventBus";

        context.report({ node, messageId: "scoped", data: { key, view } });
      } else if (key !== "providers" && !(key === "capabilityDiscovery" && type.getProperty("register"))) {
        views.option(node, service, type);
      }

      if (role.required.includes(service)) return;

      if (!role.optional.includes(service)) return report("undeclared");

      if (!(option.flags & ts.SymbolFlags.Optional)) report("required");
    }

    function checkRole(role) {
      const declaration = runtimeClass(program, role);

      if (!declaration) return;

      const implementation = tsNodeToESTreeNodeMap.get(declaration);

      if (!implementation) return;

      const list = roles.get(implementation) ?? [];
      list.push(role);
      roles.set(implementation, list);

      // A paired role reuses the already validated input. The host never constructs it twice.
      if (["action", "output"].includes(role.kind) && role.required.includes("input")) return;

      const parameter = declaration.members.find(ts.isConstructorDeclaration)?.parameters[0];

      if (!parameter) return;

      views.registerOptions(parameter);

      const rawOptions = checker.getTypeAtLocation(parameter);
      const options = checker.getNonNullableType(rawOptions);
      if (rawOptions.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown) ||
          ((role.required.length || role.optional.length) && !options.getProperties().length)) {
        context.report({
          node: tsNodeToESTreeNodeMap.get(parameter) ?? implementation,
          messageId: "untyped",
          data: { key: "options", name: role.name },
        });
      }

      for (const option of options.getProperties()) {
        checkOption(role, tsNodeToESTreeNodeMap.get(parameter) ?? implementation, option);
      }
    }

    function isCatalog(receiver) {
      const node = resolveValue(context.sourceCode, receiver);

      const name = node.type === "MemberExpression" ? property(node) : node.name;
      const symbol = typeOf(node).getSymbol();

      if (symbol) return symbol === catalog || symbol === discovery;

      return catalogNames.has(name) || destructuredKey(context.sourceCode, node) === "capabilityDiscovery";
    }

    function isEnvironment(receiver) {
      const node = resolveValue(context.sourceCode, receiver);

      return node.type === "MemberExpression" ? property(node) === "env" : node.name === "env";
    }

    function checkMember(node) {
      const key = property(node);

      if (key === "register" && isCatalog(node.object)) {
        return context.report({ node, messageId: "catalog" });
      }

      if (typeof key === "string" && /^PLAIOS_ADMIN_/i.test(key) && isEnvironment(node.object)) {
        return context.report({ node, messageId: "reserved", data: { key } });
      }

      views.access(node, node.object, key);
    }

    function checkCatalogType(node) {
      if (!discovery || typeOf(node).getSymbol() !== discovery) return;

      if (enclosingRoles(node)?.every(({ kind }) => kind === "discovery")) return;

      if (node.parent.type === "TSTypeAliasDeclaration" &&
          [...roles.values()].some((list) => list.some(({ kind }) => kind === "discovery"))) return;

      context.report({ node, messageId: "catalog" });
    }

    function checkPattern(node) {
      const source = node.parent.init ?? node.parent.right;
      const fromCatalog = isCatalog(source ?? node);

      for (const item of node.properties) {
        const key = item.computed ? stringValue(context.sourceCode, item.key) : item.key?.name ?? item.key?.value;

        if (key === "register" && fromCatalog) {
          context.report({ node: item, messageId: "catalog" });

          continue;
        }

        if (source && /^PLAIOS_ADMIN_/i.test(key) && isEnvironment(source)) {
          context.report({ node: item, messageId: "reserved", data: { key } });

          continue;
        }

        views.access(item, source ?? node, key);
      }
    }

    function checkEnvironment(node) {
      const { callee, arguments: args } = node;

      if (callee.type !== "MemberExpression" || !environmentReads.has(property(callee))) return;

      const object = callee.object;
      const name = object.type === "MemberExpression" ? property(object) : object.name;

      if (name !== "env" && typeOf(object).getSymbol()?.name !== "Environment") return;

      const key = stringValue(context.sourceCode, args[0]);

      if (typeof key !== "string") return;

      if (!validEnvironmentKey(key)) {
        return context.report({ node: args[0], messageId: "reserved", data: { key } });
      }

      const consumers = enclosingRoles(node) ?? plugin.interfaces;

      if (!consumers.some((role) => role.environmentKeys.includes(key))) {
        context.report({ node: args[0], messageId: "environment", data: { key } });
      }
    }

    return {
      Program() {
        for (const role of plugin.interfaces) checkRole(role);
      },
      TSTypeReference: checkCatalogType,
      TSImportType: checkCatalogType,
      TSInterfaceHeritage: checkCatalogType,
      TSAsExpression: views.assertion,
      TSTypeAssertion: views.assertion,
      BinaryExpression(node) {
        if (node.operator === "in") views.access(node, node.right, stringValue(context.sourceCode, node.left));
      },
      ObjectPattern: checkPattern,
      MemberExpression: checkMember,
      CallExpression: checkEnvironment,
    };
  },
};
