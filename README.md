# NemoPresetExt

NemoPresetExt is the complete Nemo prompt workstation for SillyTavern. It combines prompt organization, preset and character navigation, reasoning capture, prompt directives, custom dividers, NemoEngine installation, and Nemo Hub in one extension.

**Version:** 6.0.29-beta.17

**Homepage:** https://github.com/NemoVonNirgend/NemoPresetExt

## Installation

Install `https://github.com/NemoVonNirgend/NemoPresetExt` with SillyTavern's third-party extension installer, then reload. No SillyTavern source modifications are required.

### NemoStart greeting and swipe pickers

Click the list icon above the right swipe arrow to open **Browse first messages** on a greeting or **Browse swipes** on any other message with saved alternatives. Earlier messages can be browsed even when SillyTavern hides their swipe arrows.

Search the choices and read the full preview, including basic Markdown and inline images written as Markdown or HTML. Remote images follow SillyTavern's external media settings. On the last swipeable message, **Use this greeting** or **Use this swipe** jumps directly to the selected choice when SillyTavern's swipe controls are enabled.

NemoStart is enabled by default. Toggle it in **Extensions → NemoPresetExt → NemoStart**.

### Scroll to load older messages

In **Extensions → NemoPresetExt → Chat history**, enable **Load older messages as you scroll up**. SillyTavern opens the chat with the number of rows set in **# Messages to Load** and renders older messages in batches as you reach the top. **Show more messages** stays available. The setting is off by default and applies immediately. A **# Messages to Load** value of 0 displays the entire chat as usual.

### 6.0.29 beta.17 · Gemini in Vertex AI Express

Carbon, Neon, Hydrogen, and Helium appear under **Nemo Models** in **Vertex AI → Express Mode (API Key)** when SillyTavern hides its Full-only options. Full mode uses the native entries when available. The selected model carries over when switching authentication modes.

### 6.0.29 beta.16 · More chat models

The **Nemo Models** group fills gaps in SillyTavern's provider dropdowns. If a model is already present in SillyTavern or supplied by another extension, the existing entry is used.

- **Google AI Studio and Vertex AI** — Gemini Helium. Use the Global region for Helium in Vertex AI.
- **OpenAI** — GPT-6.3 Astra, GPT-6.2 Sol and Astra, GPT-6.1 Sol and Terra, GPT-6 Sol and Luna.
- **Anthropic** — Claude Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5.
- **MiniMax** — M4, M4 Highspeed, M3.1 Flash and M3.
- **Z.ai** — GLM-5.3-Flash and GLM-5.3-FlashX.
- **Cohere** — Command A+ and Command A Reasoning.

The OpenAI entries use SillyTavern's Chat Completions connection. Function calling availability depends on the model and reasoning effort. Fine-grained reasoning controls depend on the SillyTavern build.

### 6.0.29 beta.15 · Prompt tray on desktop and mobile

Section names appear on reload in Tray view. The eye button opens a SillyTavern preview dialog for inline and stored prompt text. Opening a tray counts its prompt text before macro expansion. Empty prompts show zero, and unavailable counts have a tooltip explaining the error.

### 6.0.29 beta.14 · Preset model display

Preview and Compare now show the model saved for each preset’s selected provider. This also applies when comparing a restore point with the current preset. Library counts now use singular labels for one item, chat, switch, prompt change or restore point.

### 6.0.29 beta.13 · Character and preset libraries

**Find and organize.** Use the folder tree to browse, or check **Everywhere** to search across folders and see each result's path. Choose **New collection**, set filters and enter a name to save a search that updates as the library changes. **Pinned**, **Favorites** and **Recently used** are separate views. Choose **Compact**, **Standard**, **Showcase** or list view. Both libraries render a window of rows as you scroll.

**Move and undo.** Select a card, or use Ctrl/Cmd-click and Shift-click to select several. Choose **Move**, pick a destination and confirm. The undo arrow reverses up to 20 organization changes while that browser stays open. It covers moves, folder edits, pins and collections. It cannot undo a preset overwrite or a profile change.

**Keyboard and mobile.** Press Down in search to focus the results. Use the arrows to browse, Space to preview a card, Enter to load or open a folder and Backspace to go up. The folder and book buttons toggle navigation and details. On narrow screens these panels open one at a time.

**Character details.** Select a character to inspect its portrait, tags, text, greetings, lorebook, recent activity and estimated token breakdown. Filter by creator, included and excluded tags, token range, greetings, embedded book, chat activity or dates. For example, save **Never chatted** with **Imported in last N days** set to 7. When SillyTavern supplies partial cards, detailed filters can fetch the matching cards on demand. Modification dates depend on available metadata and changes observed by the extension.

