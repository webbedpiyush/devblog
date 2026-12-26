---
author: Piyush Tiwari
pubDatetime: 2026-12-26T09:30:00Z
title: "Promptu: Building an Invisible Teleprompter for macOS, Windows and Linux with Tauri 2"
slug: promptu-invisible-teleprompter
featured: false
draft: false
tags:
  - rust
  - tauri
  - macos
  - windows
  - desktop-apps
description: "How I built Promptu, a teleprompter that sits under your camera and stays out of screen shares: capture hiding per OS, a non-activating panel in the MacBook notch, and the bugs that only showed up in real calls."
---

**Website:** [promptu.piyushtiwari.engineer](https://promptu.piyushtiwari.engineer) · **Code:** [github.com/webbedpiyush/promptu](https://github.com/webbedpiyush/promptu)

![The Promptu prompter panel scrolling a script, with a cue in square brackets shown dimmed](/assets/promptu-prompter.png)

## TL;DR

I built **Promptu**, a teleprompter that sits right under your camera so you keep eye contact while you read, and that the people on your call can't see:

- The panel is **left out of screen shares, screenshots and recordings** on Windows (`WDA_EXCLUDEFROMCAPTURE`) and macOS (`NSWindow.sharingType = .none`).
- On a MacBook it **docks into the notch**, as a panel that never takes focus, so pausing it doesn't pull you out of Zoom or Keynote.
- Scripts are **plain Markdown files**, scrolled at a words-per-minute speed, with `[cues]` for yourself and global shortcuts that work while another app is in front.
- One **Tauri 2** codebase (Rust and TypeScript, about 660 lines of Rust) builds installers for macOS, Windows and Linux in CI.

The first working version took a day. Some of the bugs that mattered most only appear in the middle of a call, so this post covers those too.

## Why I Built This

Reading notes on a call or a recording makes your eyes drift away from the lens. A normal notes window has a worse problem: it shows up the moment you share your screen.

Before writing any code I looked at what already exists. On the Mac, this is a solved problem, and mostly a free one: NotchPrompter and Cue are open source, Aira is free, Notchie costs $29.99, and there are half a dozen more. Every one of them is **macOS only**. Nobody covered Windows or Linux, and that's where Promptu fits: the same idea, on all three.

## Table of contents

## What It Does

![The Promptu editor: a list of scripts, the script being edited, and playback and panel settings](/assets/promptu-editor.png)

- **Under the camera.** The panel hangs from the top center of the screen. On a MacBook with a notch it sits above the menu bar and blends into the notch. Or switch to Floating and drag it anywhere; it remembers where you left it.
- **Hidden from screen sharing.** On by default, for both the prompter and the editor.
- **Scrolls at your speed.** Set words per minute and the editor shows the word count and how long the script takes to read. There's a 3-2-1 countdown, a progress bar, click-to-pause and the scroll wheel for moving by hand.
- **Cues.** Text in `[brackets]` or `(parentheses)` is a note for you: shown dimmed, and not counted as words. `# Heading` lines become section labels.
- **Scripts are Markdown files** in `Documents/Promptu`, so you can edit them in any app and sync the folder however you like.
- **Global shortcuts** (⌃⌥ on a Mac, Ctrl+Alt elsewhere) for play, speed, back and forward, and hide, plus a menu bar / tray icon.

## The Hard Part: Hiding a Window From Screen Capture

There's no cross-platform way to say "don't capture this window." Each OS has its own answer, and one of them has none.

| OS | How | What happens |
|---|---|---|
| Windows 10 (2004+) / 11 | `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` | Left out of Windows Graphics Capture, so Zoom, Teams, Meet and OBS don't see it |
| macOS | `NSWindow.sharingType = .none` | Hidden from many capture apps; reports differ for ScreenCaptureKit on macOS 15+ |
| Linux | No standard API | Not hidden. Share a single window, or keep the prompter on a screen you don't share |

Tauri's `set_content_protected` makes exactly the Windows and macOS calls, so the hiding itself is one line. Knowing whether it *works* is the hard part.

On Windows it's well defined. On older Windows, the only option is `WDA_MONITOR`, which shows a black box instead of hiding the window: better than leaking your script, but obvious to everyone on the call.

On macOS the reports conflict. Issues on the Tauri and Electron trackers say ScreenCaptureKit ignores `.none` from macOS 15. Meanwhile NotchPrompter, which requires macOS 15, relies on `.none` alone, and its own screenshot code has to switch the window to `.readOnly` first because the window server hides it otherwise. So it hides the window from at least some modern capture paths, and the answer may differ per app.

Rather than trust either side, I wrote **`tools/captest`**, a tiny Swift program that opens two windows: a red one with `sharingType = .none` and a green control. Start a share in Zoom, Meet or QuickTime and look at what the other side sees. If they see red, that app ignores the setting. It grew out of an earlier experiment of mine, [invisible-window](https://github.com/webbedpiyush/invisible-window).

Linux has no equivalent at all. On X11 any client can read the whole screen. On Wayland, capture goes through xdg-desktop-portal and PipeWire, and the compositor decides; Hyprland has a per-window `no_screen_share` rule, and KDE and GNOME have nothing comparable yet. Promptu says so in the app instead of pretending.

## Living in the Notch

A MacBook's camera sits in the notch, so that's where the text should be. Getting a window there takes a few AppKit details Tauri doesn't cover:

- **Above the menu bar.** The panel's window level is `NSMainMenuWindowLevel + 1` (25): above the menu bar so it can sit in the notch area, but below menus and the screen saver.
- **On every Space, even next to full-screen apps.** Collection behavior `CanJoinAllSpaces | FullScreenAuxiliary | Stationary | IgnoresCycle`, so it follows you into a full-screen Keynote and stays out of ⌘-Tab.
- **Measuring the notch.** `safeAreaInsets().top` gives the height of the camera housing, and the screen's `auxiliaryTopLeftArea` and `auxiliaryTopRightArea` give the space on either side, so the notch width is what's left between them. The prompter keeps that strip empty and starts the text just below it.

## The Bug That Mattered Most: Stealing Focus

In the first version, clicking the prompter to pause it activated Promptu, and keyboard focus left Zoom, Meet or Keynote. On a call, that means your next keystroke goes to the wrong app, which defeats the point of a tool that's meant to go unnoticed.

The cause: the prompter was an ordinary `NSWindow`, and clicking an ordinary window makes its app active. The fix was to turn it into a **non-activating `NSPanel`** (with [tauri-nspanel](https://github.com/ahkohd/tauri-nspanel)) that can't become the key or main window, floats, and doesn't hide when Promptu isn't the active app. The first click is accepted even when another app is in front, so pausing works without a second click.

```rust
tauri_panel! {
    panel!(PrompterPanel {
        config: {
            can_become_key_window: false,
            can_become_main_window: false,
            is_floating_panel: true,
            hides_on_deactivate: false
        }
    })
}
```

Now you can click, scroll and pause the prompter while Zoom keeps the keyboard.

## Scrolling at a Reading Speed

Speed is set in words per minute, not pixels, because that's how people think about reading. The scroll engine turns one into the other:

```ts
function pxPerSecond(): number {
  const seconds = (Math.max(words, 1) / settings.speedWpm) * 60;
  return maxOffset() / seconds;
}
```

Each `requestAnimationFrame` moves the text by `pxPerSecond() × dt`, with `dt` capped at 100 ms so a stalled frame doesn't make it jump. Cues and headings are left out of the word count, so a script full of stage directions doesn't scroll too fast. The movement is a CSS `translateY`, which keeps it smooth on a transparent always-on-top window.

## Smaller Bugs Worth Knowing About

- **The countdown never went away.** The 3-2-1 overlay used `display: grid`, which overrode the `hidden` attribute, so it stayed on top and dimmed the script all the time.
- **The reading speed reset to 140 wpm on every launch.** The prompter sent its default speed before it received the saved settings, and the editor saved that default over the user's choice. The prompter now waits for the settings before it reports anything.
- **A floating panel forgot where it was dragged.** Its position is now saved when it moves, and a saved position that's no longer on a connected screen is ignored, so unplugging a monitor can't strand it off-screen.
- **Closing the editor left Promptu running with no window.** It now saves the script and quits.

## Shipping to Three OSes

GitHub Actions builds installers for macOS (Apple Silicon and Intel), Windows and Linux on every push, and a version tag attaches them to a draft GitHub Release for me to check before publishing. Script parsing and settings are covered by `bun test`, and storage by `cargo test`. The builds aren't code-signed yet, so macOS and Windows show their usual warnings for an unknown developer.

## What I Learned

- **Research before code.** Looking at existing apps first turned "a teleprompter" into "the cross-platform one," which is the version worth building.
- **Measure the platform claim.** "Hidden from screen share" is easy to say and hard to verify. A small test tool settles what conflicting GitHub issues can't.
- **Test where it's used.** Focus stealing only shows up with a call app in front, so it's worth testing a tool like this alongside Zoom, not on its own.
- **Be honest about limits.** Linux can't hide the window, so the app and the README say so and suggest workarounds.

## What's Next

- **v0.2, prove it's invisible.** Test hiding on real Zoom, Meet, Teams, OBS and QuickTime calls on macOS and Windows and publish the results, add a built-in "share check" that captures the screen and shows whether the prompter is visible, and choose which monitor it docks to.
- **v0.3, voice-follow.** Scroll as you speak, with on-device speech recognition on every OS, keeping your place when you skip a line or say "uh."
- **v0.4, remote control.** A phone remote over the local network.
- **v1.0.** Code-signed builds, auto-update and wider Wayland support.

Promptu is MIT-licensed. If you try it on a call, I'd love to hear whether the other side could see it: [github.com/webbedpiyush/promptu](https://github.com/webbedpiyush/promptu).
