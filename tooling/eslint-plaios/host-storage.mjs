import { posix } from "node:path";
import { runtimeClass } from "./require-contract.mjs";
import { constant, stringValue } from "./static-value.mjs";
import { owner } from "./workspace.mjs";

const hostPath = /(?:^|\/)(?:plaios\.yaml|agent-os\.yaml|\.npmrc|\.agent-os\/(?:uploads|artifacts|plugin-data|runtime))(?:\/|$)/i;
const route = /^\/api\/(?:uploads(?:\/file)?|artifacts)(?:[/?#]|$)/i;
const dotenv = /(?:^|\/)\.env(?:\.[^/]+)?$/i;

function expression(source, node, seen = new Set()) {
  if (!node || seen.has(node)) return "";
  seen.add(node);

  const read = (part) => expression(source, part, seen);

  switch (node.type) {
    case "Literal":
      return typeof node.value === "string" ? node.value : "";
    case "Identifier":
      return read(constant(source, node));
    case "BinaryExpression":
      return node.operator === "+" ? read(node.left) + read(node.right) : "";
    case "TemplateLiteral":
      return node.quasis.map((part, i) => part.value.cooked + read(node.expressions[i])).join("");
    case "TSAsExpression":
    case "TSNonNullExpression":
      return read(node.expression);
    default:
      return "";
  }
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      storage: "Use a scoped domain service. Do not construct host file paths or private download URLs.",
    },
  },
  create(context) {
    const source = context.sourceCode;
    const plugin = owner(context.settings.plaios, context.filename);
    const { program, tsNodeToESTreeNodeMap } = source.parserServices;
    const providers = new Set();

    for (const role of plugin?.interfaces ?? []) {
      if (role.kind !== "env") continue;

      const registered = runtimeClass(program, role);
      const shared = plugin.interfaces.some((other) =>
        other.kind !== "env" && runtimeClass(program, other) === registered);

      const declaration = registered && tsNodeToESTreeNodeMap.get(registered);

      if (declaration && !shared) providers.add(declaration);
    }

    function check(node, path) {
      if (!path || path.length > 4096 || /[\r\n]/.test(path)) return;

      const normalized = posix.normalize(path.replaceAll("\\", "/"));
      if (dotenv.test(normalized)) {
        const scope = source.getAncestors(node).findLast((item) =>
          item.type === "ClassDeclaration" || item.type === "ClassExpression",
        );

        if (scope && providers.has(scope)) return;
      } else if (!hostPath.test(normalized) && !route.test(normalized)) return;

      context.report({ node, messageId: "storage" });
    }

    function checkExpression(node) {
      if (node.parent.type === "BinaryExpression" && node.parent.operator === "+") return;
      if (node.parent.type === "TemplateLiteral") return;

      check(node, expression(source, node));
    }

    return {
      Literal: checkExpression,
      TemplateLiteral: checkExpression,
      'BinaryExpression[operator="+"]': checkExpression,
      CallExpression(node) {
        const callee = node.callee;
        const name = callee.type === "MemberExpression" ? callee.property.name : callee.name;
        if (name !== "join" && name !== "resolve") return;

        const parts = node.arguments.map((part) => stringValue(source, part) ?? "");
        if (parts.some((part) => /\b(?:agent-os|plaios|env)\b/i.test(part))) check(node, parts.join("/"));
      },
    };
  },
};
