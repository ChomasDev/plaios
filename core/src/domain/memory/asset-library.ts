/** A named record in one owner’s collection. Storage ids are assigned by the provider. */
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

/**
 * One revocable collection. Callers never select an owner, namespace, path or URL.
 * A named reference can create a relation without revealing the target record.
 */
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

/** Host-only extension of a memory provider. The operator assigns the namespace. */
export interface AssetLibraryProvider {
  openAssets(scope: { ownerId: string; namespace: string }): AssetLibrary;
}
