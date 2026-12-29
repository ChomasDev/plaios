import type {
  Capability,
  CapabilityManifest,
  CapabilityResult,
  UIComponentSpec,
} from "@plaios/core/domain";

import { findChapter, GUIDE } from "./guide/index.js";
import type { Chapter } from "./guide/chapter.js";

export { GUIDE, PARTS } from "./guide/index.js";
export type { Chapter, Part } from "./guide/chapter.js";

export interface DeveloperGuideInput {
  /** A chapter id or interface kind, or null for the table of contents. */
  chapter: string | null;
}

export interface DeveloperGuideOutput {
  summary: string;
  chapters?: Array<Pick<Chapter, "id" | "title" | "tagline" | "kinds">>;
}

const manifest: CapabilityManifest = {
  id: "agent-os.developer-guide",
  version: "1.0.0",
  name: "read_developer_guide",
  description: "Read the PLAIOS plugin authoring guide. Start generation with chapter generator for a checklist, template and validation commands. Use plugins for existing packages, a kind for its contract, or null for all chapters.",
  inputSchema: {
    type: "object",
    properties: {
      chapter: {
        type: ["string", "null"],
        description: "Chapter id (generator, plugins, injection, main-directory, canvas, chat-components, voice, output-video, missions, learning…), interface kind (events, approvals, context…) or null for the index.",
      },
    },
    required: ["chapter"],
    additionalProperties: false,
  },
  tags: [
    "docs", "developer", "guide", "plugin", "package", "create", "generate", "build",
    "manifest", "capability", "contracts", "scaffold", "lint", "plaios", "canvas", "openui", "voice",
  ],
  examples: [
    { request: "Generate a new PLAIOS plugin", arguments: { chapter: "generator" } },
    { request: "How do I write a new input for PLAIOS?", arguments: { chapter: "input" } },
    { request: "How do I offer an action on Canvas without loading a page?", arguments: { chapter: "canvas" } },
    { request: "What chapters does the developer guide have?", arguments: { chapter: null } },
  ],
  execution: { timeoutMs: 5_000, idempotent: true },
};

const DOCS = `Read this guide to create, change or understand PLAIOS plugins. For an installed tool's usage, use read_capability_docs.

Start a generator with \`{"chapter":"generator"}\`. Read the linked chapters for the package, constructor, boundaries and each kind before writing code. Use \`{"chapter":"quickstart"}\` for a tested example and \`{"chapter":"ship"}\` for validation. Never skip a failed check or assume permission to publish.

Use \`{"chapter":null}\` for the index. A chapter id or kind opens its Markdown. For example, read events, approvals, context, main-directory, canvas, chat-components, voice, output-video, missions, learning or plugins. The same chapters appear on the Developer Guide page.`;

export class DeveloperGuideCapability implements Capability<DeveloperGuideInput, DeveloperGuideOutput> {
  readonly manifest = manifest;

  uiComponents(): readonly UIComponentSpec[] {
    return [];
  }

  docs(): string {
    return DOCS;
  }

  async execute(input: DeveloperGuideInput): Promise<CapabilityResult<DeveloperGuideOutput>> {
    if (!input || (input.chapter !== null && typeof input.chapter !== "string") ||
        !Object.hasOwn(input, "chapter") || Object.keys(input).length !== 1) {
      return {
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "Pass only chapter, a chapter id, interface kind or null.",
          retryable: false,
        },
      };
    }

    const id = input.chapter?.trim();
    if (!id) {
      const chapters = GUIDE.map(({ id, title, tagline, kinds }) => ({
        id,
        title,
        tagline,
        ...(kinds && { kinds: [...kinds] }),
      }));
      const lines = chapters.map(({ id, title, tagline, kinds }) => {
        const aliases = kinds && !kinds.some((kind) => kind === id) ? ` (${kinds.join(", ")})` : "";

        return `- ${id}${aliases} — ${title}. ${tagline}`;
      });
      const summary = `The guide has ${chapters.length} chapters. Start plugin generation with generator.\n${lines.join("\n")}`;

      return { success: true, data: { summary, chapters } };
    }

    const chapter = findChapter(id);
    if (!chapter) {
      return {
        success: false,
        error: {
          code: "UNKNOWN_CHAPTER",
          message: `Unknown chapter. Choose one of ${GUIDE.map((item) => item.id).join(", ")}.`,
          retryable: false,
        },
      };
    }

    const summary = `# ${chapter.title}\n_${chapter.tagline}_\n\n${chapter.markdown.trim()}`;

    return { success: true, data: { summary } };
  }
}
