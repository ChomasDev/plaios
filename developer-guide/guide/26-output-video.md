---
id: output-video
part: Superpowers
title: Output Video and paired screens
tagline: Keep chat or voice as the primary reply. Send a temporary visual aid only to an authorized receiver.
---
`@plaios/output-video` exposes `output-video.output`. Its `VideoOutput` implements `OutputInterface`, `DisplayOutput`, `Capability` and `MainContributor`. It requires `database`, optionally uses `events` and needs a configured owner. The channel is `video` with `companion: true`. The host opens the receiver separately and excludes companion outputs from text routing. Ordinary `write()` rejects delivery.

## Route by trusted origin

For “Show the shopping list on the TV”, keep the primary answer on the original channel and select `video.present` (`show_on_screen`) through discovery. Supply only the confirmed content.

```json show_on_screen arguments
{
  "content": {
    "kind": "list",
    "title": "Shopping",
    "items": ["Bread", "Milk"]
  }
}
```

The host supplies the authenticated owner, channel, original request, device and room from the input. A model cannot choose a recipient, frame id, shared flag or expiry. `DisplayOutput.present(content, origin, { shared, signal })` is the display contract. Select the capability for the agent to invoke directly. An action calling another tool during a turn loses the trusted original text and channel. Copying metadata cannot restore that authority. Never pass `video` as `outputChannel` or `additionalOutputs`.

A binding must match the channel, its configured device and room restrictions and the audience. A shared TV requires an explicit, unambiguous owner request on the original turn. A mere TV mention or a negated instruction is insufficient. Reject guests, unknown origins and zero or multiple matches. Never guess a screen or silently redirect to a different audience.

| Origin | Example binding and check |
|---|---|
| Desktop | Bind `desktop` and the configured device, normally `mac`. Keep the Mac command connection on port 4777 separate. |
| Echo to TV | Bind `voice-echo` and mark the TV shared. The [Echo input](#voice) must recognize the enrolled owner and allow `video.present`. Filter by room only if configured on the input. The Android TV receiver cannot wake the TV. |
| Live Voice | Bind `voice-live` and the actual profile, such as `iphone`, `rayban-meta` or `even-g2`. The iPhone displays the card for all three. Keep its receiver in the foreground. |
| Mac web chat | Bind `web` with `mac` when the web client reports that label. A client label helps routing and cannot grant permission. |

[Live Voice and Echo](#voice) use the protected catalog. Keep the provider key, device connection and screen pairing credentials separate. The display service never connects to a microphone or speaks a reply.

## Implement a passive display

The display implementation receives a trusted origin. The model supplies only `DisplayContent`. The receiver sees only the resulting `DisplayFrame`.

```ts @plaios/core/domain
export type DisplayContent =
  | { kind: "clear" }
  | { kind: "text"; title: string; body: string }
  | { kind: "list"; title: string; items: readonly string[] }
  | { kind: "chart"; title: string; values: readonly { label: string; value: number }[] }
  | { kind: "image" | "video"; title: string; url: string };

export type DisplayFrame = DisplayContent & { id: string; expiresAt: string };

export interface DisplayOrigin {
  channel: string;
  device?: string;
  room?: string;
  userId: string;
  originalText: string;
}

export interface DisplayOutput {
  present(
    content: DisplayContent,
    origin: DisplayOrigin,
    options: { shared: boolean; signal?: AbortSignal },
  ): Promise<{ delivered: boolean; reason?: string }>;
}
```

## Pair a passive receiver

The operator creates a binding on the owner page and issues an eight-digit single-use code valid for five minutes. Serve the receiver on a dedicated trusted HTTPS origin. Its backend defaults to `127.0.0.1:4788` behind a private proxy. Set `publicUrl` to the origin and configure TLS on the proxy. This is separate from the [webPort management view](#pages). Keep pairing data and revocable receiver credentials out of URLs, logs, frames and prompts.

| Request | Receiver behavior |
|---|---|
| `POST /api/pair` | Send a JSON object with the string `code`. Preserve leading zeros. Store the returned credential privately. |
| `GET /api/frame?after=<last-frame-id>` | Keep one poll open. Omit `after` initially. A 204 means idle. Validate the frame and ignore expired or already dismissed ids. |
| `POST /api/ack` | Send `{"id":"<frame-id>"}` after accepting it. A 409 means the frame has changed. |
| `POST /api/unpair` | Send `{}`, revoke the credential and remove local state. |

Use bearer authentication after pairing. Do not follow redirects with credentials. Re-pair on 401 and bound transient retries. A `DisplayFrame` has `id`, UTC `expiresAt` and a typed `kind`. Render only `clear`, plain `text`, `list`, numeric `chart`, `image` or `video`. No HTML, scripts or tool execution. Media requires an exact HTTPS origin in `allowedMediaOrigins` and a separate fetch without credentials. Empty disables media. Clear expired content locally even when offline.

The defaults are `ttlSeconds: 90` and `ackTimeoutMs: 5000`. A confirmed acknowledgement means the receiver accepted the frame. It cannot prove a person saw it or playback completed. On `ACK_TIMEOUT`, keep the primary reply and report uncertainty without automatic resending. Test single-use pairing, revocation, ambiguous routing, a guest, an explicit TV request, an expired frame, untrusted media and a lost acknowledgement with local doubles.
