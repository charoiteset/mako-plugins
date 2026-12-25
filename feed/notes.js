// Notes: write a stray idea down, stay on your task, and start an agent on it later. Each belongs to a project in Up next.
import { ago, ask, newSession, readJson } from "./panel.js";
import { decisions } from "./answers.js";

const DAY = 86400000;

export const notesState = { ideas: [], places: [], space: "", folder: "", box: 0, typing: false };

const homeOf = (folder) => folder.match(/^\/Users\/[^/]+/)?.[0];
// The repository a folder is a copy of. Any other project gets its name and key from its folder, the way the helper does it.
const projectAt = (state, folder) => {
  const repo = (state.work.view?.projects ?? []).find((p) => p.folder === folder || p.folders.includes(folder));
  if (repo) return { key: repo.key, name: repo.name, folder };
  const name = folder === homeOf(folder) ? "Home folder" : folder.split("/").at(-1);
  return { key: name.toLowerCase(), name, folder };
};

// Every prompt carries what you've decided. A project whose folder is gone starts in the home folder, and the agent is told.
export const start = (state, ctx, { key, folder, there, repo }, prompt) => newSession(ctx, there ? folder : homeOf(folder), [
  prompt,
  decisions(state, key),
  !there && repo && `This is about my GitHub repository ${repo}, which has no folder on this Mac that I know of. Look for one first. If there is none, clone it to ${folder}.`,
  !there && !repo && `This project's folder, ${folder}, isn't there anymore. First find out whether it was moved, for example to another folder, GitHub or iCloud, and tell me what you found before you create, change or delete anything.`,
].filter(Boolean).join("\n\n"));

export const notesOf = (state, key) => state.ideas.filter((i) => i.project === key);
export const waitingNotes = (state, key) => notesOf(state, key).filter((i) => !i.sentAt);

// Your repositories, the projects that aren't on GitHub, and those that only have notes.
export function everyProject(state) {
  const found = [...(state.work.view?.projects ?? []), ...(state.work.view?.others ?? [])];
  const others = new Map();
  for (const { project, folder, at } of state.ideas) {
    if (!found.some((p) => p.key === project) && !others.has(project)) others.set(project, { ...projectAt(state, folder), key: project, there: true, last: { at, title: "", asked: "", left: "", app: "", id: "" } });
  }
  return [...found, ...others.values()];
}

