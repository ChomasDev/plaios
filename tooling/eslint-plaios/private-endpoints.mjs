import { BlockList, isIP } from "node:net";

import { stringValue } from "./static-value.mjs";

const privateHosts = new BlockList();
privateHosts.addSubnet("10.0.0.0", 8);
privateHosts.addSubnet("100.64.0.0", 10);
privateHosts.addSubnet("169.254.0.0", 16);
privateHosts.addSubnet("172.16.0.0", 12);
privateHosts.addSubnet("192.168.0.0", 16);
privateHosts.addSubnet("fc00::", 7, "ipv6");
privateHosts.addSubnet("fe80::", 10, "ipv6");

function isPrivateHost(host) {
  const family = isIP(host);

  return family !== 0 && privateHosts.check(host, family === 4 ? "ipv4" : "ipv6");
}

// Model instructions can leak a real endpoint even when no connection is made.
export function privateEndpoint(text) {
  if (typeof text !== "string") return false;

  if (isPrivateHost(text.trim())) return true;

  const hosts = /\b(?:https?|wss?|tcp|ssh):\/\/(?:[^@\s/]+@)?(?:\[([a-f0-9:.]+)\]|(\d{1,3}(?:\.\d{1,3}){3}))(?![\w.-])/gi;

  for (const match of text.matchAll(hosts)) {
    if (isPrivateHost(match[1] ?? match[2])) return true;
  }

  // SSH examples and prompts often contain a bare host. Preserve CIDR ranges,
  // version strings and DNS labels containing an IP-shaped substring.
  const addresses = /(?<![\w.-])(?:\b(\d{1,3}(?:\.\d{1,3}){3})|\[([a-f0-9:.]+)\])(?![\w-]|\.\w|\/\d{1,3}\b)/gi;

  for (const match of text.matchAll(addresses)) {
    if (isPrivateHost(match[1] ?? match[2])) return true;
  }

  return false;
}

export const endpointMessage = "Read private endpoints from configuration. Use example.org or 192.0.2.1 in prompts.";

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: { endpoint: endpointMessage },
  },
  create(context) {
    const source = context.sourceCode;

    function check(node) {
      const value = node.type === "TemplateLiteral"
        ? node.quasis.map((part, index) =>
          part.value.cooked + (stringValue(source, node.expressions[index]) ?? "")
        ).join("")
        : stringValue(source, node);

      if (privateEndpoint(value)) context.report({ node, messageId: "endpoint" });
    }

    return {
      Literal: check,
      TemplateLiteral: check,
      'BinaryExpression[operator="+"]': check,
    };
  },
};
