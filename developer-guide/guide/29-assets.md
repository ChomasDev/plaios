---
id: assets
part: Superpowers
title: Attachments, media jobs and downloads
tagline: Read one message, work in one collection and hand back a link that Main can revoke.
---
A drawing tool needs the current sketch, a place for its drafts and a way to deliver an export. These are three different permissions. Keep only the ones you need. They do not add a new interface kind.

## Choose a contract

| Need | Declaration | Authority |
|---|---|---|
| An image the owner just attached | `permissions: ["attachments.read"]` on the runtime capability | `context.attachments` for that direct [action](#action) call only |
| Reusable records and images | `required: [assets]` on the YAML interface | One `AssetLibrary` bound to the owner and the collection assigned by the operator |
| A finished file to open in Main | `required: [artifacts]` | An `ArtifactPublisher` plus `dataDirectory` for the instance's private intermediate files |
| A media task that outlives the answer | `assetJobs` alongside `assets` or `artifacts` | `AssetJobs.run` temporarily extends access to the component's own media ports |

```ts @plaios/core/domain
export interface AttachmentReader {
  readImage(position: number): Promise<{ bytes: Uint8Array; mediaType?: string } | undefined>;
}
export interface AssetRecord {
  id: string;
  type: string;
  label: string;
  data: Readonly<Record<string, unknown>>;
}

export interface AssetImage {
  id: string;
  recordId: string;
  mimeType: string;
  caption: string;
  role: string;
  metadata: Readonly<Record<string, unknown>>;
  createdAt: Date;
}

export interface AssetUpload {
  bytes: Uint8Array;
  mimeType: string;
  caption?: string | null;
  role?: string | null;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface AssetLibrary {
  list(type: string): Promise<readonly AssetRecord[]>;
  save(record: Omit<AssetRecord, "id"> & { id?: string }): Promise<AssetRecord>;
  remove(id: string): Promise<boolean>;
  link(sourceId: string, targetId: string, relation: string): Promise<void>;
  linkNamed(sourceId: string, label: string, types: readonly string[], relation: string): Promise<boolean>;
  images(recordId: string, role?: string): Promise<readonly AssetImage[]>;
  attach(recordId: string, input: AssetUpload): Promise<AssetImage>;
  readImage(id: string): Promise<{ image: AssetImage; bytes: Uint8Array } | undefined>;
  removeImage(id: string): Promise<boolean>;
}

export interface AssetLibraryProvider {
  openAssets(scope: { ownerId: string; namespace: string }): AssetLibrary;
}
export interface AssetJobs {
  run(work: (signal: AbortSignal) => Promise<void>): Promise<void>;
}
export interface ArtifactInput {
  bytes: Uint8Array;
  name: string;
  mediaType: string;
}

export interface ArtifactPublisher {
  publish(input: ArtifactInput): Promise<{ id: string; url: string }>;
  url(id: string): string;
  remove(id: string): Promise<boolean>;
}
```

An ordinary [memory](#memory) consumer receives no `openAssets`, graph methods, image file names or provider handles. Only the memory provider implements `AssetLibraryProvider`. The host chooses the collection when constructing the consumer, copies arguments and results and checks owner and lifetime on both sides of each request.

## Separate author and operator choices

```yaml agent-os.package.yaml interface
id: drawings.action
kind: action
entry: .
className: Drawings
required: [database, assets, artifacts, assetJobs]
```

```yaml plaios.yaml component selected by the operator
package: "@plaios/drawings"
interface: drawings.action
instanceId: action:drawings
assetNamespace: drawings
```

The operator sets `AGENT_OS_USER_ID` and enables a memory provider with collection support. Only the operator's component record may grant `assetNamespace`. Never request it as a constructor setting, a manifest default, a tool argument or a value from a model. Choose a unique lowercase name matching `^[a-z][a-z0-9-]{0,62}$`. The host reserves `host`, `plaios-chat`, `user-memory`, `chat-history`, `protocol` and `night-reflection`. Disabled components still reserve their names. A replacement from a different package or interface does not inherit the grant.

The same collection remains available to the same owner when the operator explicitly reassigns it. Private exports and intermediate files also depend on package, interface and instance id. Upgrading a package version alone preserves these links. Never assign unowned legacy rows to the first user who signs in.

## Work with the current message

Use `attachment:1` for the first image. Number images only, starting at one. Use the optional reader for bytes and validate the MIME type, dimensions and format before processing. Never accept a server path, metadata path, arbitrary URL or previously retained reader. The host gives the reader only to the owner's directly selected capability. Guests, nested tools, proactive requests and the approval provider receive no images through this port. The reader expires on return, cancellation or turn completion.

```ts src/save-reference.ts
import type { AssetLibrary, CapabilityExecutionContext } from "@plaios/core/domain";

export async function saveReference(
  assets: AssetLibrary,
  context: CapabilityExecutionContext,
  recordId: string,
) {
  const image = await context.attachments?.readImage(1);
  if (!image?.mediaType) throw new Error("Attach one image to the message");

  // This provider validates image format and dimensions before storing it.
  return assets.attach(recordId, {
    bytes: image.bytes,
    mimeType: image.mediaType,
    role: "reference",
  });
}
```

Main accepts up to ten files per message, 25 MiB each and 50 MiB in total. The image reader supports PNG, JPEG, GIF and WebP. The [approval](#approvals) identity includes an ordered digest of the snapshots. On an approved retry attach the same images in the same order. Uploading a different image under the same name creates a new request.

## Persist work and deliver the result

- Use `list` to obtain provider ids. `save` returns the assigned id. Update only the same record. Keep identity, paths, credentials and internal graph fields out of application data. `link` connects two records in this collection. `linkNamed` returns a boolean for one unambiguous owner entity without returning that entity.
- The graph provider limits each image to 25 MiB. Image metadata allows up to 32 string values of 16,384 characters each with bounded, non-reserved keys. The graph's own web upload has a separate 700 KiB limit.
- Save the operation, idempotency key and provider handle in your scoped [database](#database) before reporting queued work. Start `assetJobs.run` from the active owner call or from `initialize()` during authorized recovery. Handle admission failure. Await the entire task inside the callback, honor its signal and cancel it in `close()`. The host allows 32 concurrent jobs per instance. Nested jobs and jobs started from an expired turn are rejected. The callback cannot reopen a finished turn, invoke tools on its behalf or reuse an attachment reader.
- Resume polling a known provider handle after restart. Mark an uncertain submission for review. Avoid resubmitting a paid operation when you cannot prove its previous result.
- Publish a complete `Uint8Array` with a plain file name and a supported media type. Persist the returned id and use `artifacts.url(id)` on demand. A link does not grant authorization. Main checks the active instance and owner on download. A disabled or replaced instance stops serving its links. Delete an obsolete publication with `remove(id)`.
- The host accepts up to 128 MiB per publication. It serves raster images, MP4/WebM video and MPEG/MP4/WAV/Ogg audio inline. PDF, plain text and CSV download as attachments. HTML and SVG are rejected. Relative links belong to Main's authenticated origin. A paired [display](#output-video) uses its own format and allowed media origins. Never forward an admin credential to a screen.

## Negative tests

Prove that a second owner, a guest, another namespace and a stale service view cannot use the record. Check an expired reader, changed attachment, cancellation before publication, crash recovery without duplicate work, unknown MIME type, invalid byte range and a disabled producer. Run `pnpm test:integration` with the real host, database and memory provider in a temporary profile.
