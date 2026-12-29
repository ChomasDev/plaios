import { isMap, isSeq, LineCounter, parseDocument } from "yaml";
import { endpointMessage, privateEndpoint } from "./private-endpoints.mjs";
import { contracts } from "./require-contract.mjs";
import { serviceName } from "./workspace.mjs";

export const services = new Set([
  "assets", "assetJobs", "artifacts", "env", "database", "events", "main", "discovery", "memory", "system1", "system2",
]);

// Keep these in sync with app-dynamic/src/component-options.ts.
const reserved = new Set([
  ...services,
  "__proto__", "constructor", "prototype", "providers", "economyModel", "capabilityDiscovery",
  "approvals", "assetNamespace", "dataDirectory", "ownerId", "contextProviders", "signal", "cwd",
]);

export function validEnvironmentKey(key) {
  return typeof key === "string" && /^[A-Za-z_][A-Za-z_0-9]*$/.test(key) && !/^PLAIOS_ADMIN_/i.test(key);
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim() !== "";
}

// Match the normalized fields used by DynamicRuntime.pairedInput, including the default entry.
function transport(role) {
  const entry = role.has("entry") ? role.get("entry") : ".";
  const name = role.get("className");
  const exported = role.get("export");

  if (!nonEmpty(entry) || (name !== undefined && !nonEmpty(name))) return;

  const implementation = name ?? exported;
  if (!nonEmpty(implementation) || implementation.trim() === ".") return;

  return JSON.stringify([entry.trim(), implementation.trim()]);
}

export const manifestParser = {
  meta: { name: "plaios/manifest" },
  parseForESLint(text) {
    const lineCounter = new LineCounter();
    const document = parseDocument(text, { lineCounter });
    const { line, col } = lineCounter.linePos(text.length);

    return {
      ast: {
        type: "Program",
        sourceType: "module",
        body: [],
        tokens: [],
        comments: [],
        range: [0, text.length],
        loc: { start: { line: 1, column: 0 }, end: { line, column: col - 1 } },
      },
      services: { document },
    };
  },
};

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      invalid: "{{reason}}",
      dependency: "The host cannot inject '{{key}}' into this interface.",
      duplicate: "Declare '{{key}}' only once across required and optional.",
      reserved: "The host reserves '{{key}}'. Remove it from config.",
      environment: "Invalid or reserved environment key '{{key}}'.",
      endpoint: endpointMessage,
      web: "An explicit web surface needs a non-empty web.entry.",
      canvas: "web.canvas must be 'scene' or 'chat'.",
      pair: "A paired output or action needs an input with the same implementation and entry in this manifest.",
    },
  },
  create(context) {
    const { document } = context.sourceCode.parserServices;

    function report(node, messageId, data) {
      const offset = node?.range?.[0] ?? node?.pos?.[0] ?? 0;

      context.report({ loc: context.sourceCode.getLocFromIndex(offset), messageId, data });
    }

    function list(role, field) {
      const value = role.get(field, true);

      if (value === undefined) return [];

      if (isSeq(value)) return value.items;

      report(value, "invalid", { reason: `${field} must be a list.` });

      return [];
    }

    function checkField(field) {
      if (!isMap(field) || typeof field.get("key") !== "string" || !field.get("key").trim()) {
        return report(field, "invalid", { reason: "Each config field needs a key." });
      }

      const key = field.get("key");

      if (reserved.has(key)) report(field.get("key", true), "reserved", { key });

      for (const property of ["default", "description"]) {
        if (privateEndpoint(field.get(property))) report(field.get(property, true), "endpoint");
      }

      if (field.has("env") && !validEnvironmentKey(field.get("env"))) {
        report(field.get("env", true), "environment", { key: field.get("env") });
      }
    }

    function checkTextFields(item, fields) {
      for (const field of fields) {
        if (!item.has(field) || nonEmpty(item.get(field))) continue;

        report(item.get(field, true), "invalid", { reason: `${field} must be a non-empty string.` });
      }
    }

    function checkWeb(web) {
      if (web === undefined) return;

      if (!isMap(web)) return report(web, "web");

      if (!nonEmpty(web.get("entry"))) report(web.get("entry", true) ?? web, "web");

      checkTextFields(web, ["export", "styles"]);

      if (web.has("canvas") && !["scene", "chat"].includes(web.get("canvas"))) {
        report(web.get("canvas", true), "canvas");
      }
    }

    function checkRole(role, inputs) {
      if (!isMap(role) || !Object.hasOwn(contracts, role.get("kind"))) {
        return report(role, "invalid", { reason: "Declare a supported runtime interface kind." });
      }

      checkTextFields(role, ["className", "entry", "export"]);
      checkWeb(role.get("web", true));

      if (privateEndpoint(role.get("description"))) report(role.get("description", true), "endpoint");

      const supplied = new Set();
      const required = list(role, "required");
      const dependencies = [...required, ...list(role, "optional")];

      for (const item of dependencies) {
        const key = serviceName(item?.value);
        const paired = ["output", "action"].includes(role.get("kind")) && key === "input" && required.includes(item);

        if (paired && !inputs.has(transport(role))) report(item, "pair");

        if (!services.has(key) && !paired) report(item, "dependency", { key });

        if (supplied.has(key)) report(item, "duplicate", { key });

        supplied.add(key);
      }

      if (supplied.has("assetJobs") && !supplied.has("assets") && !supplied.has("artifacts")) {
        report(role, "invalid", { reason: "assetJobs requires assets or artifacts." });
      }

      for (const field of list(role, "config")) checkField(field);

      const keys = list(role, "environmentKeys");

      for (const item of keys) {
        const key = item?.value;

        if (!validEnvironmentKey(key) || key !== key.toUpperCase()) {
          report(item, "environment", { key });
        }
      }

      if (keys.length && !supplied.has("env")) {
        report(role.get("environmentKeys", true), "invalid", {
          reason: "Declare env in required or optional to receive an environment view.",
        });
      }
    }

    return {
      Program() {
        for (const error of document.errors) report(error, "invalid", { reason: error.message });

        if (document.errors.length) return;

        if (privateEndpoint(document.get("description"))) report(document.get("description", true), "endpoint");

        const roles = document.get("interfaces", true);

        if (document.get("schemaVersion") !== 1 || !isSeq(roles) || !roles.items.length) {
          return report(roles, "invalid", { reason: "Expected schemaVersion 1 and at least one interface." });
        }

        const inputs = new Set(roles.items
          .filter((role) => isMap(role) && role.get("kind") === "input")
          .map(transport)
          .filter(Boolean));

        for (const role of roles.items) checkRole(role, inputs);
      },
    };
  },
};
