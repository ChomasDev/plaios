import { domainSymbol } from "./require-contract.mjs";
import { destructuredKey, resolveValue, stringValue } from "./static-value.mjs";
import { owner } from "./workspace.mjs";

const identifiers = new Set([
  "package", "packageName", "packageId", "pluginId", "componentId", "interface", "interfaceId", "instanceId",
]);
const collections = new Set(["plugins", "components", "interfaces"]);

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      identity: "Do not select '{{id}}' by plugin identity. Use a declared service or canvas role.",
    },
  },
  create(context) {
    const plugins = context.settings.plaios;
    const self = owner(plugins, context.filename);

    if (!self) return {};

    const source = context.sourceCode;
    const { program, esTreeNodeToTSNodeMap } = source.parserServices;
    const capability = domainSymbol(program, "CapabilityManifest");
    const packages = new Set();
    const interfaces = new Set();

    for (const plugin of plugins) {
      if (plugin === self) continue;

      packages.add(plugin.name);

      if (plugin.id) packages.add(plugin.id);

      for (const role of plugin.interfaces) {
        if (role.id) interfaces.add(role.id);

        if (plugin.id) interfaces.add(role.kind + ":" + plugin.id);
      }
    }

    function key(node) {
      if (node.type === "MemberExpression") {
        return node.computed ? stringValue(source, node.property) : node.property.name;
      }

      return destructuredKey(source, node) ?? node.name;
    }

    function lookup(node, qualifiedOnly = false) {
      const id = stringValue(source, node);

      if (!id) return;

      const known = interfaces.has(id.replace(/:\d+$/, "")) || (!qualifiedOnly && packages.has(id));

      if (known) context.report({ node, messageId: "identity", data: { id } });
    }

    function pluginId(target) {
      if (target.object && ["plugin", "component"].includes(key(target.object))) return true;

      const call = source.getAncestors(target).findLast((node) => node.type === "CallExpression");

      return call?.callee.type === "MemberExpression" && collections.has(key(call.callee.object));
    }

    function comparison(field, value) {
      const target = resolveValue(source, field);
      const name = key(target);

      if (identifiers.has(name)) return lookup(value);

      if (name !== "id") return;

      if (!target.object) {
        if (pluginId(target)) lookup(value);

        return;
      }

      if (key(target.object) === "manifest") return;

      const checker = program.getTypeChecker();
      const type = checker.getNonNullableType(checker.getTypeAtLocation(esTreeNodeToTSNodeMap.get(target.object)));

      if (capability && type.getSymbol() === capability) return;

      lookup(value, !pluginId(target));
    }

    return {
      BinaryExpression(node) {
        if (!["==", "===", "!=", "!=="].includes(node.operator)) return;

        comparison(node.left, node.right);
        comparison(node.right, node.left);
      },
      MemberExpression(node) {
        if (node.computed && collections.has(key(node.object))) lookup(node.property);
      },
      CallExpression({ callee, arguments: args }) {
        if (callee.type !== "MemberExpression" || !collections.has(key(callee.object))) return;

        if (["get", "has", "includes"].includes(key(callee))) lookup(args[0]);
      },
    };
  },
};
