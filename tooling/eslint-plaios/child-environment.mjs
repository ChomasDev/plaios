import { importsFunction, resolveValue, stringValue } from "./static-value.mjs";

const launchers = new Set(["exec", "execSync", "execFile", "execFileSync", "fork", "spawn", "spawnSync"]);

function optionKey(source, property) {
  if (property.type === "SpreadElement") return;

  if (property.computed) return stringValue(source, property.key);

  return property.key.name ?? property.key.value;
}

function explicitOptions(source, argument) {
  const options = resolveValue(source, argument);

  if (options?.type !== "ObjectExpression") return false;

  // A later spread or computed key could replace the explicit environment.
  for (const property of options.properties.toReversed()) {
    const key = optionKey(source, property);
    if (key === undefined) return false;

    if (key !== "env") continue;

    const value = resolveValue(source, property.value);

    return value?.name !== "undefined" && value?.value !== null && value?.operator !== "void" &&
      value?.type !== "ChainExpression" && property.kind === "init" && !property.method;
  }

  return false;
}

function hasOptions(source, call, method) {
  const [, second, third] = call.arguments;

  if (explicitOptions(source, second)) return true;

  return !["exec", "execSync"].includes(method) && explicitOptions(source, third);
}

function wrapsCallback(source, node) {
  if (node.type !== "CallExpression" || node.arguments.length !== 1) return false;

  const fn = node.callee;
  if (fn.type === "MemberExpression") return fn.property.name === "promisify";

  return importsFunction(source, fn, "util", "promisify");
}

/** Follow a named Node import through local constants and util.promisify. */
export function checkLauncher(context, specifier) {
  const source = context.sourceCode;
  const method = specifier.imported?.name ?? specifier.imported?.value;
  const indirect = (node) => context.report({ node, messageId: "indirect" });

  if (specifier.importKind === "type") return;

  if (!method || method === "default") return indirect(specifier);

  if (!launchers.has(method)) return;

  const seen = new Set();

  function checkBinding(declaration) {
    if (seen.has(declaration)) return;
    seen.add(declaration);

    for (const variable of source.getDeclaredVariables(declaration)) {
      for (const reference of variable.references) {
        if (reference.isRead() && reference.isValueReference) checkUse(reference.identifier);
      }
    }
  }

  function checkUse(node) {
    const parent = node.parent;

    if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier" &&
        parent.parent.kind === "const" && parent.parent.parent.type !== "ExportNamedDeclaration") {
      return checkBinding(parent);
    }

    if (["TSAsExpression", "TSNonNullExpression", "TSTypeAssertion"].includes(parent.type)) {
      return checkUse(parent);
    }

    if (parent.callee === node && parent.type === "CallExpression") {
      if (!hasOptions(source, parent, method)) {
        context.report({ node: parent, messageId: "inherited", data: { method } });
      }
      return;
    }

    if (wrapsCallback(source, parent)) return checkUse(parent);

    indirect(node);
  }

  checkBinding(specifier);
}
