import { resolve } from "node:path";
import ts from "typescript";
import { owner } from "./workspace.mjs";

const domain = resolve(import.meta.dirname, "../../core/src/domain/index.ts");

export const contracts = {
  env: "Environment",
  system1: "System1",
  system2: "System2",
  ai: "System2",
  discovery: "CapabilityDiscovery",
  database: "DatabaseProvider",
  memory: "Memory",
  orchestrator: "Orchestrator",
  agent: "AgentLoop",
  input: "InputInterface",
  output: "OutputInterface",
  action: "Capability",
  events: "EventBus",
  approvals: "ApprovalGate",
  context: "ContextProvider",
};

function exportedSymbol(checker, source, name) {
  const module = source && checker.getSymbolAtLocation(source);
  const symbol = module && checker.getExportsOfModule(module).find((item) => item.name === name);

  return symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

export function domainSymbol(program, name) {
  return exportedSymbol(program.getTypeChecker(), program.getSourceFile(domain), name);
}

export function runtimeClass(program, { file, name }) {
  if (!file || !name || name === ".") return;

  const checker = program.getTypeChecker();
  const runtime = exportedSymbol(checker, program.getSourceFile(file), name);
  const declaration = runtime && checker.getTypeOfSymbol(runtime).getSymbol()?.valueDeclaration;

  if (declaration && ts.isClassLike(declaration)) return declaration;
}

function implementsContract(program, declaration, kind) {
  const checker = program.getTypeChecker();
  const expected = domainSymbol(program, contracts[kind]);
  const clause = declaration.heritageClauses?.find(({ token }) =>
    token === ts.SyntaxKind.ImplementsKeyword,
  );

  if (!expected || !clause) return false;

  // EventBusProvider is the domain's scoped extension of EventBus.
  const provider = kind === "events" && domainSymbol(program, "EventBusProvider");

  return clause.types.some((type) => {
    const symbol = checker.getTypeAtLocation(type).getSymbol();

    return symbol && (symbol === expected || symbol === provider);
  });
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      missing: "{{name}} is registered as {{kind}} and must explicitly implement {{contract}} from @plaios/core/domain.",
      unresolved: "Cannot resolve the runtime class {{name}} for {{kind}}. Check the manifest entry and export.",
    },
  },
  create(context) {
    const plugins = context.settings.plaios;
    const plugin = owner(plugins, context.filename);

    if (!plugin) return {};

    const { program, tsNodeToESTreeNodeMap } = context.sourceCode.parserServices;

    function checkRole(node, { file, name, kind }) {
      const data = { name, kind, contract: contracts[kind] };
      const unresolved = () => context.report({ node, messageId: "unresolved", data });

      if (!name || name === "." || !file || owner(plugins, file) !== plugin) {
        if (!program) unresolved();

        return;
      }

      if (!program) return;

      const declaration = runtimeClass(program, { file, name });

      if (!declaration) {
        if (context.filename === file) unresolved();

        return;
      }

      const implementation = tsNodeToESTreeNodeMap.get(declaration);

      if (!implementation) return;

      if (implementsContract(program, declaration, kind)) return;

      context.report({
        node: implementation.id ?? implementation,
        messageId: "missing",
        data,
      });
    }

    return {
      Program(node) {
        const anchor = program ? node.body[0] ?? node : node.body[0].expression;

        for (const role of plugin.interfaces) checkRole(anchor, role);
      },
    };
  },
};
