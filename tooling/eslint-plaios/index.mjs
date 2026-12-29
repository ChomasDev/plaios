import explicitEnvironment from "./explicit-environment.mjs";
import hostBridge from "./host-bridge.mjs";
import hostStorage from "./host-storage.mjs";
import validManifest from "./manifest.mjs";
import noPluginDependencies from "./no-plugin-dependencies.mjs";
import noPluginImports from "./no-plugin-imports.mjs";
import noPluginLookups from "./no-plugin-lookups.mjs";
import privateEndpoints from "./private-endpoints.mjs";
import requireContract from "./require-contract.mjs";
import serviceContracts from "./service-contracts.mjs";

// These checks also work on emitted JavaScript with the manifest's class exports.
export const runtimeRules = {
  "no-eval": "error",
  "no-restricted-globals": ["error", { globals: ["Function"], checkGlobalObject: true }],
  "no-implied-eval": "error",
  "plaios/no-plugin-imports": "error",
  "plaios/explicit-environment": "error",
  "plaios/host-bridge": "error",
  "plaios/no-host-storage": "error",
  "plaios/no-private-endpoints": "error",
};

// Wrap JSON as an expression so ESLint's built-in parser preserves key locations.
const packageJson = {
  meta: { name: "plaios/package-json" },
  preprocess(text) {
    return [`(\n${text}\n)`];
  },
  postprocess([messages]) {
    return messages.map((message) => ({
      ...message,
      line: message.line - 1,
      endLine: message.endLine && message.endLine - 1,
    }));
  },
};

export default {
  meta: { name: "eslint-plugin-plaios" },
  processors: { "package-json": packageJson },
  rules: {
    "valid-manifest": validManifest,
    "service-contracts": serviceContracts,
    "host-bridge": hostBridge,
    "no-host-storage": hostStorage,
    "no-private-endpoints": privateEndpoints,
    "explicit-environment": explicitEnvironment,
    "require-contract": requireContract,
    "no-plugin-imports": noPluginImports,
    "no-plugin-lookups": noPluginLookups,
    "no-plugin-dependencies": noPluginDependencies,
  },
};
