# Feed

![](../images/feed/art.jpg)

What happened on your pull requests, as mail, and a board of all your GitHub repositories.

## Monitor

Reviews, comments, failed checks, conflicts and merges, on all of GitHub, from the last 30 days. What waits for you says **Needs you**. **Fix via agent** starts an agent in your copy of the repository, with the comments in its prompt. It shows you the change before it pushes or replies.

![Feed's Monitor tab, and an open review comment](../images/feed/monitor.jpg)

## Up next

Every repository, by where it stands. **Organize** has a model sort them, write one line about each, and suggest what to archive or back up. What you move yourself stays where you put it.

![Feed's board, with the columns Planned, Unfinished, Dead project and Folder missing](../images/feed/up-next.jpg)

Open one for what's left, a question that moves it forward, things to do next, and a scratchpad. Send turns any of them into a new session.

![A project in Feed, with a question, a to-do list and a scratchpad](../images/feed/project.jpg)

## Install

**Let an agent do it.** Paste this into any chat in Mako:

```text
Install the "Feed" plugin for Mako on this Mac. Download https://raw.githubusercontent.com/charoiteset/mako-plugins/main/install.sh, read it, tell me in a sentence or two what it does, then run it with: sh install.sh feed
If something is missing, such as Node, ask me before you install it. Don't allow the plugin's permissions for me, I'll do that in Mako. Never ask me for a key or password in this chat.
```

**Or from Mako's store.** Open Settings > Plugins > Registries and add `https://github.com/charoiteset/mako-plugins`. Install Feed under Find plugins, allow what it asks for, open it, and press **Set up**. That gives you a prompt that finishes the job.

**Or in Terminal.** `curl -fsSL https://raw.githubusercontent.com/charoiteset/mako-plugins/main/install.sh | sh -s feed`

Update and remove it in Mako, under Settings > Plugins. Its helper follows by itself.

## Good to know

- Needs a Mac, Mako 0.32.3 or later, [Node](https://nodejs.org), [Claude Code](https://claude.com/claude-code), and [GitHub's command line tool](https://cli.github.com), both signed in. Feed uses those sign-ins and never sees a key.
- It looks for your copies in your home folder, in folders there such as `Developer`, `Projects`, `code` and `src`, and wherever you've had a chat with Claude.
- Organize, To do and the questions are sent to the model you picked in the settings, on your own account: your repositories' descriptions, READMEs and recent commits, the end of your last chats there, Claude's memory notes, and [claude-mem](https://github.com/thedotmack/claude-mem)'s if you have it. Opening a project starts this for that project.
- Archiving happens only when you press it, and can be undone.
