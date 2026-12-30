# dsh-pet

**English** · [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.1.0-blue)](package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Platform](https://img.shields.io/badge/DSH-DeepSeek%20Harness-5b5ef7)](https://github.com/frankfurtlin/dsh-pocket)

A capybara desktop pet for the DSH Web UI. Lulu sits in the bottom-right corner, changes pose with your sessions, and takes a head pat.

![Lulu in the bottom-right corner of the DSH Web UI](docs/screenshots/hero.png)

## The problem

Long agent runs are silent. A session can sit waiting for an approval, or finish a twenty-minute task, while you are looking at another window. A badge in a list is easy to ignore; something that moves on the screen is not.

## Quick example

Start a task and watch the corner:

```text
agent starts a task          → thinking pose
a tool waits for approval    → paw raised, tab title flashes 🔔 待审批
the turn ends                → celebration, bubble "Done! 12.4s, 5 tool calls."
nothing happens for a while  → sits down, then sleeps
```

Right-click her for the menu: pet, feed, focus, the twelve actions, sleep or wake up, hide for five minutes, back to the corner, settings. The interface follows the host language.

## Install

The commands below assume the checkout is at `/opt/dsh/dsh-pet` — substitute your own path if it lives elsewhere.

```sh
dsh plugin --profile web add /opt/dsh/dsh-pet
```

Refresh the page; the pet appears in the bottom-right corner. Client code is a build artifact, so after editing `client-src/` run `npm run build` and refresh. Host-side changes (routes, asset protocol) need a DSH restart.

To check the host half is mounted:

```sh
curl -s http://127.0.0.1:3080/pet/status
# → name, version, client bundle bytes, character count, asset list
```

To uninstall (this also removes the bundle entry):

```sh
dsh plugin --profile web remove dsh-pet
```

## DSH compatibility

Host routes use DSH's login gate on both generations: `connection.requestRejection(req)` on DSH ≤ 0.3, and `connection.isTrustedRequest(req)` plus `connection:authentication.authenticate(req)` on DSH 0.4+ (read lazily through `ctx.get(..., false)`, not added to static `inject`). Missing services or a failed check are rejected (fail-closed).

## Usage

Lulu has six states: alert, thinking, celebrate, focus, sleep and idle. They have a fixed priority, so a pending approval always outranks background work. She comes with six SVG outfits, four sizes, 16-direction gaze, twelve actions, an intimacy level, a task counter, focus sessions, a day streak and the daily diary above. On narrow screens she is hidden by default; the settings can show her at 76 px above the bottom bar.

Click to pet (+1 intimacy, 220 ms debounce), double-click to hop. Drag her anywhere — pressing squashes her, the body tilts while you drag, and a flick keeps sliding with inertia and bounces off the screen edges. Drop her near the left or right edge and she snaps to it, and the position is stored as percentages so it survives a resolution change. Settings → 宠物 (or the in-place overlay from the right-click menu) holds display, character, size, reminders, sound and volume, animation, mobile display, bubble duration, doze threshold and focus lengths.

The agent can call `pet_say` with a line of up to 40 characters, plus an optional action, so a long task can talk to you from the corner. The pet also writes a daily diary to `~/.dsh/pet-diary/<YYYY-MM-DD>.json`: turns, failures, tool calls, active time and session count.

**Motion (2026-11-30).** Every state now plays a looping video instead of sprite frames. The sprite protocol gives a state only 4–6 frames, and since the atlas is flat 2D while the action clips are 3D render, the pet used to *change art style the moment the agent started working* — exactly when you are looking at it. `PET_STATE_VIDEOS` maps all six states to transparent WebM loops on the shared 384×416 canvas (`alert` = hop, `celebrate` = cheer, the rest reuse the idle loop at state-specific speeds), so switching state never changes style and the pet is always moving. Loop segments are cut from the existing action clips with `scripts/cut-state-loop.py`; the idle loop was re-cut too (first/last frame distance 8.94 → 1.30). Two traps are documented in the Chinese README: ffmpeg needs an explicit `-c:v libvpx-vp9` decoder or it drops the alpha layer, and a `play()` rejection with `AbortError` (caused by our own src switch) must not be treated as a broken asset — doing so permanently blacklisted the idle clip and silently fell back to the static atlas.

**Feel (2026-12-08).** Video can only swap the whole pose, so pressing, dragging and landing had no feedback at all — the pet felt like a player. `client-src/feel.js` adds that feedback *outside* the video: independent `scale` / `rotate` properties on the figure (`--pet-sx`, `--pet-sy`, `--pet-tilt`) so the press squash, drag tilt and landing bounce compose with the size scale and the drag 1.06 instead of fighting `transform`. Release velocity comes from the last 160 ms of pointer samples; if the pointer rested for more than 60 ms before release it counts as a placement, not a throw. Throws integrate exponential friction (4.5/s), bounce off the viewport with 0.38 restitution and persist the landing point. Videos pause while the tab is hidden, and on macOS/iOS WebKit — which decodes VP9 but drops alpha, i.e. paints a black box — state and action video are both skipped and the flat atlas takes over (`data-video-alpha="unsafe"` on the root shows which path ran).

## Configuration

There is no `dsh` config block and no environment variable you must set. Everything the user tunes is in the settings pane and stored per browser in `localStorage`:

| Key | Contents |
|---|---|
| `dsh-pet:settings:v1` | Display, character, size, reminders, sound/volume, animation, mobile, bubble duration, doze threshold, focus and break lengths |
| `dsh-pet:growth:v1` | Intimacy, task count, focus count, day streak |
| `dsh-pet:migrate:v2-single-lulu` | One-shot migration marker for the old `pilot` character id |

Storage is per browser on purpose: one host can serve several people, so pet preferences must not overwrite each other. Export/import covers a new browser.

Optional host environment variables: `DSH_HOME` (default `~/.dsh`), `DSH_PET_SKINS_DIR` (default `$DSH_HOME/pet-skins`) and `DSH_PET_DIARY_DIR` (default `$DSH_HOME/pet-diary`). Custom atlas uploads default to at most 24 sheets / 48 MiB and 10 uploads per 60 seconds per session (or peer address); tune with `DSH_PET_MAX_SKINS`, `DSH_PET_MAX_TOTAL_BYTES`, `DSH_PET_UPLOAD_MAX` and `DSH_PET_UPLOAD_WINDOW_MS`. The atlas index is serialized with a lock file and replaced atomically.

The bundle declares no `engines.dsh` range and no `dsh` peer range. A version range is the most common reason a plugin disappears entirely after a DSH upgrade; this one only touches the public `slots`, `sessions`, `locale` and `uiSession` services.

## What it doesn't do

- It does not ship other community characters. Only Lulu is bundled (see Acknowledgments); other pets stay outside the repository.
- Custom images stay simple. A static picture only breathes, tilts and casts a shadow; a single animation loop cannot switch pose per state. Per-state motion needs the Codex sprite-sheet protocol.
- The twelve actions are locally drawn or generated. Image-to-video generation changed proportions and erased small details, and one clip left the frame entirely, so the generated set is uneven.
- There is no voice pack, no second personality and no balance or usage display.
- It has no parametric face. Blinking, gaze tracking and mouth shapes cannot come out of baked video; the atlas gaze rows retired when every state moved to video, so Live2D or sprite implementations are the ones that keep them.
- Transparent video needs VP9-alpha. Safari on macOS/iOS drops the alpha channel, so the plugin auto-falls back to the flat atlas there instead of painting a black rectangle.
- Sound is synthesized with WebAudio; richer sound would need licensed audio files.
- Headless Chromium without CJK fonts renders Chinese bubble text as boxes in screenshots. The text itself is correct.

## Acknowledgments

- **Lulu sprite sheet**: [czy666chen/lulu](https://github.com/czy666chen/lulu) (sheet) and [srwang0506/HatchPet-CapybaraLulu](https://github.com/srwang0506/HatchPet-CapybaraLulu) (source frames and build scripts), **MIT / Apache-2.0**.
- **Idle loop and action videos**: generated locally from that material with `Wan-AI/Wan2.2-I2V-A14B` and `MiniMax-Video-H3-Max`. They are derived from the MIT/Apache-2.0 assets and are for local use.
- **Interaction design**: the right-click action playback and intent arbitration were inspired by [`@luweiyabo/dsh-whale-pet`](https://github.com/luweiyabo/dsh-whale-pet) (MIT). No assets were copied.
- **Local-only material**: the Douyin and Xiaohongshu fan re-creations under `images/` are not bundled and not distributed.
- Earlier characters (布布 / 团团 / 像素鸭 / 咕咚 / 薄荷) were removed at the user's request; their assets are kept outside the repository with their own licenses (MIT / MIT / MIT / CC BY 4.0 / MIT).

The plugin replaces `@michengai/dsh-codex-pet` and `dsh-whale-widget`, which were uninstalled.

## Docs

The Chinese README is the full reference: [README.zh-CN.md](README.zh-CN.md). Sections worth opening:

- **自备形象**: the image and animation import pipelines, and what they can and cannot express.
- **素材来源与许可**: complete asset credits, licensing rules and source-material notes.
- **开发**: build, tests, the host routes and the directory layout.
- **几个设计取舍**: why a hand-written bundler, why there is no `engines.dsh` range, and the bugs those choices came from.
- **验收记录**: recorded browser acceptance runs, with screenshots.
- **已知边界** and **提交约定**: the remaining limits and the commit format.

Acceptance reports, screenshots and JSON results live under `docs/verification/pet/`.

## Contributing

Run `npm run build`, `npm run check` and `npm test` before sending a patch; for visible changes also run `npm run gate` — it runs build + test + verify inside a single `pet-gate.slice` scope so the local Playwright Chromium stays out of DSH's 3G memory cgroup. The individual `npm run build` / `npm test` / `npm run verify` scripts use `scripts/isolated.sh` and are isolated as well. One change per commit, Conventional Commits.

## License

MIT — see [LICENSE](LICENSE).
