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
import { Facts } from "./components/feedback.js";
import { Input } from "./components/input.js";
import { Label } from "./components/label.js";
import { Segmented } from "./components/segmented.js";
import { Switch } from "./components/switch.js";
import { Textarea } from "./components/textarea.js";
import { fromDraft, humanize, parseJson, toDraft, toJson, type Draft } from "./configuration-fields.js";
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

const SAVED_MS = 1_800;
/** Up to this many fields stay on the page together; beyond it the untouched optional ones fold away. */
const FIELDS_IN_VIEW = 5;
const views = [
  { value: "form", label: "Campi" },
  { value: "json", label: "JSON" },
] as const;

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
    setError("");
  }

  useEffect(() => {
    resetDraft();
    setStatus("idle");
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
      window.setTimeout(() => setStatus("idle"), SAVED_MS);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Impossibile salvare le impostazioni",
      );
      setStatus("idle");
    }
  }

  function edit(field: ConfigField, value: string | boolean): void {
    if (field.type === "secret") setReplacements((previous) => ({ ...previous, [field.key]: value }));
    else setChanges({ ...draft, [field.key]: value });

    setDirty(true);
    setStatus("idle");
  }

  const declared = new Set(fields.map((field) => field.key));
  const extraKeys = Object.keys(component.config).filter(
    (key) => !declared.has(key),
  );
  const ordered = (mode === "form" ? [...fields] : secrets).sort(
    (a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)),
  );
  const { first, rest } = splitFields(ordered, original);

  function row(field: ConfigField) {
    return (
      <FieldInput
        key={field.key}
        field={field}
        value={field.type === "secret" ? replacements[field.key] : draft[field.key]}
        original={original[field.key]}
        onChange={(value) => edit(field, value)}
      />
    );
  }

  return (
    <Card data-slot="configuration" className="@container">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <CardTitle>Impostazioni</CardTitle>
          <CardDescription>
            {fields.length
              ? "Un campo vuoto usa la variabile d’ambiente o il valore predefinito."
              : "Modifica le impostazioni in JSON."}
            {secrets.length > 0 ? " Le credenziali salvate restano finché non le sostituisci." : null}
          </CardDescription>
        </div>
        {fields.length ? (
          <Segmented label="Modalità di modifica" value={mode} options={views} onChange={switchMode} />
        ) : null}
      </CardHeader>
      <CardContent>
        <form
          className="min-w-0"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={!onSaveConfig || status === "saving"} className="min-w-0">
            {mode === "json" ? (
              <Textarea
                value={json ?? toJson(original)}
                onChange={(event) => {
                  setJson(event.target.value);
                  setDirty(true);
                  setStatus("idle");
                }}
                spellCheck={false}
                className="my-3 min-h-80 resize-y font-mono text-[13px]"
                aria-label="Configurazione del componente in JSON"
              />
            ) : null}
            <div className="divide-y">{first.map(row)}</div>
            {rest.length ? (
              <details className="border-t pt-4">
                <summary className="w-fit rounded-md text-sm font-medium text-muted-foreground hover:text-foreground">
                  {rest.length === 1 ? "Un’altra impostazione" : `Altre ${rest.length} impostazioni`}
                </summary>
                <div className="divide-y">{rest.map(row)}</div>
              </details>
            ) : null}
            {mode === "form" && extraKeys.length ? (
              <p className="pt-3 text-sm text-muted-foreground">
                Passa a JSON per modificare anche {extraKeys.join(", ")}.
              </p>
            ) : null}
          </fieldset>
        </form>
      </CardContent>
      {dirty || error || status !== "idle" || !onSaveConfig ? (
        <CardFooter className="sticky bottom-0 z-10 flex-wrap justify-between gap-3 border-t bg-background py-3">
          <p
            className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
            role={error ? "alert" : "status"}
          >
            {error || saveLabel(Boolean(onSaveConfig), status, dirty)}
          </p>
          {onSaveConfig && status !== "saved" ? (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={resetDraft} disabled={status === "saving" || !dirty}>
                Annulla
              </Button>
              <Button onClick={() => void save()} disabled={status === "saving" || !dirty}>
                {status === "saving" ? "Salvataggio…" : "Salva impostazioni"}
              </Button>
            </div>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}

function saveLabel(editable: boolean, status: string, dirty: boolean): string {
  if (!editable) return "Sola lettura";

  if (status === "saved") return "Impostazioni salvate";

  return dirty ? "Modifiche da salvare" : "";
}

/** What the reader must fill in or has already set comes first. */
function splitFields(fields: readonly ConfigField[], saved: Record<string, unknown>) {
  const first = fields.filter(({ key, required, type }) => required || type === "secret" || saved[key] !== undefined);
  const rest = fields.filter((field) => !first.includes(field));

  if (first.length + rest.length <= FIELDS_IN_VIEW) return { first: [...first, ...rest], rest: [] };

  const room = Math.max(0, FIELDS_IN_VIEW - first.length);
  return { first: [...first, ...rest.slice(0, room)], rest: rest.slice(room) };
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
  const label = (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id} className="block">
        {humanize(field.key)}
        {field.required ? <span className="ml-2 font-normal text-muted-foreground">obbligatorio</span> : null}
      </Label>
      {field.description ? (
        <p className="text-[13px] leading-5 text-pretty text-muted-foreground">{field.description}</p>
      ) : null}
    </div>
  );

  if (field.type === "boolean") {
    return (
      <div className="flex items-start justify-between gap-6 py-4">
        {label}
        <Switch id={id} checked={typeof value === "boolean" ? value : field.default === true} onChange={onChange} />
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
    ? "Nuovo valore"
    : hasDefault ? String(field.default) : "";

  return (
    <div className="grid gap-x-8 gap-y-2.5 py-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {label}
      <div className="min-w-0 space-y-1.5">
        {multiline ? (
          <Textarea
            id={id}
            value={text}
            placeholder={placeholder}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            className="min-h-28 resize-y font-mono text-[13px] leading-5"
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
        {field.env ? (
          <p className="text-[13px] text-muted-foreground">
            Dall’ambiente: <code className="font-mono text-xs">{field.env}</code>
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function InstanceSummary({
  component,
}: {
  component: ComponentInstance;
}) {
  return (
    <details data-slot="instance-summary" className="h-fit">
      <summary className="rounded-md text-sm font-medium text-muted-foreground hover:text-foreground">
        Dettagli tecnici
      </summary>
      <Facts
        className="mt-4 max-w-2xl"
        items={[
          { label: "ID configurazione", value: component.instanceId },
          { label: "Interfaccia", value: component.id },
          { label: "Tipo", value: component.kind },
          { label: "Pacchetto", value: component.packageId ?? component.id.split(".")[0] ?? component.id },
          { label: "Versione", value: component.version ?? "Area di lavoro" },
        ]}
      />
    </details>
  );
}

export function CapabilityMicrofrontend({
  component,
  onSaveConfig,
}: MicrofrontendProps) {
  return (
    <MicrofrontendFrame
      component={component}
      title={component.title ?? humanize(component.packageId ?? component.id.split(".")[0] ?? component.id)}
      description="Le impostazioni di questo componente."
    >
      <div className="max-w-4xl space-y-8">
        <ConfigurationEditor
          component={component}
          onSaveConfig={onSaveConfig}
        />
        <InstanceSummary component={component} />
      </div>
    </MicrofrontendFrame>
  );
}
