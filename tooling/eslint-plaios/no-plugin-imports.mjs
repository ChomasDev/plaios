import { checkDependency, dependencyMessages } from "./dependency.mjs";
import { literal, resolveValue, stringValue } from "./static-value.mjs";
import { owner } from "./workspace.mjs";

const ambientModules = /^(?:(?:node:)?(?:process|child_process)|dotenv(?:-flow)?(?:\/config)?)$/;
const moduleApis = new Set(["module", "node:module"]);
const codeExecution = new Set(["vm", "node:vm"]);
const globals = new Set(["module", "globalThis", "window", "global", "self", "process"]);
const restricted = new Set(["eval", "Function", "require", "mainModule", "getBuiltinModule"]);

function property(node) {
  return node.computed ? literal(node.property) : node.property.name;
}

function sdkBase(sourceCode, input) {
  const node = resolveValue(sourceCode, input);

  if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression") return false;

  return node.callee.object.type === "MetaProperty" && property(node.callee) === "resolve";
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      ...dependencyMessages,
      dynamic: "Use a literal module specifier so plugin dependencies can be checked.",
      indirect: "Call the module loader directly. Do not pass it on or change its resolution base.",
      execution: "Do not evaluate code or load modules through an unchecked runtime API.",
    },
  },
  create(context) {
    const plugin = owner(context.settings.plaios, context.filename);

    if (!plugin) return {};

    const reject = (node, messageId) => context.report({ node, messageId });

    function check(node) {
      const value = literal(node);

      if (!value) return reject(node, "dynamic");

      if (moduleApis.has(value) || codeExecution.has(value)) return reject(node, "execution");

      checkDependency(context, plugin, node, value);
    }

    function checkLoader(loader) {
      const member = loader.parent;
      const resolves = member.type === "MemberExpression" && property(member) === "resolve";
      const callee = resolves ? member : loader;
      const call = callee.parent;

      if (call.type !== "CallExpression" || call.callee !== callee || call.arguments.length !== 1) {
        return reject(loader, "indirect");
      }

      // Aliased loaders can otherwise hide environment access and process creation.
      if (!resolves && loader.name !== "require" && ambientModules.test(literal(call.arguments[0]))) {
        return reject(call.arguments[0], "execution");
      }

      check(call.arguments[0]);
    }

    function checkReference(node) {
      const scope = context.sourceCode.getScope(node);
      const reference = scope.references.find(({ identifier }) => identifier === node);

      if (!reference?.isValueReference || !reference.isRead()) return;

      if (node.name === "require") return checkLoader(node);

      if (!reference.resolved && node.parent.type !== "MemberExpression") reject(node, "indirect");
    }

    function checkFactory(factory) {
      const call = factory.parent;

      if (call.type !== "CallExpression" || call.callee !== factory) return reject(factory, "indirect");

      const [base] = call.arguments;
      const local = base?.type === "MemberExpression" && base.object.type === "MetaProperty"
        && property(base) === "url";
      const parent = call.parent;

      // A foreign SDK base can locate a dependency by name, never load code or resolve a path.
      if (!local) {
        if (parent.type !== "MemberExpression" || property(parent) !== "resolve") {
          return reject(call, "indirect");
        }

        const name = literal(parent.parent.arguments?.[0]);

        if (!sdkBase(context.sourceCode, base) || !name || name.startsWith(".")) {
          return reject(call, "indirect");
        }
      }

      if (parent.type !== "VariableDeclarator") return checkLoader(call);

      if (parent.id.type !== "Identifier" || parent.parent.parent.type === "ExportNamedDeclaration") {
        return reject(parent, "indirect");
      }

      if (parent.id.name === "require") return;

      for (const reference of context.sourceCode.getDeclaredVariables(parent)[0].references) {
        if (reference.isRead()) checkLoader(reference.identifier);
      }
    }

    function checkImport(node) {
      if (!moduleApis.has(node.source.value)) return check(node.source);

      for (const specifier of node.specifiers) {
        if (specifier.imported?.name !== "createRequire") return reject(specifier, "execution");

        for (const reference of context.sourceCode.getDeclaredVariables(specifier)[0].references) {
          checkFactory(reference.identifier);
        }
      }
    }

    function checkPattern(node) {
      const { parent } = node;
      const receiver = parent.init ?? parent.right;

      if (!globals.has(resolveValue(context.sourceCode, receiver)?.name)) return;

      for (const item of node.properties) {
        const key = item.computed
          ? stringValue(context.sourceCode, item.key)
          : item.key?.name ?? item.key?.value;

        if (!key || restricted.has(key)) reject(item, "indirect");
      }
    }

    function checkMember(node) {
      const name = node.computed ? stringValue(context.sourceCode, node.property) : node.property.name;
      const receiver = resolveValue(context.sourceCode, node.object);
      const global = globals.has(receiver.name);

      if (global && (!name || name === "mainModule")) return reject(node, "indirect");

      if (global && (name === "eval" || name === "Function") &&
          (node.object.name !== "globalThis" || node.computed)) {
        return reject(node, "execution");
      }

      if (global && name === "require") return checkLoader(node);

      if (name === "resolve" && node.object.type === "MetaProperty") return checkLoader(node);

      if (name === "constructor" && (node.parent.callee === node || node.parent.init === node)) {
        return reject(node, "execution");
      }

      if (name === "getBuiltinModule" || name === "createRequire") reject(node, "indirect");
    }

    return {
      ImportDeclaration: checkImport,
      ExportNamedDeclaration: (node) => node.source && check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source),
      TSExternalModuleReference: (node) => check(node.expression),
      ObjectPattern: checkPattern,
      MemberExpression: checkMember,
      'Identifier[name="require"], Identifier[name="module"]': checkReference,
    };
  },
};
