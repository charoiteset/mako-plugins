// node --test test/  Checks every public copy's installer in a made-up home folder, with stand-ins for launchctl, curl and Mako's command. Free, and nothing real is started.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it as test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const homes = [];
after(() => homes.forEach((home) => fs.rmSync(home, { recursive: true, force: true })));
const folders = { "disk-management": "disk-management", feed: "feed", definition: "definition", "player-for-spotify": "player-for-spotify", "agent-map": "waiting/agent-map" };
const present = Object.entries(folders).filter(([, folder]) => fs.existsSync(path.join(root, folder)));

function newHome(id) {
  const home = fs.realpathSync(fs.mkdtempSync("/tmp/mp-"));
  homes.push(home);
  const mako = path.join(home, "Library/Application Support/mako"), bin = path.join(home, ".local/bin"), log = path.join(home, "log");
  fs.mkdirSync(bin, { recursive: true });
  const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`, { mode: 0o755 });
  stub("launchctl", "");
  stub("curl", "exit 22"); // no network
  stub("swiftc", "exit 1");
  stub("defaults", "echo 0.32.3");
  if (id) fs.cpSync(path.join(root, folders[id]), path.join(mako, "plugins", id), { recursive: true });
  return { home, mako, stub, bin, said: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : ""), env: { HOME: home, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, TMPDIR: os.tmpdir() } };
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

describe("install", { concurrency: 6 }, () => {
for (const [id] of present) test(`${id}: the installer registers a helper that cleans up after the plugin`, async () => {
  const { home, mako, env, said } = newHome(id), file = path.join(mako, "plugins", id, "helper/install.sh"), plist = path.join(home, `Library/LaunchAgents/local.mako.${id}.plist`);
  const out = execFileSync("sh", [file], { env, encoding: "utf8" });
  execFileSync("sh", [file], { env, stdio: "ignore" }); // safe to run again
  assert.match(out, /is set up\. Open it in Mako\./);
  assert.match(said(), /launchctl bootstrap gui/);
  const job = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", plist], { encoding: "utf8" })), [shell, flag, start, , main] = job.ProgramArguments;
  assert.deepEqual([shell, flag, job.ProgramArguments.length], ["/bin/sh", "-c", 7]);
  assert.ok(fs.existsSync(main), main);
  if (main.endsWith("server.mjs")) assert.equal(job.KeepAlive, true);
  else assert.deepEqual(job.WatchPaths, [path.join(mako, "plugin-data", id, "files/global/in")]);
  assert.ok(JSON.parse(fs.readFileSync(path.join(mako, "plugin-data", id, "files/global/ready.json"), "utf8")).at);
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /__[A-Z]+__/);

  fs.rmSync(path.join(mako, "plugins", id), { recursive: true });
  execFileSync(shell, [flag, start, ...job.ProgramArguments.slice(3)], { env: { ...env, PATH: `${home}/.local/bin:${env.PATH}` } });
  assert.ok(!fs.existsSync(plist), "it's gone with the plugin");
  assert.match(said(), new RegExp(`launchctl bootout gui/\\d+/local\\.mako\\.${id}\\n$`));
});

for (const id of present.map(([id]) => id).filter((id) => fs.existsSync(path.join(root, folders[id], "helper/server.mjs")))) test(`${id}: the helper stops for macOS to start the new one when an update replaces it`, async () => {
  const { mako, env } = newHome(id), folder = path.join(mako, "plugins", id), view = path.join(mako, "plugin-data", id, "files/global/view.json");
  const server = spawn(process.execPath, [path.join(folder, "helper/server.mjs")], { env, stdio: "inherit" });
  const ended = new Promise((done) => server.on("exit", done));
  for (let i = 0; i < 100 && !fs.existsSync(view); i++) await wait(50);
  const page = await fetch(JSON.parse(fs.readFileSync(view, "utf8")).url);
  assert.equal(page.status, 200);
  await wait(5500);
  assert.equal(server.exitCode, null, "it runs on while nothing changes");
  fs.cpSync(folder, `${folder}.new`, { recursive: true });
  fs.renameSync(folder, `${folder}.old`);
  fs.renameSync(`${folder}.new`, folder);
  assert.equal(await Promise.race([ended, wait(8000).then(() => "still running")]), 0);
});

test("one line installs: Mako's own command is checked, then the registry, the plugin and its helper", () => {
  const { home, mako, env, stub, said } = newHome(), release = path.join(home, "release"), arch = os.arch() === "arm64" ? "arm64" : "amd64", name = `mako-cli-0.32.3-darwin-${arch}`;
  fs.mkdirSync(path.join(release, name), { recursive: true });
  fs.writeFileSync(path.join(release, name, "mako"), `#!/bin/sh\necho "mako $*" >> "${home}/log"\n[ "$2" != install ] || { mkdir -p "${mako}/plugins"; cp -R "${root}/$3" "${mako}/plugins/$3"; }\n`, { mode: 0o755 });
  execFileSync("tar", ["czf", `${name}.tar.gz`, name], { cwd: release });
  fs.writeFileSync(path.join(release, `${name}.tar.gz.sha256`), execFileSync("shasum", ["-a", "256", `${name}.tar.gz`], { cwd: release }));
  stub("curl", `cp "${release}/$(basename "$2")" "$4"`);
  const install = (...ids) => spawnSync("sh", ["-s", ...ids], { input: fs.readFileSync(path.join(root, "install.sh")), env: { ...env, PATH: `${home}/.local/bin:${env.PATH}` }, encoding: "utf8" });
  const first = install("definition", "feed");
  assert.equal(first.status, 0, first.stderr);
  const url = "https://github.com/charoiteset/mako-plugins";
  for (const line of [`mako plugins registries add ${url}`, `mako plugins install definition --registry ${url}`, `mako plugins install feed --registry ${url}`]) assert.ok(said().includes(line), line);
  assert.doesNotMatch(said(), /plugins grant/);
  assert.match(first.stdout, /Definition is set up[^]*Feed is set up[^]*allow what they ask for in Mako/);
  assert.equal(install("definition").status, 0);
  assert.match(said(), /mako plugins update definition/);

  const manifest = path.join(mako, "plugins/definition/plugin.toml");
  fs.writeFileSync(manifest, fs.readFileSync(manifest, "utf8").replace('"charoiteset"', '"local"'));
  assert.match(install("definition").stdout, /already have another plugin called definition/);
  fs.appendFileSync(path.join(release, `${name}.tar.gz`), "x");
  const damaged = install("feed");
  assert.equal(damaged.status, 1);
  assert.match(damaged.stdout, /damaged/);
});

test("Set up opens a new session where the plugin knows a project, and copies the prompt where it doesn't", async () => {
  const { setUp } = await import("../feed/setup.js");
  const press = async (mako, refuses) => {
    const did = {};
    await setUp(mako, { toast: (said) => { did.toast = said; }, window: { newSession: async (session) => { if (refuses) throw new Error("no"); did.opened = session; }, copyText: async ({ text }) => { did.copied = text; } } }, "feed", "Feed");
    return did;
  };
  const files = { listProjects: async () => ({ projects: [{ roots: ["/work"] }] }) };
  const opened = await press({ files });
  assert.equal(opened.opened.folder, "/work");
  assert.match(opened.opened.prompt, /plugins\/feed\/helper\/install\.sh/);
  assert.equal(opened.copied, undefined);
  assert.equal((await press({ sessions: { listSessions: async () => ({ sessions: [{ project: "/chat" }] }) } })).opened.folder, "/chat");
  assert.match((await press({})).copied, /Finish setting up the "Feed" plugin/);
  assert.match((await press({ files }, true)).toast, /Paste it/);
});
});
