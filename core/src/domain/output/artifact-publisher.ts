/** A completed file. The caller cannot select its storage path or recipient. */
export interface ArtifactInput {
  bytes: Uint8Array;
  name: string;
  mediaType: string;
}

/** Owner-only download links are relative to the authenticated host. */
export interface ArtifactPublisher {
  publish(input: ArtifactInput): Promise<{ id: string; url: string }>;
  url(id: string): string;
  remove(id: string): Promise<boolean>;
}
