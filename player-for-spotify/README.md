# Player for Spotify

![](../images/player-for-spotify/art.jpg)

Play Spotify inside Mako. Type a mood, a song or a link, and it finds something to play, with visuals that move to the music in the colours of the cover.

![The player with three of its visuals. The songs and covers are invented](../images/player-for-spotify/player.jpg)

## The visuals

Six of them, drawn live. Move the pointer through them, or press to push. They can change with the song, on a timer, or stay on one.

![Silk, Jellyfish and Smoke, moving](../images/player-for-spotify/moving.gif)

![All six: Smoke, Ink, Whirlpool, Silk, Ripples and Jellyfish](../images/player-for-spotify/visuals.jpg)

## Install

**Let an agent do it.** Paste this into any chat in Mako:

```text
Install the "Player for Spotify" plugin for Mako on this Mac. Download https://raw.githubusercontent.com/charoiteset/mako-plugins/main/install.sh, read it, tell me in a sentence or two what it does, then run it with: sh install.sh player-for-spotify
If something is missing, such as Node, ask me before you install it. Don't allow the plugin's permissions for me, I'll do that in Mako. Never ask me for a key or password in this chat.
```

**Or from Mako's store.** Open Settings > Plugins > Registries and add `https://github.com/charoiteset/mako-plugins`. Install Player for Spotify under Find plugins, allow what it asks for, open it, and press **Set up**. That gives you a prompt that finishes the job.

**Or in Terminal.** `curl -fsSL https://raw.githubusercontent.com/charoiteset/mako-plugins/main/install.sh | sh -s player-for-spotify`

Update and remove it in Mako, under Settings > Plugins. Its helper follows by itself.

## Connect your Spotify

Spotify wants everyone to bring their own app. It's free and takes two minutes:

1. At [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard), create an app with **Web API** and **Web Playback SDK**. Set its redirect address to `http://127.0.0.1:43217/callback`.
2. Copy its **client ID** into Mako, under Settings > Plugins > player-for-spotify. There's no secret to copy.
3. Open the player and press **Sign in to Spotify**.

## Good to know

- Needs a Mac, Mako 0.32.3 or later, [Node](https://nodejs.org), [Claude Code](https://claude.com/claude-code), signed in, and Spotify Premium.
- The visuals also need Apple's command line tools (`xcode-select --install`). macOS asks whether they may listen to Mako's sound. It's used to move the picture, and never recorded or sent.
- What you type is sent to the model you picked, on your own account. Your Spotify sign-in stays on your Mac.
- Not made or endorsed by Spotify.
