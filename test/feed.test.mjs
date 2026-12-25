// The helper in a made-up home folder, with stand-ins for gh, claude and mako. Run: node --test test/*.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const HELPER = path.join(import.meta.dirname, "../feed/helper/helper.mjs");
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "feed-test-")));
const at = (rest) => path.join(home, rest), FEED = at("Library/Application Support/mako/plugin-data/feed/files/global");
const put = (file, text, mode) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, { mode }); };
const env = { ...process.env, HOME: home, PATH: `${at("bin")}:${process.env.PATH}` };
const helper = (...args) => execFileSync(process.execPath, [HELPER, ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const read = (name) => JSON.parse(fs.readFileSync(path.join(FEED, name), "utf8"));
const git = (folder, ...args) => execFileSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { env, stdio: "ignore" });
const clone = (folder, remotes) => {
  fs.mkdirSync(folder, { recursive: true });
  git(folder, "init", "-b", "main");
  for (const [name, repo] of Object.entries(remotes)) git(folder, "remote", "add", name, `https://github.com/${repo}.git`);
};
const chat = (cwd, title, minutesAgo) => put(at(`.claude/projects/${cwd.replace(/[^a-zA-Z0-9]/g, "-")}/${title.replaceAll(" ", "")}.jsonl`),
  [{ cwd, entrypoint: "cli", type: "user", timestamp: new Date(Date.now() - minutesAgo * 60000).toISOString(), message: { content: title } }, { type: "ai-title", aiTitle: title }].map((l) => JSON.stringify(l)).join("\n"));
const repo = (name, more = {}) => ({
  name, nameWithOwner: `me/${name}`, url: "", description: "", isArchived: false, isEmpty: false, createdAt: "2026-01-01T00:00:00Z", viewerCanAdminister: true, parent: null, pullRequests: { totalCount: 0 }, readme: { text: `Readme of ${name}` },
  files: { entries: [] }, defaultBranchRef: { target: { history: { nodes: [{ messageHeadline: `Commit in ${name}`, committedDate: "2026-02-01T00:00:00Z" }] } } }, ...more,
});
const place = (key, column, action) => ({ key, column, action, why: "w", now: "n", questions: [{ ask: "q", options: ["a", "b"] }] });

before(() => {
  put(at("gh.json"), JSON.stringify({ data: { viewer: { repositories: { nodes: [repo("tool"), repo("tool-private"), repo("Old-Game"), repo("fresh", { isEmpty: true, defaultBranchRef: null, readme: null, files: null }), repo("away"), repo("done", { isArchived: true })] } } } }));
  put(at("bin/gh"), `#!/bin/sh\necho "$@" >> '${at("gh.log")}'\n[ "$1" = api ] && cat '${at("gh.json")}'\n[ "$3" != me/away ] || { echo "No permission" >&2; exit 1; }\n`, 0o755);
  put(at("bin/claude"), `#!/bin/sh\ncat > '${at("asked.txt")}'\ncat '${at("claude.json")}'\n`, 0o755);
  put(at("Library/Application Support/mako/plugin-data/feed/bin/mako"), `#!/bin/sh\necho '{"state":{"spaces":{}},"models":[]}'\n`, 0o755);
  put(at("claude.json"), JSON.stringify({ structured_output: { projects: [place("tool", "dead", "archive"), place("old-game", "dead", "archive"), place("fresh", "planned", "backup"), place("away", "unfinished", "backup"), place("done", "dead", "archive"), place("made-up", "dead", "archive")] } }));
  clone(at("tool-src"), { origin: "me/tool", private: "me/tool-private" });
  clone(at("tool-src-pr-one"), { origin: "me/tool" });
  for (const folder of ["tool-src", "tool-src-pr-one"]) {
    put(at(`${folder}/a.txt`), "x");
    git(at(folder), "add", ".");
    git(at(folder), "commit", "-m", "a");
  }
  put(at("Projects/Old Game/plan.md"), "x");
  clone(at("Developer/fresh"), { origin: "me/fresh" });
  clone(at("Projects/WORK"), { origin: "me/fresh" });
  put(at("Projects/WORK/art.txt"), "x");
  clone(at("someone-elses"), { origin: "them/thing" });
  put(at("Projects/Sketch/s.txt"), "x");
  put(path.join(FEED, "in/.keep"), "");
  put(path.join(FEED, "steps.json"), JSON.stringify({ placed: { away: { column: "planned", at: 1 } } }));
  chat(at("tool-src"), "Tool work", 50);
  chat(at("tool-src-pr-one"), "Pull request one", 5);
  chat(at("Developer/fresh"), "Empty clone chat", 1);
  chat(at("Desktop/Sketch"), "Sketching", 60); // the folder moved since
  chat(at("someone-elses"), "Looking around", 9);
  chat(home, "At home", 2);
});
after(() => fs.rmSync(home, { recursive: true, force: true }));

test("the board has each repository once, with its folder and last chat", () => {
  const { projects, others } = JSON.parse(helper("feed", "projects"));
  const of = Object.fromEntries(projects.map((p) => [p.name, p]));
  assert.deepEqual(projects.map((p) => p.name), ["tool", "tool-private", "Old-Game", "fresh", "away", "done"]);
  assert.equal(of.tool.last.title, "Pull request one");
  assert.deepEqual(of.tool.earlier, ["Tool work"]);
  assert.equal(of["tool-private"].folder, at("tool-src"), "found by its second remote");
  assert.equal(of["tool-private"].last.title, "Commit in tool-private", "without the other repository's chats");
  assert.equal(of["Old-Game"].folder, at("Projects/Old Game"), "found by name");
  assert.equal(of.fresh.folder, at("Projects/WORK"), "an empty clone gives way to the folder with the work");
  assert.equal(of.away.there, false);
  assert.ok(!("readme" in of.tool));
  assert.deepEqual(others.map((p) => [p.name, p.folder]), [["Sketch", at("Projects/Sketch")]]);
});

test("organizing keeps only advice that fits, and tells the model what the user moved", () => {
  put(path.join(FEED, "in/organize-1-0.json"), "{}");
  helper();
  const { projects, error } = read("organize.json");
  assert.equal(error, "");
  assert.deepEqual(Object.fromEntries(Object.entries(projects).map(([key, p]) => [key, `${p.column} ${p.action}`])), { tool: "dead archive", "old-game": "dead archive", fresh: "planned backup", away: "unfinished none", done: "dead none" });
  const asked = fs.readFileSync(at("asked.txt"), "utf8");
  for (const part of ["# Columns", "# Archive or back up", "# Questions", "The user moved it to: planned", "Readme of tool", "## key: done"]) assert.ok(asked.includes(part), part);
});

test("work that isn't on GitHub is never put up for archiving", () => {
  put(at("tool-src/new.txt"), "not committed"); // in another copy than the one with the newest chat
  put(path.join(FEED, "in/organize-2-0.json"), "{}");
  helper();
  assert.equal(read("organize.json").projects.tool.action, "none");
});

test("archiving tells GitHub, then the board, and says what GitHub refused", () => {
  put(path.join(FEED, "in/archive-1-0.json"), JSON.stringify({ key: "old-game", repo: "me/Old-Game", archived: true }));
  put(path.join(FEED, "in/archive-1-1.json"), JSON.stringify({ key: "away", repo: "me/away", archived: true }));
  put(path.join(FEED, "in/archive-1-2.json"), JSON.stringify({ key: "x", repo: "--help", archived: true }));
  helper();
  const said = fs.readFileSync(at("gh.log"), "utf8");
  assert.ok(said.includes("repo archive me/Old-Game --yes") && !said.includes("--help"));
  assert.deepEqual(read("projects.json").failed, { away: "No permission", x: "That isn't a repository's name." });
});