**Character profiles are opt-in.** In the preview, open **Character profile**. Choose a connection, preset, persona, extra global lorebooks or a NemoLore story profile. **Capture current switches** pairs the active Chat Completion preset with its prompt switches. Check **Offer this profile on load** and save. Loading through this library lets you review the changes and choose **Load and apply** or **Load character only**. Settings can persist across chats. NemoLore resets custom overrides when its story profile changes. If a step fails, earlier changes may remain active.

**Preset details and comparison.** Select a preset to view available provider, model, sampling settings, prompt counts, sections, embedded regex and NemoEngine information. Save searchable personal notes in the preview. Use **Compare with** or select two presets and choose **Compare** to inspect setting differences and individual prompt edits, moves and switches. Token figures in both libraries estimate one token per four characters before macro expansion.

**Preset history.** In **History**, save a named restore point with an optional note, compare it with the current saved preset, or restore a version or a single prompt. Restoring saves and selects the preset after confirmation and a successful backup. A single prompt keeps its current order and switches. A missing prompt returns disabled. Save editor work first, since restore points capture saved presets and restoring can discard unsaved edits.

History lives in this browser's IndexedDB, separated by SillyTavern account, API and preset name. Clearing site data removes it. Identical prompt blocks share storage. Externally stored prompts still need their original SillyTavern files. Keep separate exports for portable backups. With the preset navigator enabled, the extension watches standard JSON POST requests to `/api/presets/save` for Chat Completion, Text Completion, NovelAI and KoboldAI. Other save routes bypass automatic history. A local backup failure warns you and lets the native save proceed.

### 6.0.29 beta.12 · Character and preset browsers

Preset imports use the matching SillyTavern control. Loading checks the current dropdown before switching. Existing preset folders and favorites seed separate libraries for each API. Reset organization keeps presets and images, removes selected folders and returns their direct items to Home.

Both browsers repair broken folder links, reject circular moves and clear hidden selections. Character favorites use extension settings, including stars saved locally after migration. The folder picker and scrolling behavior in beta.13 supersede the earlier text-based move dialog and batch loading.

### 6.0.29 beta.11 · Directive and reasoning fixes

Bulk activation indexes directive relationships once per batch. Snapshots preserve automatic dependencies, and ordinary prompts outside the active order no longer satisfy requirements. Message triggers use the latest reached threshold, with disable winning a tie. They recheck after preset, profile or rule changes and roll back failed saves. Rules that need confirmation must be resolved manually.

Reasoning capture preserves Unicode reply boundaries and inline code examples. If local switch storage fails during export, Nemo checks the matching live profile and stops the export if it cannot verify the flags.

### 6.0.29 beta.10 · Prompt state and storage fixes

New snapshots record the source preset, profile and prompt IDs. Restoring a snapshot in a different preset or profile stops with a warning. Prompts added after capture keep their state. When an older snapshot has missing IDs, Nemo enables matching rows and leaves unrelated rows alone. An intentionally empty snapshot still disables toggleable prompts.

Bulk changes share a single redraw and save. Failed saves roll back pending toggles. Automatic dependencies are checked through the full chain before enabling a prompt. A stale recipe read cannot block a newer generation. Prompt-text search now reads shared storage packs once per indexing pass and handles edits reversed during indexing.

### 6.0.29 beta.9 · Optional integration checks

The setup report now distinguishes installed preset slots from optional global variables with content. It lists names only. Empty variables are normal when NemoLore or Guides supplies context directly. Populated globals may outlive the chat that created them.

### 6.0.29 beta.8 · GLM-5.3 and GLM-5.4

Reload SillyTavern and choose **Chat Completion → Z.ai → Nemo Models**. Both `glm-5.3` and `glm-5.4` require thinking. Nemo enables it for these requests without changing your Show Thoughts preference. SillyTavern's native Z.ai backend uses the provider default of **Max**.

