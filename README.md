# Plugins for Mako

![](images/home/art.jpg)

Four plugins for [Mako](https://github.com/ironpark/mako), for the Mac.

| | |
|---|---|
| [**Player for Spotify**](player-for-spotify) | Play music inside Mako, with visuals that move to it |
| [**Feed**](feed) | What happened on your pull requests, and a board of all your repositories |
| [**Disk management**](disk-management) | Which developer caches fill up your Mac, and an agent to clean them |
| [**Definition**](definition) | The hard words in the open chat, explained as the agent writes |

[![Player for Spotify](images/player-for-spotify/player.jpg)](player-for-spotify)

## Install

Paste this into any chat in Mako, with the plugins you want at the end:

```text
Install plugins for Mako on this Mac. Download https://raw.githubusercontent.com/charoiteset/mako-plugins/main/install.sh, read it, tell me in a sentence or two what it does, then run it with: sh install.sh feed disk-management definition player-for-spotify
If something is missing, such as Node, ask me before you install it. Don't allow the plugins' permissions for me, I'll do that in Mako. Never ask me for a key or password in this chat.
```

Or add `https://github.com/charoiteset/mako-plugins` in Mako under Settings > Plugins > Registries, install from Find plugins, and press **Set up** in the plugin.

They use the accounts you're already signed in to on your Mac. None of them comes with a key, and nothing is sent to the author.

All packages are signed with the key fingerprint `85af-15c2-763d-c46d-2a2d-e364-690b-0b0f`.

Something broken? [Open an issue](https://github.com/charoiteset/mako-plugins/issues).

[MIT licence](LICENSE).
