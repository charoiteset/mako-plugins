// The Up next tab with made-up projects. Run: node --test test/*.test.mjs
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import plugin from "../feed/main.js";

const HOME = "/Users/me", DAY = 86400000;
const ui = new Proxy({}, { get: (_, kind) => (...a) => (kind === "list" ? { kind, a: [a[0].map(a[1])] } : { kind, a }) });
const flat = (n, out = []) => {
  if (Array.isArray(n)) n.forEach((x) => flat(x, out));
  else if (n && typeof n === "object") { if (n.kind) out.push(n); Object.values(n).forEach((x) => flat(x, out)); }
  return out;
};
const chat = (at, more = {}) => ({ id: "c1", cwd: `${HOME}/x`, title: "A chat", asked: "", left: "", at, ...more });
const repo = (name, more = {}) => ({
  key: name.toLowerCase(), name, repo: `me/${name}`, url: `https://github.com/me/${name}`, description: "", mine: true, archived: false, empty: false, folder: `${HOME}/${name}`, folders: [`${HOME}/${name}`],
  there: true, work: true, changed: 0, ahead: 0, earlier: [], last: chat(Date.now() - DAY), ...more,
});

let files, state, ctx, block, sessions, opened;
const saved = (name) => JSON.parse(files[name] ?? "null");
const asked = (job) => Object.keys(files).filter((f) => f.startsWith(`in/${job}-`)).map((f) => saved(f));
const draw = () => flat(block.render(state, ui, ctx));
const columns = () => Object.fromEntries(draw().filter((n) => n.a.at(-1)?.key?.startsWith?.("column-")).map((c) => [c.a[1].key.slice(7), flat(c.a[0]).filter((n) => n.a[1]?.variant === "heading").map((n) => n.a[0])]));
const button = (text) => draw().find((n) => n.kind === "button" && n.a[0] === text)?.a[1];
const says = (text) => JSON.stringify(draw()).includes(text);
const tap = ([name, ...args], ...more) => block.on[name](state, ctx, ...args, ...more);
const put = async (name, value) => { files[name] = JSON.stringify({ at: Date.now(), ...value }); await block.load(state, ctx); };

beforeEach(async () => {
  sessions = []; opened = [];
  files = { "ready.json": "{}",
    "view.json": JSON.stringify({ at: Date.now(), mail: [], prs: {}, zone: 0 }),
    "projects.json": JSON.stringify({
      at: Date.now(), failed: {}, projects: [repo("Alpha"), repo("Beta", { last: chat(Date.now()) }), repo("Gone", { there: false, folders: [], work: false }), repo("Homework", { archived: true, there: false, folders: [] }), repo("Blank", { empty: true, last: chat(Date.now() - 2 * DAY, { id: "", title: "" }) })],
      others: [{ key: "sketch", name: "Sketch", folder: `${HOME}/Sketch`, folders: [`${HOME}/Sketch`], there: true, earlier: [], last: chat(Date.now() - DAY) }],
    }),
  };
  ctx = {
    tab: { params: {} }, values: {}, toast() {}, window: { newSession: async (r) => { opened.push(r); }, copyText: async () => {}, openUrl: async () => {} },
    datafs: { read: async (f) => { if (!files[f]) throw Object.assign(Error(f), { code: "not-found" }); return { text: files[f] }; }, write: async (f, text) => { files[f] = text; } },
  };
  const blocks = {};
  plugin.activate({
    commands: { register() {} }, blocks: { register: (name, b) => { blocks[name] = b; }, reload() {} }, sessions: { listSessions: async () => ({ sessions }) },
    files: { listProjects: async () => ({ projects: [{ id: "1", name: "My Alpha", roots: [`${HOME}/Alpha`] }] }) },
  });
  block = blocks.prs;
  state = structuredClone(block.state);
  await block.load(state, ctx);
  block.on.filter(state, ctx, "projects");
});

test("columns are in the order asked for, with repositories by their own names", () => {
  assert.deepEqual(draw().filter((n) => n.a.at(-1)?.key?.startsWith?.("column-")).map((c) => flat(c.a[0]).find((n) => n.a[1]?.weight === "medium").a[0]), ["Planned", "Unfinished", "Dead project", "Folder missing"]);
  assert.deepEqual(columns(), { planned: [], unfinished: ["Beta", "Alpha", "Blank"], dead: ["Homework"], missing: ["Gone"] });
  assert.ok(!says("Paused"));
});

test("a repository that's open in Mako stays on the board", async () => {
  sessions = [{ id: "s", project: `${HOME}/Alpha` }];
  await block.load(state, ctx);
  assert.ok(columns().unfinished.includes("Alpha"));
});

