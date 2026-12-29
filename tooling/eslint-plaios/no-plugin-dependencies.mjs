import { checkDependency, dependencyMessages, dependencyTarget } from "./dependency.mjs";
import { owner } from "./workspace.mjs";

const runtime = new Set(["dependencies", "optionalDependencies", "peerDependencies"]);
const mappings = new Set(["imports", "exports", "bundledDependencies", "bundleDependencies"]);

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      ...dependencyMessages,
      invalid: "Declare {{section}} as a map of dependency names to version strings.",
    },
  },
  create(context) {
    const plugin = owner(context.settings.plaios, context.filename);

    if (!plugin) return {};

    function checkMapping(node) {
      if (typeof node?.value === "string") {
        checkDependency(context, plugin, node, node.value);
      }

      for (const item of node?.elements ?? []) checkMapping(item);

      for (const item of node?.properties ?? []) checkMapping(item.value);
    }

    function checkPackage({ key, value }) {
      if (mappings.has(key.value)) return checkMapping(value);

      if (!runtime.has(key.value)) return;

      if (!value.properties?.every((entry) => typeof entry.value.value === "string")) {
        return context.report({ node: key, messageId: "invalid", data: { section: key.value } });
      }

      for (const dependency of value.properties) {
        checkDependency(context, plugin, dependency.key, dependency.key.value);

        const target = dependencyTarget(dependency.value.value);

        if (target) checkDependency(context, plugin, dependency.value, target);
      }
    }

    return {
      Program(node) {
        node.body[0].expression.properties.forEach(checkPackage);
      },
    };
  },
};