To choose a thinking level, use **Custom (OpenAI-compatible)** with your Z.ai key, the exact model ID above, and `https://api.z.ai/api/paas/v4` or `https://api.z.ai/api/coding/paas/v4` for Coding Plan. In the chat completion preset, set **Reasoning Effort** to **Low**, **High**, or **Maximum**. Minimum maps to Low and Medium maps to High. Auto keeps any effort in Additional Parameters or uses the provider default. [Z.ai thinking settings](https://docs.z.ai/guides/overview/migrate-to-glm-new)

### 6.0.29 beta.7 · Gemini 4 Neon

Adds `gemini-4-neon` to **Google AI Studio** and **Vertex AI** in Chat Completion connections under **Nemo Models**. Neon uses the existing per-provider selection backups, page-reload recovery, and model-list refresh handling. Native or CustomModels entries take precedence without duplicate Nemo entries.

Update NemoPresetExt and fully reload SillyTavern, then select `gemini-4-neon` in your Google provider's model picker. No preset reimport is needed. Provider access and request support depend on your Google account and SillyTavern version.

### 6.0.29 beta · Ghost prompt storage

Nemo Engine presets using the v12.7 reset and settings-resolver architecture show their complete prompt list while ST holds empty source fields for managed rows. Nemo loads enabled sources for generation or an explicit token recount. Prompt switches are remembered in this browser. Use ST’s **Save Preset** to make that configuration the named preset default and **Export** to create a portable copy. [Prompt storage details](docs/COLD_PROMPTS.md)

### 6.0.28 Gemini 4 Carbon and Hydrogen

Adds `gemini-4-carbon` and `gemini-4-hydrogen` to **Google AI Studio** and **Vertex AI** in Chat Completion connections, alongside Argon and Flash. Missing entries appear under **Nemo Models** and use the same per-provider selection backups, page-reload recovery, and model-list refresh handling. Native or CustomModels entries take precedence without duplicate Nemo entries.

Update NemoPresetExt and fully reload SillyTavern, then select either model in your Google provider's model picker. No preset reimport is needed. Provider access and request support depend on your Google account and SillyTavern version.

### 6.0.27 Lag-free prompt toggles and empty Classic 3.4 sections

**Classic 3.4:** Sections no longer open empty while their header still shows counts like `(0/7)`. Classic 3.4 does not load the category tray, but optimized prompt rendering was reading the saved dropdown style (default: tray), so it unloaded every row of every open section. Row rendering now follows the layout actually in use. Switching between Classic 3.4 and Classic+/Modern immediately refreshes the rows each layout needs.

**Classic+ and Modern tray:** Toggling a prompt no longer rebuilds the prompt list. Previously, every toggle redrew the whole list: the flat native list flashed, the open tray was detached and reattached, and the tray scrolled back to its first card. Optimized prompt rendering now updates only the rows that changed, plus the token total and section counters. This applies to trays for every preset size, and also while the settings save from that toggle is still pending, which previously forced a full rebuild in every layout. Other open trays update their checkmarks when a directive auto-resolution changes their prompts. If a complete redraw is still required, such as after a rename, reorder or preset change, or when **Optimized prompt rendering** is off, the tray keeps its scroll position.

**Lag-free toggles:** Switching prompts on or off no longer makes SillyTavern rebuild and tokenize the whole prompt before the panel updates. That dry run only refreshed token numbers, and SillyTavern already recounts after every generation, incoming message and edit. Toggles now repaint immediately. The token total is dimmed with a ↻ until the next count, and you can click it to recount at any time. This applies to the row toggle button, trays, section toggles, snapshots and directive auto-resolution. Generation is unaffected: SillyTavern assembles the prompt from the saved on/off states when you send. Edits, reorders, preset or chat changes and new messages still recount immediately. Turning off **Optimized prompt rendering** restores per-toggle counting.

**Instant cards and fast bulk changes:** Tray cards, footers and section counters update the moment a prompt's state changes instead of after the settings save. Toggle-all, section toggles, snapshots and saved-state restores now apply every change and save once, instead of saving per prompt (SillyTavern debounces each save by about a second). Measured in SillyTavern 1.19 with the 573-prompt Nemo Engine v12.3 preset, 10 prompt changes take about 1.5 seconds instead of about 40. A single tray toggle shows in under 0.35 seconds instead of about 4, without rebuilding the list or moving the panel or tray scroll. If the save fails, the whole batch is rolled back.

Classic+ and Modern share the same category tray and differ only in styling. If you prefer prompts listed inline under each section, as in Classic 3.4, use the layers button (**Switch View Mode (Tray/Accordion)**) next to the prompt search box. Update NemoPresetExt and reload SillyTavern; no preset reimport is needed.

### 6.0.26 Outgoing response-token mismatch

Normal Chat Completion replies now use the response-token limit shown in the control when the request is serialized. This repairs cases where the field still shows `64000` but an internal temporary budget makes the server receive `1200`. The correction applies to the outgoing request copy, including changes made by later request listeners, and supports both `max_tokens` and `max_completion_tokens`. Quiet/helper requests keep their separate limits, and existing serialization checks remain active. Reload persistence and later intentional preset changes continue to work.

Update NemoPresetExt and fully reload SillyTavern. A provider's `429 RESOURCE_EXHAUSTED` response is a separate error; correcting the token limit does not resolve that response.

### 6.0.25 Response-token limit across page reloads

NemoPresetExt now saves your Chat Completion response-token preference separately, with its preset name, and restores it once at the end of startup. This recovers the saved limit when startup or automatic model restoration resets the setting or its displayed field. Direct edits update the backup. Later preset changes apply and remember their own token limits; an older preset's preference is not imposed on a different preset. Temporary generation-only token budgets are not recorded.

Update NemoPresetExt, reload SillyTavern, and set your desired response-token limit once if an earlier reset was already saved. Subsequent reloads restore that preference for the same preset.

### 6.0.24 Gemini selections across page reloads

Argon and Flash choices are now backed up separately for Google AI Studio and Vertex AI in your NemoPresetExt settings. On page reload, Nemo recovers a model cleared during native startup using the original saved settings or this backup. It no longer expects the payload-free `SETTINGS_LOADED` event to contain settings. Selecting a different model updates the backup; selecting a native model clears the old managed choice for that provider.

Update NemoPresetExt and fully reload SillyTavern. If an earlier version already saved a blank model, select your model once so Nemo can save it for subsequent reloads.

### 6.0.23 Gemini selection persistence

Argon and Flash selections now survive model-list rebuilds that temporarily clear the Google AI Studio or Vertex AI model field. NemoPresetExt restores the last valid managed model through SillyTavern's normal change handler and checks model and connection-profile events as well as option-list mutations. Later native model and preset choices remain authoritative.

### 6.0.22 Gemini model entries

Installing NemoPresetExt automatically adds `gemini-4-argon` and `gemini-3.8-flash` to **Google AI Studio** and **Vertex AI** in Chat Completion connections. Missing entries appear under **Nemo Models**. Existing selections are preserved, and saved selections of these models are restored on reload. Native entries and entries supplied by [CustomModels](https://github.com/LenAnderson/SillyTavern-CustomModels) take precedence, preventing duplicate Nemo entries. CustomModels is not required.

Update NemoPresetExt and fully reload SillyTavern. Model access, authentication, regions, and request capabilities still depend on your provider and SillyTavern version.

### 6.0.21 Sola preset grouping

Sola V3 Flame's numbered titles ending in `══════════` now form collapsible sections, including headers that contain active prompt macros. Prompt names, contents, enabled states, and native order are preserved. Existing `< Sub-Section >` nesting and custom prefix dividers continue to work. Cleaned header titles remain valid destinations in **Move Prompt**.

The supplied Sola Kindling V1 preset has no section dividers. Its `Header`, `Feeling Engine`, and `Sola Easel` entries remain ordinary prompts; `[PICK 1: …]` labels in Flame remain choices within their authored sections.

### 6.0.20 Optional ReSwipe guidance

ReSwipe is built into **Extensions → NemoPresetExt → NemoEngine** and is **off by default**, including for existing installations. Enable **Use rejected swipes as guidance (ReSwipe)** to send the response you just rejected as a user-role negative example when generating a new swipe. The instructions are editable; the default asks the model to consider why the previous swipe was rejected and approach the response differently. Changes apply to the next swipe with your active preset. No separate extension is required.

Only the currently displayed response is included, including any edits. Browsing saved swipes, normal replies, Continue, Regenerate, quiet/background generations, and token-count previews are unchanged. Guidance exists only in the temporary generation context; saved chats, swipe history, and preset prompts are not altered. The full rejected response uses context tokens and can reduce room for older chat history. Text Completion uses your configured user/instruct formatting. Existing prompt integrity checks still run before guidance is added.

### 6.0.19 Prompt order and virtualization safety

Closed sections can unload their prompt rows to reduce rendering work. Native drag-and-drop now refuses to save an incomplete, duplicated, or stale list of visible rows as the full prompt order. This prevents hidden prompts from being detached while section headers remain at `(0/0)`.

Row unloading also requires a compatible renderer and protected native sorting. If regeneration fails, unloading stops and a complete native redraw restores the list. Extension cleanup awaits native restoration if isolated row rendering cannot recover the missing rows.

Update NemoPresetExt and fully reload SillyTavern. This prevents new loss of prompt-order entries; it does not automatically reattach entries already removed from a saved preset. Restore a backup or reimport the original preset for an already-damaged order. Prompt definitions and intentional detach operations are preserved.

### 6.0.18 Vex macro-engine compatibility

The legacy SillyTavern macro engine cannot evaluate Vex's nested lookups and scoped conditionals. It can leave literal macro fragments in `NVCR1_code`, causing **“native Vex route diverged”** even with intact stored source. NemoPresetExt now enables **User Settings → Experimental Macro Engine** automatically when you import or select a recognized Nemo Engine preset, or start with one selected. If it switched the setting on, finish any import and reload SillyTavern once. The Setup Wizard checks that SillyTavern can evaluate a nested conditional. Reimporting or deleting stored Vex files is not necessary for this configuration problem.

Nemo now checks the host engine before loading managed Vex source, including cached selections and direct prompt preparation, and gives those recovery instructions early. Incompatible portable imports keep their original source. Portable export remains available with the engine disabled. Genuine routing mismatches still block the request.

### 6.0.17 Runtime loader formatting failsafe

Generated recipe and Vex placeholders are recognized after harmless comment, whitespace, and `{{trim}}` changes. Generation still uses the verified original stored source, and portable export restores that exact source without rewriting the active preset. Changed warning text, executable macros, missing or duplicate resolver slots, missing source files, and checksum failures remain blocking errors. Stored prompt bodies, executable controls, and cold-prompt edit detection retain their existing integrity checks.

Update NemoPresetExt and fully reload SillyTavern. An intact optimized preset does not need to be reimported.

### 6.0.16 Recipe loader compatibility fix

Fixes a false **“The optimized recipe loader was edited”** error during generation and token counting. Comment-removal optimization now preserves recipe/Vex loader markers and cold prompt shells so their runtime checks see the original source. Actual loader edits and missing stored source still trigger the existing checks.

Update NemoPresetExt and fully reload SillyTavern. An intact optimized preset does not need to be reimported.

### 6.0.15 Adaptive Vex and genre indexing

Vex and writing selectors are discovered from the fields they set, and recipe partitions from their genre guards, so renamed prompt IDs and new selector entries can still be indexed. The read-only catalog also follows Nemo-wiki headings, subheadings, and saved prompt order. Vex controls with revised metadata or display prose can retain optimization when their executable structure matches a verified program.

An unfamiliar portable layout now imports with its original prompts and a compatibility warning when it cannot be optimized. Recipes and Vex are assessed independently. Stored-source corruption, missing files, edited loader stubs, and native execution mismatches remain blocking errors. See [adaptive indexing](docs/ADAPTIVE_PRESET_INDEX.md).

### 6.0.14 One-click Nemo Engine v12.1 installation

Open **NemoPresetExt → NemoEngine**, choose **Standard** or **Full**, with ordinary or Braille spaces, then click **Import & Process**. The installer verifies the bundled release, runs the normal preset import processing, saves all 493 embedded regex scripts, and selects the preset. Full editions automatically use the supported recipe and Vex storage processing with the default runtime settings. Completion waits for SillyTavern to apply the preset.

All four compatible portable exports ship with the extension; no separate preset download is needed. Existing presets are preserved: another import gets a numbered copy. The setup wizard checks the selected edition and can reselect its previous import. See [Nemo Engine setup](NEMO_ENGINE_SETUP.md) for edition choices and configuration.

Update NemoPresetExt and fully reload SillyTavern to see the new installer.

### 6.0.13 Nemo Engine v12.1 import compatibility

Supports the current standard and full v12.1 exports with ordinary or Braille spaces. Full imports recognize both inspected Vex assembly programs, their newer selector style blocks, and Braille-spaced recipe guard labels. The bounded Vex compiler now accommodates the 424,400-character assembler. Original v12 runtime catalogs remain readable, and portable exports retain the exact source text and spacing.

Update NemoPresetExt, fully reload SillyTavern, and retry importing the original portable preset if an earlier attempt reported **unsupported or edited nemo-vc-assemble-selected**. Unknown control programs and selectors that modify routing or read stored libraries outside preflight are still rejected.

### 6.0.12 Nemo Plotlight in Nemo Hub

Install **Nemo Plotlight** from **NemoPresetExt → Nemo Hub** to browse and import Plotlight characters, Chat Completion presets, lorebooks, and personas. Its first-launch notice explains how to install the bundled companion helper for published-image previews, ratings/roses, and the persona-download fallback. The helper is installed separately from the browser extension.

Update NemoPresetExt and reload SillyTavern to see the new installer entry.

### 6.0.11 Force the final user role

Enable **NemoPresetExt → Outgoing messages → Force the last outgoing message to user role** to send the final Chat Completion message as `user`, regardless of whether it comes from a preset prompt, lorebook, extension, quick reply, chat history, continuation, or **Start reply with**. The switch defaults to off, persists with extension settings, and applies immediately to subsequent requests in every prompt interface mode.

The override attaches at `CHAT_COMPLETION_SETTINGS_READY` and applies when SillyTavern serializes the outgoing request, after all event listeners finish. This also catches content appended by later extension listeners. Claude's separately transmitted assistant prefill becomes the final user message so the server cannot append it as an assistant turn. Earlier message roles, saved prompts, lorebooks, chat history, and the configured prefill remain unchanged. A trailing native tool result keeps its required protocol entry and is repeated as the final user message to preserve its tool-call pairing. Plain Text Completion APIs have no message-role field.

Update the extension and fully reload SillyTavern once to install the feature. Toggling it afterward requires no reload or preset reimport.

### 6.0.10 Prompt layout and redraw recovery

Prompt sections recover after native redraws even when a settings save is still pending. Deferred organization is replayed after the toggle completes, preserving open sections and trays across toggles within the same preset. Native row styles now respect Nemo's layout in narrow settings panels, including panels inside Chat Completion Tabs. Tray controls share the active theme, the presets menu opens as a dropdown, and Compact / All Compact use a compact layout with correctly sized labels and tooltips.

Update the extension and fully reload SillyTavern. This UI repair does not require reimporting presets.

### 6.0.9 Braille-space lorebook activation

Braille blanks (`U+2800`, `⠀`) now act as ordinary spaces in lorebook scan keywords. `Happy Hapini Village` activates for `Happy⠀Hapini⠀Village`, including mixed spacing. Enabled automatically, this covers primary and secondary keys in global, character, chat and persona lorebooks, recursive scans, injected scan text and inclusion-group scoring. Regex keys also accept Braille blanks wherever their character atoms accept spaces, including `\s`, literal spaces and character classes. Native case sensitivity, single-word boundaries, selective logic, budgets and recursion rules remain in charge. Saved lorebooks and message text are unchanged.

Update the extension and fully reload SillyTavern. Requires the native `WORLDINFO_ENTRIES_LOADED` event. Regex backreferences retain exact captured-character matching.

### 6.0.8 HTTP-origin hashing compatibility fix

Prompt, recipe and Vex storage now share a SHA-256 helper that uses native Web Crypto when available and a JavaScript implementation of the same algorithm otherwise. This fixes imports where `crypto.subtle` is unavailable, including HTTP LAN contexts, without relaxing checksum verification or changing existing sidecar references. Update the extension, fully reload, and retry the original portable preset import. See [hashing behavior and validation](docs/SHA256_STORAGE.md).

### 6.0.7 storage-path compatibility fix

SillyTavern's authenticated Files API stores uploaded extension files under the user's `/user/files/` route. Earlier Nemo performance-storage code incorrectly expected `/files/`, which could stop fresh preset imports after a successful upload with **Unexpected prompt storage location**. Version 6.0.7 writes new recipe, prompt-body and Vex sidecars to the current `/user/files/` route, accepts legacy `/files/` references, and retries the equivalent current/legacy location on a 404. Exact filename validation, same-origin requests, SHA-256 checks and read-back verification remain enforced.

## Prompt workstation

Prompt-related tools are owned by NemoPresetExt:

- Searchable prompt manager with collapsible sections.
- Tray and accordion organization, prompt movement, archives, snapshots, and prompt navigation.
- Preset navigator and local character navigator.
- Improved reasoning capture.
- Prompt directives, dependencies, trigger metadata, validation, and native autocomplete integration.
- Custom divider expressions.

### Interface modes

NemoPresetExt exposes three prompt interface modes:

| Mode | Appearance | Feature profile |
| --- | --- | --- |
| **Classic 3.4** | Compact presentation modeled on NemoPresetExt 3.4.0 | Legacy profile without the category tray and modern progress surfaces |
| **Modern** | Current card-based presentation with larger surfaces and wrapped labels | Full feature set |
| **Classic+** | Compact classic presentation | Full feature set |

New installations default to **Classic 3.4**. Existing standalone NemoPromptTools users migrate to **Modern** so their current presentation is preserved.

## New-install defaults

- `enablePromptManager`: `true`
- `enablePresetNavigator`: `true`
- `enableCharacterNavigator`: `true`
- `enableReasoningCapture`: `true`
- `enableReasoningSection`: `true`
- `enableLorebookManagement`: `false`
- `forceLastUserRole`: `false`
- `promptUiMode`: `classic`
- `enableDirectives`: `true`
- `enableDirectiveAutocomplete`: `true`
- `enableNemoEngineInstaller`: `true`
- `enableReSwipe`: `false`

## Optional compatibility adapters

NemoPresetExt remains fully standalone. Its manifest does not require [Chat Completion Tabs](https://github.com/RivelleDays/SillyTavern-ChatCompletionTabs), [Moonlit Echoes Theme](https://github.com/RivelleDays/SillyTavern-MoonlitEchoesTheme), or any code from either project.

At runtime, NemoPresetExt detects the interface capabilities that are actually active and adapts without calling private third-party APIs:

| Active interface | NemoPresetExt behavior |
| --- | --- |
| Neither Rivelle extension | Nemo renders its complete standalone prompt interface and prompt-side reasoning controls. |
| Chat Completion Tabs | Rivelle's **Prompts** tab hosts Nemo's prompt tools and optional lorebook controls. Native SillyTavern reasoning controls remain authoritative in **Parameters**, preventing duplicate visible selectors. |
| Moonlit Echoes Theme | Nemo keeps its standalone ownership while applying narrowly scoped wrapping, height, and overflow guards to its own prompt controls. |
| Both extensions | Chat Completion Tabs owns the tab layout, Moonlit Echoes owns the visual theme, and Nemo contributes only its prompt workstation surfaces. |
| An extension is disabled or removed | Nemo automatically returns to the capabilities currently available, including its standalone fallback. |

The compatibility layer treats SillyTavern's native reasoning values as canonical and rebinds when the host or a third-party extension replaces a control node. It does not store a competing reasoning-effort value.

The prompt-side lorebook section is optional under **NemoPresetExt → Prompt workstation → Show lorebook management in the prompt panel**. Hiding it removes only Nemo's controls and does not activate, deactivate, or clear any lorebook.

For diagnostics, open the browser console and run:

```js
window.NemoPromptTools?.getCompatibilityState?.()
```

The result reports the detected prompt host, visible reasoning owner, Chat Completion Tabs state, and Moonlit Echoes state.

## Optional extensions

Install these independently from Nemo Hub:

| Extension | Features |
| --- | --- |
| [Nemo UI Overhaul](https://github.com/NemoVonNirgend/NemoUIOverhaul) | Optional backgrounds, settings/connection/extensions/lorebook UI, wide/mobile panels, model selector, and themes. |
| [Nemo Emoji Picker](https://github.com/NemoVonNirgend/NemoEmojiPicker) | Composer emoji picker. |
| [Nemo Image Generation](https://github.com/NemoVonNirgend/NemoImageGeneration) | Pollinations detection and automatic image workflows through SillyTavern providers. |
| [NemoLore](https://github.com/NemoVonNirgend/NemoLore) | Memory, summaries, retrieval, and lore maintenance. |
| [Nemo Guides](https://github.com/NemoVonNirgend/NemoGuides) | Scene assessment, planning, writing, DM notes, rules, and narrative utilities. |
| [Ember](https://github.com/NemoVonNirgend/Ember) | Interactive HTML/JavaScript chat artifacts. |
| [NemoRewrite](https://github.com/NemoVonNirgend/NemoRewrite) | Selection-based rewriting tools. |
| [Nemo Plotlight](https://github.com/NemoVonNirgend/NemoPlotlight) | Browse and import public characters, presets, lorebooks, and personas. A bundled companion helper is installed separately for previews, ratings, and the persona-download fallback. |

NemoUIOverhaul and NemoEmojiPicker remain separate because they alter broader SillyTavern presentation or composer behavior rather than the prompt workstation itself.

## Prompt directives

Directive metadata lives inside prompt comments such as `{{// @tooltip Example }}`. The adapter uses SillyTavern's native autocomplete surfaces only while editing directive comments, leaving ordinary macro autocomplete in control elsewhere.

## Custom dividers

Add comma-separated regular expressions under **Custom dividers** and save. The merged prompt manager consumes the divider contract directly.

## NemoEngine

The installer adds or updates the bundled Nemo Engine Chat Completion preset without changing SillyTavern source. Its setup report validates bundled and installed prompt slots. Provider credentials remain owned by SillyTavern.

### Large-preset recipe runtime

Version 6.0.1 adds Stage **1/5** of the large-preset performance work. After updating and reloading the extension, import the portable Nemo Full JSON through the **Chat Completion preset import** button. Supported writing-recipe banks are verified and saved to separate files in the authenticated SillyTavern user's files directory before the compact preset is saved or selected. Runtime preparation loads only the selected recipe shard and retains at most two selected recipe setter strings. Normal export reconstructs the portable preset.

Existing raw Full installations need a one-time reimport. Back up the ST user files directory along with presets, and export portable before disabling the extension or transferring a preset to another installation. Vex externalization is covered by Stage 4 below; DOM virtualization remains Stage 5B/5. See [Recipe runtime usage, safety and validation](docs/RECIPE_RUNTIME.md).

### Metadata and search: Stage 2/5

Version 6.0.2 adds a shared, revision-aware metadata index and worker-based prompt-text search. The active preset search defaults to names, categories, tags, groups, badges and tooltips; check **Search prompt text** to search full bodies in a separate Worker. Text search has a bounded index, stale-result protection, chunked uploads and idle eviction. Browser/worker errors are shown explicitly rather than falling back to a blocking whole-preset scan.

Small simple comment fields have a generation-only fast path. Complex macros remain with ST; stored source and portable exports are not rewritten. Metadata declared later in a prompt is preserved, not truncated to a header limit.

Update and reload to receive Stage 2; it does not require another preset import. See the [five-stage progress and validation tracker](docs/PERFORMANCE_STAGES.md). Diagnostics: `window.NemoPromptPerformance?.getStats()`. Closed-section DOM is not unloaded yet; that is Stage **5B/5**.

### Disabled prompt bodies: Stage 3/5

Version 6.0.3 adds durable ordinary-prompt source packs. Reimport a portable Nemo Full or Lite through the Chat Completion importer after updating/reloading for complete import-time conversion. Eligible disabled prompts keep lightweight metadata shells; enabled prompts and open editors load the original text before use. Disabling an unchanged prompt releases its body without another upload. Edits are verified in server-side storage before eviction; if storage fails, the full edit remains available for native saving.

Native toggles, dependency/generation preflight, the prompt editor, Save Prompt to archive, worker text search, and full/partial portable exports are integrated. Missing required source blocks generation or export rather than silently sending a shell. Text search does not hydrate cold bodies into the active preset. Existing native system/quick fields, markers, initializer libraries and the recipe loader remain outside ordinary-prompt storage; Stage 4 separately handles the supported Vex libraries.

Back up the ST user files directory with presets. Export portable before disabling/uninstalling or moving to another ST server. Clearing browser data does not delete server-side source packs. Diagnostics: `window.NemoColdPrompts?.getStats()`. See [storage behavior, integration boundaries and validation](docs/COLD_PROMPTS.md). Automated tests do not replace the still-pending live ST browser smoke test.

### Vex libraries: Stage 4A/5 and 4B/5

Stage **4A/5 (1/2)** added the inert, verified Vex source store. Version 6.0.4 adds **4B/5 (2/2)**, connecting that same store to import, exact selected-setter loading and portable export. The five library bodies become small stubs only after their original source is verified in authenticated server files. Original selectors, reset, family/route resolver and assembler are retained. A restricted isolated preflight identifies needed fields; native ST executes their original assignments and unchanged control program, with selection and route checks that reject divergence.

Only one prepared route, its required setter strings and a small scalar/offset catalog are cached. Full and partial portable exports restore the original Vex bodies in the export copy, alongside the recipe and cold-prompt restorers. Unsupported program edits, missing/corrupt source and stale selection are explicit errors, not alternate councils.

Update/reload, export your current configuration portable, then reimport Full through the Chat Completion preset importer. Lite and Tavo have no matching Vex library and are unchanged by this stage. This completes implementation through **4/5**, not browser validation: native macro-engine checks and end-to-end timings remain pending. Diagnostics: `window.NemoVexRuntime?.getStats()`. See [Stage 4B runtime scope, usage and validation](docs/VEX_RUNTIME.md).

### Prompt rendering and virtualization: Stage 5/5

Version 6.0.5 added incremental native Prompt Manager rendering: unchanged frames and rows are reused, while changed visual rows are regenerated through SillyTavern's own renderer and handlers. Version **6.0.6** completes Stage 5 by virtualizing ordinary prompt rows inside closed sections. Section headers remain resident; opening a section regenerates only its direct rows through the native renderer, and closing it releases those row nodes instead of retaining detached DOM.

Snapshots, section controls, tray membership, Prompt Navigator discovery, prompt toggles and movement/reordering now use canonical native prompt state rather than assuming every prompt has a live row. Accordion drag/drop is initialized only for materialized sections. Search temporarily materializes matching rows and clearing search restores normal open/closed residency. Disabling **Optimized prompt rendering** restores the complete native row list.

The optimization applies to supported Chat Completion Prompt Managers with at least 64 ordered rows. Unsupported native row contracts or explicit opt-out keep the native rendering path. Source bodies, generation, macros and tokenization behavior are not rewritten by Stage 5.

Update and reload; no additional preset reimport is needed for Stage 5. Diagnostics: `window.NemoPromptRendering?.getStats()`. The repository suite passes 362/362 tests and the injected Chromium boundary harness passes 28 cases, including closed-row eviction, native materialization, partial-residency redraws and cleanup restoration. This completes the **5/5 implementation plan**; live SillyTavern validation and end-to-end timing/memory measurement remain separate pending validation work. See [rendering details](docs/PROMPT_RENDERING.md), [virtualization details](docs/PROMPT_VIRTUALIZATION.md), and the [five-stage tracker](docs/PERFORMANCE_STAGES.md).

## Nemo Hub

Hub installs use SillyTavern's native global extension installer. The first third-party installation may show SillyTavern's standard security confirmation. Reload after installation.

## Migration

Version 6 merges NemoPromptTools back into NemoPresetExt.

- Existing `extension_settings.NemoPromptTools` choices and prompt data are copied into `extension_settings.NemoPresetExt` once.
- The standalone namespace is preserved so downgrades remain reversible.
- Existing standalone users receive the Modern interface mode by default.
- Existing localStorage prompt metadata is migrated into extension settings by the established storage migration.
- The migration does not delete existing browser-stored data; source namespaces and localStorage records remain available for downgrade recovery.
- Legacy global APIs remain available through `window.NemoPromptTools`, `window.NemoPresetManager`, and `window.NemoPromptManager`.

## Troubleshooting

- Confirm the installed folder is named `NemoPresetExt` exactly.
- Reload after changing prompt feature switches. Reasoning-section and lorebook-section visibility changes apply immediately.
- Interface mode changes apply immediately.
- With Chat Completion Tabs active, look for Nemo prompt tools under **Prompts** and the authoritative reasoning controls under **Parameters**.
- Run `window.NemoPromptTools?.getCompatibilityState?.()` in the browser console to inspect the current adapter state.
- During the migration window, update the standalone NemoPromptTools extension so it can detect the merged runtime and safely stand down.
- Use a current SillyTavern build containing `scripts/autocomplete/AutoComplete.js`.