export function notes(mako) {
  let askedAt = 0;
  const read = async (state, ctx) => { state.ideas = await readJson(ctx, "ideas.json", []); };

  // The folders a note can go to: those of the projects Mako knows, and your other repositories.
  async function load(state, ctx) {
    state.space = ctx.tab?.params.space ?? "";
    await read(state, ctx);
    await findSent(state, ctx);
    const { projects = [] } = await mako.files.listProjects();
    // By the repository's own name, and each once. Mako's own folder for it comes first, because an agent can start there.
    const known = projects.filter((p) => p.roots?.length).map((p) => ({ name: p.name || p.roots[0].split("/").at(-1), folder: p.roots[0] }));
    state.places = [];
    for (const { name, folder } of [...known, ...(state.work.view?.projects ?? []).filter((p) => !p.archived)]) {
      const { key, name: its } = projectAt(state, folder);
      if (!state.places.some((p) => p.key === key)) state.places.push({ key, name: (state.work.view?.projects ?? []).some((p) => p.key === key) ? its : name, folder });
    }
    const home = homeOf(state.places[0]?.folder ?? "");
    if (home && !state.places.some((p) => p.folder === home)) state.places.push({ key: "home folder", name: "Home", folder: home });
    // The one picked by hand for this space, or its first project. A space without one gets the home folder.
    const picked = (await readJson(ctx, "spaces.json", {}))[state.space];
    const { spaces = {} } = state.work.view ?? {};
    const inSpace = (spaces[state.space] ?? []).map((id) => projects.find((p) => p.id === id)?.roots?.[0] ?? id);
    const placeOf = (folder) => state.places.find((p) => folder && p.key === projectAt(state, folder).key)?.folder;
    state.folder = [picked, ...inSpace, home, state.places[0]?.folder].map(placeOf).find(Boolean) ?? "";
  }

  // Notes whose New session window was opened, while the prompt may still be sent.
  const opened = (state, forMs) => state.ideas.some((i) => !i.sentAt && Date.now() - i.clickedAt < forMs);
  // "Started" is for prompts that were really sent. The helper finds those in the chat history.
  async function findSent(state, ctx) {
    if (!opened(state, DAY)) return;
    const { sent = {} } = state.work.view ?? {};
    if (state.ideas.some((i) => !i.sentAt && sent[i.id])) await change(state, ctx, (ideas) => ideas.map((i) => (sent[i.id] ? { ...i, sentAt: sent[i.id] } : i)));
    if (opened(state, DAY)) await askHelper(ctx);
  }
  async function askHelper(ctx) {
    if (Date.now() - askedAt < 12000) return; // its answer draws the panel again, which must not ask again
    askedAt = Date.now();
    await ask({}, ctx, "projects");
  }
  // Reads first, because the same panel can be open in two windows.
  async function change(state, ctx, edit) {
    await read(state, ctx);
    state.ideas = edit(state.ideas);
    await ctx.datafs.write("ideas.json", JSON.stringify(state.ideas));
    mako.blocks.reload("prs");
  }
  async function add(state, ctx, field, { key, folder }) {
    const text = (ctx.values[field] ?? "").trim();
    if (!text) return;
    const at = Date.now();
    await change(state, ctx, (ideas) => [{ id: `${at}`, text, at, project: key, folder }, ...ideas]);
    Object.assign(state, { box: state.box + 1, typing: true }); // a new key empties the box, and it keeps the cursor for the next one
  }

  // Over the board: a note for any project, also one you're working on now, which the board leaves out until it has one.
  function quick(state, ui, wide) {
    const box = `note-${state.box}`;
    const place = state.places.find((p) => p.folder === state.folder);
    const where = place ? [ui.menu({ text: place.name, icon: "folder" }, state.places.map((p, i) => ui.menuItem(p.name, { key: `place-${i}`, checked: p.folder === state.folder, onTap: ["place", p.folder] })), { key: "place", variant: "outline", tooltip: "The project this note is for" })] : [];
    const input = ui.input("", { key: box, placeholder: "Add a note…", grow: 1, autoFocus: state.asTab || state.typing, onSubmit: ["park", box] });
    const button = ui.button("Add", { key: "park", variant: "primary", disabled: !place, onTap: ["park", box] });
    return wide ? ui.row([input, ...where, button], { key: "quick", gap: 8 }) : ui.column([ui.row([input, button], { gap: 8 }), ui.row(where)], { key: "quick", gap: 8 });
  }

  // The last card of a project's page: Enter adds what you write to the list under it, and each line there can be sent.
  function card(state, ui, p) {
    const box = `prompt-${p.key.replace(/[^a-z0-9]+/g, "-")}-${state.box}`; // its own, so that a draft doesn't follow you to another project
    const mine = notesOf(state, p.key);
    return ui.card([
      ui.text("Scratchpad", { variant: "heading" }),
      ui.input("", { key: box, placeholder: "Write a prompt or a note, then press Enter…", autoFocus: state.typing, onSubmit: ["saveNote", p.key, box] }),
      ...mine.flatMap((note, i) => [
        ui.divider(),
        ui.row([
          ui.column([
            ui.text(note.text),
            ui.text(note.sentAt ? "Started" : ago(note.at), { size: "small", tone: note.sentAt ? "accent" : "muted" }),
          ], { gap: 2, grow: 1 }),
          ui.button("Send", { key: `note-send-${i}`, variant: "outline", tooltip: "Opens a new session with this note", onTap: ["sendNote", note.id] }),
          ui.button("", { key: `note-delete-${i}`, icon: "x", variant: "ghost", tooltip: "Delete this note", onTap: ["deleteNote", note.id] }),
        ], { key: `note-row-${i}`, gap: 8 }),
      ]),
    ], { key: "scratchpad" });
  }

  const on = {
    async place(state, ctx, folder) {
      state.folder = folder;
      const picked = await readJson(ctx, "spaces.json", {});
      await ctx.datafs.write("spaces.json", JSON.stringify({ ...picked, [state.space]: folder }));
    },
    park: (state, ctx, field) => add(state, ctx, field, projectAt(state, state.folder)),
    saveNote: (state, ctx, key, field) => add(state, ctx, field, everyProject(state).find((p) => p.key === key)),
    async sendNote(state, ctx, id) {
      const note = state.ideas.find((i) => i.id === id);
      const at = Date.now();
      const project = everyProject(state).find((p) => p.key === note.project);
      const { last } = project;
      await start(state, ctx, project, [
        note.text,
        last.id && `For context, the last chat here was "${last.title}" (Claude session ${last.id}).`,
        last.asked && `The last thing I asked: ${last.asked}`,
        last.left && `It ended with: ${last.left}`,
      ].filter(Boolean).join("\n\n"));
      await change(state, ctx, (ideas) => ideas.map((i) => (i.id === id ? { ...i, clickedAt: at, sentAt: undefined } : i)));
    },
    deleteNote: (state, ctx, id) => change(state, ctx, (ideas) => ideas.filter((i) => i.id !== id)),
  };
  // While a prompt may still be sent, look again soon.
  return { load, quick, card, on, soon: (state) => opened(state, 10 * 60000) };
}
