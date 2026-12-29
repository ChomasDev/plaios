/**
 * The message's images in display order, starting at one. Returned bytes are a
 * detached snapshot. Only the active call may use this handle.
 */
export interface AttachmentReader {
  readImage(position: number): Promise<{ bytes: Uint8Array; mediaType?: string } | undefined>;
}
