import { constant, destructuredKey, resolveValue, stringValue } from "./static-value.mjs";

const hostRoutes = new Set([
  "admin", "artifacts", "bridge", "canvas", "chat", "components", "configuration", "conversations", "health",
  "logs", "main", "plugins", "runtime", "settings", "store", "telemetry", "uploads",
]);

// Unresolved interpolations leave the surrounding literal route visible.
function urlText(source, node, seen = new Set()) {
  if (!node || seen.has(node)) return "";

  seen.add(node);

  const read = (part) => urlText(source, part, seen);

  switch (node.type) {
    case "Literal":
      return typeof node.value === "string" ? node.value : "";
    case "Identifier":
      return read(constant(source, node));
    case "BinaryExpression":
      return node.operator === "+" ? read(node.left) + read(node.right) : "";
    case "TemplateLiteral":
      return node.quasis.map((part, i) => part.value.cooked + read(node.expressions[i])).join("");
    case "NewExpression": {
      const [input, base] = node.arguments;

      if (node.callee.name === "Request") return read(input);

      if (node.callee.name !== "URL") return "";

      const value = read(input);
      const origin = read(base);

      return origin && URL.canParse(value, origin) ? new URL(value, origin).href : value;
    }
    case "MemberExpression":
      return node.property.name === "href" ? read(node.object) : "";
    case "TSAsExpression":
    case "TSNonNullExpression":
      return read(node.expression);
    default:
      return "";
  }
}

function hostRequest(value) {
  const base = "http://plaios.local";

  // An interpolated host and port can leave only the scheme before the API path.
  const address = value.replace(/^(?:https?|wss?):\/\/(?::\d*)?(?=\/api\/)/i, "");

  if (!address || !URL.canParse(address, base)) return false;

  const url = new URL(address, base);
  const [, api, route] = url.pathname.toLowerCase().split("/");

  if (api !== "api" || !hostRoutes.has(route)) return false;

  const local = /^(localhost|.*\.localhost|127\..*|0\.0\.0\.0|\[::1\]|plaios(?:\..*)?)$/.test(url.hostname);

  return local || ["bridge", "components", "plugins", "runtime"].includes(route);
}

function method(source, callee) {
  const node = resolveValue(source, callee);

  if (node.type === "MemberExpression") {
    return node.computed ? stringValue(source, node.property) : node.property.name;
  }

  return destructuredKey(source, node) ?? node.name;
}

function requestUrl(source, { callee, arguments: args }) {
  let target = resolveValue(source, callee);

  if (target.type === "CallExpression" && target.callee.type === "MemberExpression" &&
      method(source, target.callee) === "bind") {
    args = [...target.arguments.slice(1), ...args];
    target = target.callee.object;
  }

  let name = method(source, target);

  if (target.type === "MemberExpression" && (name === "call" || name === "apply")) {
    args = name === "call" ? args.slice(1) : args[1]?.elements ?? [];
    name = method(source, target.object);
  }

  if (name === "open") return args[1];

  if (["fetch", "sendBeacon", "EventSource", "WebSocket"].includes(name)) return args[0];
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      direct: "Use the component data bridge or a host callback instead of calling the PLAIOS API directly.",
    },
  },
  create(context) {
    function check(node) {
      const url = requestUrl(context.sourceCode, node);

      if (url && hostRequest(urlText(context.sourceCode, url))) {
        context.report({ node: url, messageId: "direct" });
      }
    }

    return { CallExpression: check, NewExpression: check };
  },
};