test("projects without a repository are under the board, with a page and a way to back them up", async () => {
  assert.ok(says("Not on GitHub"));
  await tap(button("Sketch").onTap);
  await tap(button("Back up to GitHub").onTap);
  assert.equal(opened[0].folder, `${HOME}/Sketch`);
  assert.match(opened[0].prompt, /isn't on GitHub/);
});

test("Organize asks once, shows that it's busy, and places what comes back", async () => {
  await tap(button("Organize").onTap);
  assert.ok(says("Organizing…") && !button("Organize"));
  await tap(["organize"]);
  assert.equal(asked("organize").length, 1);
  assert.equal(block.refresh(state), 15);
  await put("organize.json", { projects: { alpha: { column: "dead", now: "Replaced by Beta.", why: "", action: "archive", questions: [], at: Date.now() }, blank: { column: "planned", now: "Nothing built.", why: "", action: "none", questions: [], at: Date.now() }, gone: { column: "unfinished", now: "Half done.", why: "", action: "none", questions: [], at: Date.now() } } });
  assert.deepEqual(columns(), { planned: ["Blank"], unfinished: ["Beta"], dead: ["Alpha", "Homework"], missing: ["Gone"] });
  assert.ok(button("Organize") && says("Replaced by Beta.") && says("Alpha could be archived."));
});

test("a summary outlives a new chat, but not days of work", async () => {
  const placed = (at) => ({ projects: { beta: { column: "unfinished", action: "none", now: "A radio.", questions: [], at } } });
  await put("organize.json", placed(Date.now() - 3600000));
  assert.ok(says("A radio."));
  await put("organize.json", placed(Date.now() - 4 * DAY));
  assert.ok(!says("A radio."));
});

test("a failed or lost run is said, and what was placed before stays", async () => {
  await put("organize.json", { error: "The model took too long.", projects: { alpha: { column: "dead", action: "none", now: "", questions: [], at: 1 } } });
  assert.ok(says("The model took too long.") && columns().dead.includes("Alpha"));
  state.board.askedAt = Date.now() - 11 * 60000;
  assert.ok(says("Organizing didn't finish") && button("Organize"));
});

test("what you move stays, over Claude and GitHub, until you write a note", async () => {
  const menu = draw().find((n) => n.kind === "contextMenu");
  const move = flat(menu).filter((n) => n.kind === "menuItem").map((n) => [n.a[0], n.a[1].onTap]);
  assert.deepEqual(move.map(([name]) => name), ["Move to Planned", "Move to Unfinished", "Move to Dead project", "Remove from Up next"]);
  await tap(move[1][1], "homework");
  await tap(move[2][1], "beta");
  await put("organize.json", { projects: { beta: { column: "planned", action: "none", now: "", questions: [], at: Date.now() } } });
  assert.ok(columns().unfinished.includes("Homework") && columns().dead.includes("Beta"));
  await new Promise((done) => setTimeout(done, 2));
  ctx.values.q = "Add rain";
  await block.on.saveNote(state, ctx, "beta", "q");
  assert.deepEqual(columns().planned, ["Beta"]);
});

test("archiving asks GitHub, waits, and can be undone", async () => {
  await tap(["move", "dead", "alpha"]);
  await block.on.open(state, ctx, "alpha");
  await tap(button("Archive on GitHub").onTap);
  assert.deepEqual(asked("archive"), [{ key: "alpha", repo: "me/Alpha", archived: true }]);
  assert.ok(button("Asking GitHub…").disabled);
  await new Promise((done) => setTimeout(done, 2));
  const view = saved("projects.json");
  view.projects[0].archived = true;
  await put("projects.json", { ...view, at: Date.now() });
  await tap(button("Unarchive").onTap);
  assert.equal(asked("archive").at(-1).archived, false);
  assert.equal(saved("steps.json").placed.alpha.column, "unfinished");
});

test("GitHub's refusal is shown", async () => {
  await put("projects.json", { ...saved("projects.json"), failed: { alpha: "No permission." }, at: Date.now() });
  await block.on.open(state, ctx, "alpha");
  assert.ok(says("No permission."));
});

test("someone else's repository can't be archived", async () => {
  const view = saved("projects.json");
  view.projects[0].mine = false;
  await put("projects.json", { ...view, at: Date.now() });
  await tap(["move", "dead", "alpha"]);
  await block.on.open(state, ctx, "alpha");
  assert.ok(!button("Archive on GitHub") && button("Open on GitHub"));
});

test("opening shows the question from organizing at once, and Claude looks closer without dropping it", async () => {
  await put("organize.json", { projects: { alpha: { column: "unfinished", action: "none", now: "Works.", questions: [{ ask: "Add coins?", options: ["Coins", "No coins"] }], at: Date.now() } } });
  await block.on.open(state, ctx, "alpha");
  assert.ok(says("Add coins?") && button("Coins"));
  assert.deepEqual(asked("suggest"), [{ key: "alpha", keep: true }]);
  await tap(button("Coins").onTap);
  assert.equal(saved("answers.json").alpha[0].answer, "Coins");
});

test("a repository without chats gets a question too, an archived one isn't looked at by itself", async () => {
  await block.on.open(state, ctx, "blank");
  assert.ok(says("Nothing in it yet.") && says("Thinking of a question"));
  await block.on.open(state, ctx, "homework");
  assert.deepEqual(asked("suggest").map((s) => s.key), ["blank"]);
});

test("a repository that isn't on this Mac starts at home, and the agent is told to clone it", async () => {
  ctx.values.q = "Try it";
  await block.on.saveNote(state, ctx, "gone", "q");
  await block.on.sendNote(state, ctx, saved("ideas.json")[0].id);
  assert.equal(opened[0].folder, HOME);
  assert.match(opened[0].prompt, /me\/Gone.*clone it/);
});

test("the note box lists repositories by their names, each once", async () => {
  assert.deepEqual(state.places.map((p) => p.name), ["Alpha", "Beta", "Gone", "Blank", "Home"]);
  await block.on.place(state, ctx, `${HOME}/Beta`);
  ctx.values.q = "Quick";
  await block.on.park(state, ctx, "q");
  assert.equal(saved("ideas.json")[0].project, "beta");
});

test("a window saved by the version before still opens, also as a narrow panel", async () => {
  for (const key of ["board", "changing"]) delete state[key];
  delete ctx.tab;
  await block.load(state, ctx);
  assert.ok(columns().unfinished.length && !draw().some((n) => n.kind === "grid"));
});
