---
id: voice
part: Superpowers
title: Voice inputs, Echo and displays
tagline: Keep speech, speaker identity and screen routing separate when a spoken request can invoke a tool.
---
An owner says “Mostra la lista della spesa sulla TV”. The input supplies the current utterance and its trusted origin. A tool can read the owner's list and `video.present` can show confirmed items on one matching shared screen. Keep the spoken answer even if pairing or delivery fails. A voice profile, room label or model-generated transcript field cannot prove who is speaking.

## Choose the adapter

| Interface | Role and declared services | Preconditions |
|---|---|---|
| `voice-live.input` | `VoiceLiveInput` implements `InputInterface`. Requires `discovery`. Optional `memory`, `system2` and `env`. | Open the authenticated dashboard on HTTPS or localhost. Allow the microphone and WebRTC. |
| `voice-echo.input` | `VoiceEcho` implements `InputInterface` and `OutputInterface`. Requires `discovery` and `system2`. Optional `memory` and `env`. | A reachable Echo running `echo-dot-assist`, Wyoming and the configured host and port. |
| `voice-echo.output` | A paired output using the same `VoiceEcho` class. Requires `input`, `discovery` and `system2`. Optional `memory` and `env`. | Configure and start the matching input. Set `config.inputInstance` on the output if multiple inputs match. |
| `output-video.output` | [Companion display](#output-video) with `video.present`. Requires `database`. Optional `events`. | Configure the owner and pair a receiver. Choose one binding matching the origin and audience. |

Both voice adapters need an OpenAI key to start a voice conversation. Configure `PLAIOS_VOICE_API_KEY` or its fallback `OPENAI_API_KEY` through the declared settings. Keep the key on the server. Audio reaches the voice provider. Optional memory can also supply personal context to Live Voice. Tell the operator what leaves the machine before enabling these features.

## Live Voice in the browser

The authenticated page starts a session for `voice-live`. Realtime uses a short-lived client secret. GPT-Live negotiates its WebRTC offer through the server. A saved `voice_` id with the default model selects GPT-Live. Realtime calls tools through the protected [catalog](#discovery). GPT-Live delegates general tool requests, including screen presentation, to System 2. Configure that service for those requests even though the input can start without it.

Only the host's identified `ownerId` enables personal tools and memory. Without one, the browser can hold an audio conversation. Require a live session and the current user transcript before tool execution. An interrupted or expired turn cannot reuse another utterance. Keep the session key out of model arguments, logs and memory.

Choose the display origin before the call. A fixed `VOICE_LIVE_DEVICE` takes precedence over the browser selection. Match `VOICE_LIVE_ROOM` if set. The phone can display a card for `iphone`, `rayban-meta` or `even-g2`. Select Bluetooth audio separately. Keep the receiver visible and the phone unlocked. The plugin cannot pair glasses, draw on their lenses or wake a suspended receiver.

### Let the host hold the call

The button in the corner of PLAIOS keeps a call open while the owner uses other pages. Its window can be moved, or taken out of the browser tab. A voice input offers this by exporting `startCall` from its web module, next to the default page. The host draws the window. The package runs the call.

```ts web/index.tsx
export const startCall: StartCall<Bridge> = ({ data, screen, onChange }) => new Call(data, { screen, onChange });
```

`StartCall`, `CallState`, `CallScreen` and `LiveCall` come from `@plaios/microfrontend`. Call `onChange` with `connecting`, `live` or `ended`, the lines said so far and an error to read. Return `mute`, `end` and `levels`, from 0 to 1, which the host reads many times a second. Set `configured: true` in `microfrontendData` once a call can start. Until then the host uses the browser's own dictation.

`screen.apps` lists the titles of the apps that can open next to the call. `screen.open(app, about)` and `screen.close(app)` return `false` for an unknown title. Live Voice gives the model one tool, `plaios_window`, limited to those titles. It shows a page and never changes data.

`screen.agents` is present when the page can run agents. `start(task)` opens one with that task and nothing else from the call, so the task must stand on its own. `show()` opens the latest one and returns `false` when there is none. The agent goes on after the call. A request that runs inside the call should stop when the owner speaks again.

## Echo in a shared room

Set `VOICE_ECHO_HOST`. The Wyoming port defaults to 16700. Configure `PROTO=wyoming` and `ARGS="-D"` in the device's `hassmic.conf`. The input manages the audio session and delegates through its own catalog view. The optional paired output speaks announcements in the current conversation or separately. Anyone nearby can hear the speaker. Never assume a private destination.

1. Configure `AGENT_OS_USER_ID` on the host. Open the protected Echo page and enrol the owner. The first recognition setup may download the checked speaker model. Speaker matching runs locally. A missing model, missing profile, weak match or short utterance leaves the speaker a guest.
2. Restrict `ownerCapabilities` and `guestCapabilities` to the needed capability ids. Review the guest defaults of `home-assistant.control` and blocked domains `lock,cover,camera`. Use `none` for no guest tools. Check scripts and scenes for indirect effects. Guests have separate context, no owner memories and no display permission.
3. For a TV, allow `video.present` for the owner and pair a shared receiver with channel `voice-echo`. Match `VOICE_ECHO_DEVICE` and `VOICE_ECHO_ROOM` when configured. Without those labels, leave the corresponding filters empty. Require a clear, current request to show something on the TV. The receiver cannot wake the TV.
4. Send calls through `capabilityDiscovery.get` with the verified user, original utterance and cancellation. Respect [pending approvals](#approvals). Direct the owner to Main and wait for a fresh authorized turn. Never retry a pending or denied action automatically.

## Share audio code safely

`@plaios/voice-profile` is a [shared library](#boundaries). Its two public subpaths are `@plaios/voice-profile/profile` for voice settings such as `MORBIDA` and `outputVoice`, and `@plaios/voice-profile/effect` for `createVoiceEffect(rate)`. Create one filter per audio stream and discard it on disconnect. The speech setting `profile: morbida` changes playback. It grants no identity or device permissions.

Declare the library as a dependency when using those exports. Leave it out of `components`. Neither voice plugin imports the other or Output Video. Use fake audio, speaker scores, provider responses, catalog and receiver in tests. Cover owner and guest turns in sequence, a stale transcript, a missing service, an approval, two possible displays, a lost acknowledgement and cleanup.
