---
id: env
part: The components
title: The environment
tagline: Name each setting you need. Keep credentials inside the provider and the consuming operation.
kinds: env
---
For a single setting, declare a [config field](#config) with an `env` fallback. The host resolves the field before construction. To read through `options.env` directly, also declare the `env` service under `required` or `optional`.

```yaml consuming interface
required: [env]
environmentKeys: [FORECAST_REGION]
config:
  - key: apiKey
    env: WEATHER_API_KEY
    type: secret
    required: true
```

A consumer's view allows the union of `environmentKeys` and that interface's `config[].env` names. Here the constructor can use `options.apiKey` and `options.env.getOrDefault("FORECAST_REGION", "local")`. Entries in `environmentKeys` must match `^[A-Z_][A-Z_0-9]*$`. A `config[].env` name also accepts lowercase letters. Use exact names. No wildcards or prefixes. `PLAIOS_ADMIN_*` is reserved for the host in any case. Lint rejects `environmentKeys` without an `env` service declaration.

```ts @plaios/core/domain
export interface Environment {
  get(key: string): string | undefined;
  getRequired(key: string): string;
  getOrDefault(key: string, fallback: string): string;
  has(key: string): boolean;
  getAll(): Record<string, string>;
}
```

An undeclared key looks missing. `getRequired` throws and `getAll` contains only allowed, present values. Do not log or forward even that subset. Never bypass the view with `process.env`, a dotenv file, a subprocess or an administrative API. Ask only for keys the plugin actually needs.

## Starting a worker

Use named imports from `node:child_process` with an explicit child environment. Use an empty object if no values are needed. Never copy the process environment or the entire injected view. Specify `env` after any options spread and prevent Node workers from inheriting parent runtime flags.

```ts isolated local worker
import { fork } from "node:child_process";

const worker = fork(new URL("./worker.js", import.meta.url), [], {
  cwd: privateDirectory,
  execArgv: [],
  env: {},
  stdio: ["ignore", "ignore", "ignore", "ipc"],
});
```

Check the actual child with a synthetic key that must be absent. A third-party SDK can merge its own values after receiving your options. Enforce the same restrictions at its launch hook when available. Stop the worker and clean up its private directory on startup failure, shutdown and reload.

## Providing environments

`@plaios/env-node` provides process, dotenv, map and composite sources. An environment interface declaring `required: [env]` is a trusted composition and receives `providers`, an array of other loaded `Environment` views. The source views filter reserved host names even in `getAll()`. Ordinary consumers receive no provider list. Only a class registered exclusively as an environment provider may read `process.env`. The host chooses the composite when available, otherwise the first environment.

The contract is synchronous. Keep remote retrieval outside synchronous getters. Test absent required settings, fallback precedence, undeclared-key access, reserved names and redaction in errors, pages and [agent docs](#ai-docs).
