export function importsFunction(source, node, module, name) {
  if (node.type !== "Identifier") return false;

  const reference = source.getScope(node).references.find(({ identifier }) => identifier === node);
  const binding = reference?.resolved?.defs[0];
  const specifier = binding?.parent?.source?.value;

  return binding?.node.imported?.name === name && (specifier === module || specifier === "node:" + module);
}

function binding(source, node) {
  const scope = source.getScope(node);
  const reference = scope.references.find(({ identifier }) => identifier === node);
  const definition = reference?.resolved?.defs[0];

  if (definition?.parent?.kind === "const") return definition.node;
}

export function constant(source, node) {
  const declaration = binding(source, node);

  if (declaration?.id.type === "Identifier") return declaration.init;
}

export function resolveValue(source, node, seen = new Set()) {
  if (!node || seen.has(node)) return node;

  seen.add(node);

  if (["TSAsExpression", "TSNonNullExpression", "TSTypeAssertion"].includes(node.type)) {
    return resolveValue(source, node.expression, seen);
  }

  if (node.type !== "Identifier") return node;

  const value = constant(source, node);

  return value ? resolveValue(source, value, seen) : node;
}

export function destructuredKey(source, node) {
  if (node.type !== "Identifier") return;

  const pattern = binding(source, node)?.id;

  if (pattern?.type !== "ObjectPattern") return;

  const property = pattern.properties.find((item) => item.value?.name === node.name);

  return property?.key.name ?? property?.key.value;
}

export function literal(node) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;

  if (node?.type === "TemplateLiteral" && !node.expressions.length) {
    return node.quasis[0].value.cooked;
  }
}

export function stringValue(source, node) {
  const value = resolveValue(source, node);

  if (value?.type !== "BinaryExpression" || value.operator !== "+") return literal(value);

  const left = literal(resolveValue(source, value.left));
  const right = literal(resolveValue(source, value.right));

  if (left !== undefined && right !== undefined) return left + right;
}
