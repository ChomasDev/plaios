"use client";

import { useEffect, useState } from "react";
import { Button } from "./components/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./components/card.js";
import { Input } from "./components/input.js";
import { Label } from "./components/label.js";
import { Textarea } from "./components/textarea.js";
import { cn } from "./lib/utils.js";
import { MicrofrontendFrame } from "./frame.js";
import type {
  ComponentInstance,
  ConfigField,
  MicrofrontendProps,
} from "./types.js";

export interface ConfigurationEditorProps {
  component: ComponentInstance;
  onSaveConfig?: MicrofrontendProps["onSaveConfig"];
}

type Draft = Record<string, string | boolean | undefined>;

export function ConfigurationEditor({
  component,
  onSaveConfig,
}: ConfigurationEditorProps) {
  const fields = component.fields ?? [];
  const secrets = fields.filter((field) => field.type === "secret");
  const original = { ...component.config };

  for (const { key } of secrets) delete original[key];

  const [mode, setMode] = useState<"form" | "json">(
    fields.length ? "form" : "json",
  );
  const [changes, setChanges] = useState<Draft>();
  const [json, setJson] = useState<string>();
  const [replacements, setReplacements] = useState<Draft>({});
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [error, setError] = useState("");
  const draft = changes ?? toDraft(original, fields);

  function resetDraft(): void {
    setChanges(undefined);
    setJson(undefined);
    setReplacements({});
    setDirty(false);
  }

  useEffect(() => {
    resetDraft();
    setStatus("idle");
    setError("");
  }, [component.instanceId, component.config, component.fields]);

  function current(): Record<string, unknown> {
    const config = json === undefined ? { ...original } : parseJson(json);

    if (mode === "form") return fromDraft(draft, fields, config);

    for (const { key } of secrets) {
      if (Object.hasOwn(config, key)) {
        throw new Error(`Inserisci ${humanize(key)} nel campo riservato sotto l’editor JSON.`);
      }
    }

    return config;
  }

  function switchMode(next: "form" | "json"): void {
    if (next === mode) return;

    setError("");

    try {
      const config = current();

      if (next === "json") setJson(toJson(config));
      else setChanges(toDraft(config, fields));

      setMode(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function save(): Promise<void> {
    if (!onSaveConfig || !dirty || status === "saving") return;

    setError("");

    let config: Record<string, unknown>;
    try {
      config = current();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Valore non valido");
      return;
    }

    for (const { key } of secrets) {
      const value = replacements[key];

      if (typeof value === "string" && value.trim()) config[key] = value;
    }

    setStatus("saving");
    try {
      await onSaveConfig(config);

      resetDraft();
      setStatus("saved");
      window.setTimeout(() => setStatus("idle"), 1_400);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Impossibile salvare le impostazioni",
      );
      setStatus("idle");
    }
  }

  const declared = new Set(fields.map((field) => field.key));
  const extraKeys = Object.keys(component.config).filter(
    (key) => !declared.has(key),
  );
  const ordered = (mode === "form" ? [...fields] : secrets).sort(
    (a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)),
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Impostazioni</CardTitle>
            <CardDescription>
              {fields.length
                ? "Per i campi vuoti valgono la variabile d’ambiente o il valore predefinito."
                : "Modifica le impostazioni in JSON."}{" "}
              {secrets.length > 0 && "Per conservare le credenziali salvate lascia vuoti i campi riservati."}
            </CardDescription>
          </div>
          {fields.length ? (
            <div
              role="tablist"
              aria-label="Modalità di modifica"
              className="inline-flex rounded-lg border p-0.5 text-xs"
            >
              {(["form", "json"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={mode === item}
                  onClick={() => switchMode(item)}
                  className={cn(
                    "rounded-md px-3 py-1 font-medium",
                    mode === item
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item === "form" ? "Campi" : "JSON"}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <form
          className="min-w-0"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={!onSaveConfig || status === "saving"} className="min-w-0 space-y-5">
            {mode === "json" ? (
              <Textarea
                value={json ?? toJson(original)}
                onChange={(event) => {
                  setJson(event.target.value);
                  setDirty(true);
                  setStatus("idle");
                }}
                spellCheck={false}
                className="min-h-96 resize-y font-mono leading-6"
                aria-label="Configurazione del componente in JSON"
              />
            ) : null}
            {ordered.map((field) => (
              <FieldInput
                key={field.key}
                field={field}
                value={field.type === "secret" ? replacements[field.key] : draft[field.key]}
                original={original[field.key]}
                onChange={(value) => {
                  if (field.type === "secret") {
                    setReplacements((prev) => ({ ...prev, [field.key]: value }));
                  } else {
                    setChanges({ ...draft, [field.key]: value });
                  }

                  setDirty(true);
                  setStatus("idle");
                }}
              />
            ))}
            {mode === "form" && extraKeys.length ? (
              <p className="text-xs text-muted-foreground">
                Passa a JSON per modificare anche {extraKeys.join(", ")}.
              </p>
            ) : null}
          </fieldset>
        </form>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-3">
        <p
          className={cn(
            "text-sm",
            error ? "text-destructive" : "text-muted-foreground",
          )}
          role={error ? "alert" : undefined}
        >
          {error || (!onSaveConfig ? "Sola lettura" : dirty ? "Modifiche da salvare" : "")}
        </p>
        <Button
          onClick={save}
          disabled={!onSaveConfig || status === "saving" || !dirty}
        >
          {status === "saving"
            ? "Salvataggio…"
            : status === "saved"
              ? "Salvato"
              : "Salva impostazioni"}
        </Button>
      </CardFooter>
    </Card>
  );
}

function FieldInput({
  field,
  value,
  original,
  onChange,
}: {
  field: ConfigField;
  value: string | boolean | undefined;
  original: unknown;
  onChange(value: string | boolean): void;
}) {
  const id = `config-${field.key}`;
  const secret = field.type === "secret";
  const hasDefault = !secret && field.default !== undefined && field.default !== "";
  const hint = [
    hasDefault ? `Predefinito · ${String(field.default)}` : "",
    field.env ? `Ambiente · ${field.env}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  if (field.type === "boolean") {
    return (
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={typeof value === "boolean" ? value : field.default === true}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <div className="space-y-1">
          <Label htmlFor={id}>{humanize(field.key)}</Label>
          {field.description ? (
            <p className="text-xs leading-5 text-muted-foreground">
              {field.description}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  const text = typeof value === "string" ? value : "";
  const multiline = !secret && (
    (original !== null && typeof original === "object") ||
    text.includes("\n") ||
    /json/i.test(field.description ?? "")
  );
  const placeholder = secret
    ? "Inserisci un nuovo valore per sostituirlo"
    : hasDefault ? String(field.default) : field.env ? `$${field.env}` : "";

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Label htmlFor={id}>{humanize(field.key)}</Label>
        {field.required ? (
          <span className="text-xs font-medium text-destructive">Obbligatorio</span>
        ) : null}
      </div>
      {field.description ? (
        <p className="text-xs leading-5 text-muted-foreground">
          {field.description}
        </p>
      ) : null}
      {multiline ? (
        <Textarea
          id={id}
          value={text}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-28 resize-y font-mono text-xs leading-5"
        />
      ) : (
        <Input
          id={id}
          type={secret ? "password" : field.type === "number" ? "number" : "text"}
          value={text}
          placeholder={placeholder}
          autoComplete={secret ? "new-password" : "off"}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint ? <p className="font-mono text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function toDraft(
  config: Record<string, unknown>,
  fields: readonly ConfigField[],
): Draft {
  const draft: Draft = {};
  for (const { key, type } of fields) {
    const value = config[key];
    if (value === undefined || value === null) continue;
    if (type === "boolean") draft[key] = value === true || value === "true";
    else draft[key] = typeof value === "object" ? toJson(value) : String(value);
  }
  return draft;
}

function fromDraft(
  draft: Draft,
  fields: readonly ConfigField[],
  original: Record<string, unknown>,
): Record<string, unknown> {
  // Start from the saved config so keys the manifest does not declare survive.
  const config: Record<string, unknown> = { ...original };
  for (const { key, type } of fields) {
    const value = draft[key];
    if (typeof value === "boolean") {
      config[key] = value;
      continue;
    }
    const text = value?.trim() ?? "";
    if (!text) {
      delete config[key];
    } else if (type === "number") {
      const number = Number(text);
      if (!Number.isFinite(number)) throw new Error(`Inserisci un numero per ${humanize(key)}`);
      config[key] = number;
    } else if (original[key] !== null && typeof original[key] === "object") {
      try {
        config[key] = JSON.parse(text);
      } catch {
        throw new Error(`Inserisci JSON valido per ${humanize(key)}`);
      }
    } else {
      config[key] = value;
    }
  }
  return config;
}

function parseJson(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (reason) {
    throw new Error(reason instanceof Error ? reason.message : "JSON non valido");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La configurazione deve essere un oggetto JSON");
  }
  return value as Record<string, unknown>;
}

function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function InstanceSummary({
  component,
}: {
  component: ComponentInstance;
}) {
  return (
    <Card className="h-fit">
      <details className="group">
        <summary className="cursor-pointer list-none p-5 marker:hidden [&::-webkit-details-marker]:hidden">
          <CardTitle className="flex items-center justify-between text-base">
            Dettagli tecnici
            <span className="text-muted-foreground transition-transform group-open:rotate-90">›</span>
          </CardTitle>
          <CardDescription className="mt-1.5">Identificatori, interfaccia e versione del pacchetto.</CardDescription>
        </summary>
        <div className="border-t p-5">
          <dl className="space-y-4 text-sm">
            <Field label="ID configurazione" value={component.instanceId} />
            <Field label="Interfaccia" value={component.kind} />
            <Field label="ID interfaccia" value={component.id} />
            <Field
              label="Pacchetto"
              value={component.packageId ?? component.id.split(".")[0] ?? component.id}
            />
            <Field
              label="Versione"
              value={component.version ?? "workspace default"}
            />
          </dl>
        </div>
      </details>
    </Card>
  );
}

export function CapabilityMicrofrontend({
  component,
  onSaveConfig,
}: MicrofrontendProps) {
  return (
    <MicrofrontendFrame
      component={component}
      title={humanize(component.id)}
      description={`Configurazione dell’interfaccia ${component.kind}.`}
    >
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <ConfigurationEditor
          component={component}
          onSaveConfig={onSaveConfig}
        />
        <InstanceSummary component={component} />
      </div>
    </MicrofrontendFrame>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-all font-mono text-xs">{value}</dd>
    </div>
  );
}

function humanize(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[._\s-]+/)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}
