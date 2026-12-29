import { existsSync } from "node:fs";
import { dirname, parse, resolve } from "node:path";

function isAgentOsWorkspace(directory: string): boolean {
  return (
    existsSync(resolve(directory, "pnpm-workspace.yaml")) &&
    existsSync(resolve(directory, "core", "package.json"))
  );
}

export function locateWorkspaceRoot(startDirectory: string): string | undefined {
  let current = resolve(startDirectory);
  const filesystemRoot = parse(current).root;

  while (true) {
    if (isAgentOsWorkspace(current)) {
      return current;
    }

    if (current === filesystemRoot) return;

    current = dirname(current);
  }
}

export function findWorkspaceRoot(startDirectory: string): string {
  const root = locateWorkspaceRoot(startDirectory);

  if (!root) {
    throw new Error(
      "Could not find a PLAIOS workspace. Run this command inside plaios or pass --root <path>.",
    );
  }

  return root;
}

export function assertWorkspaceRoot(directory: string): string {
  const root = resolve(directory);
  if (!isAgentOsWorkspace(root)) {
    throw new Error(
      `Not a PLAIOS workspace: ${root}. Expected pnpm-workspace.yaml and core/package.json.`,
    );
  }
  return root;
}
