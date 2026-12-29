import { checkLauncher } from "./child-environment.mjs";
import { runtimeClass } from "./require-contract.mjs";
import { importsFunction, resolveValue, stringValue } from "./static-value.mjs";
import { owner } from "./workspace.mjs";

const globalObjects = new Set(["global", "globalThis", "window", "self"]);
const processModules = new Set(["process", "node:process", "dotenv", "dotenv/config", "dotenv-flow", "dotenv-flow/config"]);
const childModules = new Set(["node:child_process", "child_process"]);
const environment = new Set(["env", "loadEnvFile"]);

function isGlobal(source, node) {
  const reference = source.getScope(node).references.find(({ identifier }) => identifier === node);

  return reference?.isValueReference && !reference.resolved?.defs.length;
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      ambient: "Read declared keys through the injected Environment. Only a registered env provider can read process.env.",
      inherited: "Pass an explicit env object to {{method}}. An omitted or undefined env inherits host credentials.",
      indirect: "Use a named node:child_process import and call it directly with an explicit env.",
    },
  },
  create(context) {
    const source = context.sourceCode;
    const plugin = owner(context.settings.plaios, context.filename);
    const { program, tsNodeToESTreeNodeMap } = source.parserServices;
    const providers = new Set();

    if (plugin?.interfaces.some(({ kind }) => kind === "env")) {
      const other = new Set();

      for (const role of plugin.interfaces) {
        const declaration = runtimeClass(program, role);
        const implementation = declaration && tsNodeToESTreeNodeMap.get(declaration);

        if (implementation) (role.kind === "env" ? providers : other).add(implementation);
      }

      for (const shared of other) providers.delete(shared);
    }

    function key(node) {
      return node.computed ? stringValue(source, node.property) : node.property.name;
    }

    function ambient(node) {
      const enclosing = source.getAncestors(node).findLast((ancestor) =>
        ancestor.type === "ClassDeclaration" || ancestor.type === "ClassExpression",
      );

      if (!providers.has(enclosing)) context.report({ node, messageId: "ambient" });
    }

    function processUse(node) {
      const access = node.parent;

      if (access.type === "MemberExpression" && access.object === node) {
        const name = key(access);

        if (name && !environment.has(name)) return;
      }

      if (access.type === "CallExpression" && access.arguments[0] === node &&
          importsFunction(source, access.callee, "events", "once")) return;

      // Taking the entire process object also includes env, even through a cast or alias.
      ambient(node);
    }

    function globalObject(node) {
      const value = resolveValue(source, node);

      return value?.type === "Identifier" && globalObjects.has(value.name) && isGlobal(source, value);
    }

    function checkModule(node) {
      const module = stringValue(source, node);
      if (processModules.has(module)) return ambient(node);

      if (childModules.has(module)) context.report({ node, messageId: "indirect" });
    }

    return {
      'Identifier[name="process"]'(node) {
        if (isGlobal(source, node)) processUse(node);
      },
      MemberExpression(node) {
        const name = key(node);
        if (name === "process" && globalObject(node.object)) processUse(node);

        if (name === "env" && node.object.type === "MetaProperty") ambient(node);
      },
      ObjectPattern(node) {
        if (!globalObject(node.parent.init ?? node.parent.right)) return;

        for (const item of node.properties) {
          const name = item.computed ? stringValue(source, item.key) : item.key?.name ?? item.key?.value;

          if (name === "process" || !name) ambient(item);
        }
      },
      ImportDeclaration(node) {
        if (node.importKind === "type") return;

        if (childModules.has(node.source.value)) {
          for (const specifier of node.specifiers) checkLauncher(context, specifier);
          return;
        }

        checkModule(node.source);
      },
      ImportExpression: (node) => checkModule(node.source),
      ExportNamedDeclaration: (node) => node.source && node.exportKind !== "type" && checkModule(node.source),
      ExportAllDeclaration: (node) => node.exportKind !== "type" && checkModule(node.source),
      TSExternalModuleReference: (node) => checkModule(node.expression),
      CallExpression(node) {
        const name = node.callee.type === "MemberExpression" ? key(node.callee) : node.callee.name;

        if (name === "require" || name === "getBuiltinModule") checkModule(node.arguments[0]);
      },
    };
  },
};
