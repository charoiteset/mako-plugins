// The Up next tab: a board of your GitHub repositories. Tapping one opens it, with where it stands, a question, what to do next and its Scratchpad.
// Organize has Claude place them all. What you move yourself stays where you put it.
import { again, ago, ask, follow, loading, reader, readJson, trouble } from "./panel.js";
import { answers } from "./answers.js";
import { everyProject, start, waitingNotes } from "./notes.js";

const GIVE_UP = 5 * 60000; // on a suggestion that never came
const GIVE_UP_ALL = 10 * 60000; // on organizing, which looks at every repository
const ARCHIVING = 60000;
const STILL_TRUE = 3 * 86400000; // what a project is doesn't change with every chat
const KINDS = { continue: ["Continue", "muted"], fix: ["Fix", "warning"], new: ["New", "success"] };

const askedYou = (p) => /\?$|\byour call\b|\bquestions? for you\b/i.test(p.last.left);
const unfinished = (p) => p.changed > 0 || p.ahead > 0 || askedYou(p);
const reason = (p) => (askedYou(p) ? "Asked you" : p.changed ? `${p.changed} uncommitted` : `${p.ahead} unpushed`);
const COLUMNS = [["planned", "Planned"], ["unfinished", "Unfinished"], ["dead", "Dead project"], ["missing", "Folder missing"]];
const MOVES = COLUMNS.slice(0, 3); // a folder is missing or it isn't
const names = (projects) => projects.map((p) => p.name).join(", ").replace(/, ([^,]*)$/, " and $1");

const BACK_UP = "Leave out secrets such as .env files, build output, and files too large for GitHub. Show me what you'd commit before you commit or push anything, and never force-push.";
const backUp = (p) => (p.repo
  ? `Back up this project to its GitHub repository, ${p.repo}. Find what's here that GitHub doesn't have yet: uncommitted files, unpushed commits and branches. ${BACK_UP}`
  : `This project isn't on GitHub. First check that none of my repositories already holds it. Then suggest a name for a private repository and, once I agree, create it and push the project there. ${BACK_UP}`);
const short = (text) => (text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text);
const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : "");

const order = (a, b) => b.last.at - a.last.at; // newest first

// Apart from the mail's own view and mine, because the helper answers for the two separately.
export const projectsState = { work: { view: null, mine: { steps: {}, hidden: {} }, askedAt: 0, silent: false }, tips: { view: {}, asked: {}, again: {} }, board: { view: null, askedAt: 0 }, changing: {} };

export function projects(mako, pad) {
  // steps.json holds what you moved, when you removed a project from the board, and the suggestions you turned down.
  const save = (state, ctx) => ctx.datafs.write("steps.json", JSON.stringify(state.work.mine));

  const suggesting = (state, key) => Date.now() - (state.tips.asked[key] ?? 0) < GIVE_UP;
  // Only while nothing has happened in the project since.
  const tipFor = (state, p) => {
    const tip = state.tips.view[p.key];
    return tip?.at > p.last.at ? tip : null;
  };
  // Until it was looked at by itself, what Claude wrote about it while organizing.
  const briefFor = (state, p) => {
    const placed = placedBy(state, p);
    return tipFor(state, p) ?? (placed?.at > p.last.at - STILL_TRUE ? placed : null);
  };
  const placedBy = (state, p) => state.board.view?.projects?.[p.key];
  const canAsk = (p) => Boolean(p?.repo || p?.last.id);

  // A new note plans a project. Then what you chose counts, then GitHub's archive, then Claude.
  function columnOf(state, p) {
    const mine = state.work.mine.placed?.[p.key];
    if (waitingNotes(state, p.key).some((n) => n.at > (mine?.at ?? 0))) return "planned";
    if (mine) return mine.column;
    if (p.archived) return "dead";
    const column = placedBy(state, p)?.column;
    return column === "planned" || column === "dead" ? column : p.there ? "unfinished" : "missing";
  }
  const toArchive = (state, p) => p.mine && !p.archived && columnOf(state, p) === "dead" && placedBy(state, p)?.action === "archive" && !isChanging(state, p);
  const isChanging = (state, { key, archived }) => {
    const change = state.changing[key];
    return Boolean(change) && change.archived !== archived && Date.now() - change.at < ARCHIVING && (state.work.view?.at ?? 0) <= change.at;
  };
  const organizing = (state) => state.board.askedAt > 0 && Date.now() - state.board.askedAt < GIVE_UP_ALL;

  const asked = answers(mako, changed);

  // Whatever you add, answer or remove, Claude looks again. One look at a time, with one more for what changed during it.
  async function changed(state, ctx, key) {
    if (!canAsk(everyProject(state).find((p) => p.key === key))) return;
    if (suggesting(state, key)) state.tips.again[key] = true;
    else await look(state, ctx, key, true);
  }
  // keep: what's shown now stays as it is where it still fits.
  async function look(state, ctx, key, keep) {
    delete state.tips.again[key];
    const request = {};
    await ask(request, ctx, "suggest", { key, keep });
    state.tips.asked[key] = request.askedAt;
  }
  const thenLook = (act) => async (state, ctx, ...args) => {
    const before = state.ideas.length;
    await act(state, ctx, ...args);
    if (state.open && state.ideas.length !== before) await changed(state, ctx, state.open);
  };

  async function load(state, ctx) {
    await asked.load(state, ctx);
    state.tips.view = (await readJson(ctx, "suggest.json", {})).tips ?? {};
    for (const [key, at] of Object.entries(state.tips.asked)) if ((state.tips.view[key]?.tried ?? 0) >= at) {
      delete state.tips.asked[key];
      if (state.tips.again[key]) await look(state, ctx, key, true);
    }
    state.work.mine = await readJson(ctx, "steps.json", state.work.mine);
    const { sessions = [] } = await mako.sessions.listSessions();
    state.running = sessions.map((s) => s.id);
    await follow(state.work, ctx, 5 * 60000, "projects");
    state.board.view = await readJson(ctx, "organize.json", state.board.view);
    if ((state.board.view?.at ?? 0) >= state.board.askedAt) state.board.askedAt = 0;
  }

  function draw(state, ui, wide) {
    const { view, silent, mine: { hidden, dropped = {} } } = state.work;
    const tools = [
      organizing(state) ? ui.progress(0, { variant: "spinner", text: "Organizing…" }) : ui.button("Organize", { key: "organize", variant: "ghost", tooltip: "Claude looks at every repository, puts each where it belongs and thinks of a question for it. What you moved yourself stays", onTap: ["organize"] }),
      again(ui, state.work),
    ];
    if (!view && !silent) return { tools, cards: [loading(ui)] };
    const found = everyProject(state).map((p) => ({ ...p, notes: waitingNotes(state, p.key) }))
      .filter((p) => Math.max(p.last.at, ...p.notes.map((n) => n.at)) > (hidden[p.key] ?? 0)).sort(order);

    // What Claude thinks is worth doing next, from the project's notes and what's remembered about it.
    const suggestions = (p) => {
      const tip = tipFor(state, p);
      const busy = suggesting(state, p.key);
      if (busy && !tip) return [ui.progress(0, { variant: "spinner", text: "Reading the project and your notes. This takes about half a minute." })];
      const failed = (why) => [ui.row([ui.text(why, { size: "small", tone: "warning", grow: 1 }), ui.button("Try again", { key: "suggest", variant: "outline", onTap: ["suggest", p.key] })], { gap: 8 })];
      const wrong = busy ? [] : state.tips.asked[p.key] ? failed("No suggestions came back.") : state.tips.view[p.key]?.error ? failed(`Couldn't look again: ${state.tips.view[p.key].error}`) : [];
      if (wrong.length && !tip) return wrong;
      const left = (tip?.suggestions ?? []).map((s, n) => [s, n]).filter(([s]) => !dropped[p.key]?.includes(s.label));
      if (!tip) return canAsk(p) ? [ui.row([ui.button("To do", { key: "suggest", icon: "list", variant: "outline", tooltip: "Claude reads the project, its notes and your memory, and leaves out what you've decided against", onTap: ["suggest", p.key] })])] : [];
      return [
        ui.row([
          ui.text("To do", { variant: "heading", grow: 1 }),
          busy ? ui.progress(0, { variant: "spinner" }) : ui.button("", { key: "suggest-again", icon: "refresh-cw", variant: "ghost", tooltip: "Look again", onTap: ["suggest", p.key] }),
        ], { gap: 8 }),
        ...wrong,
        ...(left.length ? [] : [ui.text("Nothing left here.", { size: "small", tone: "muted" })]),
        ...left.map(([s, n]) => ui.row([
          ui.column([ui.text(s.label, { weight: "medium" }), ui.text(s.why, { size: "small", tone: "muted" })], { gap: 2, grow: 1 }),
          ...(wide ? [ui.pill(KINDS[s.kind][0], { variant: "soft", tone: KINDS[s.kind][1] })] : []), // a side panel has no room for it
          ui.button("Send", { key: `tip-${n}`, variant: "outline", tooltip: "Opens a new session with this prompt written out", onTap: ["sendTip", p.key, n] }),
          ui.button("", { key: `drop-${n}`, icon: "x", variant: "ghost", tooltip: "Not this. It won't be suggested again", onTap: ["dropTip", p.key, s.label] }),
        ], { key: `tip-row-${n}`, gap: 8 })),
      ];
    };

    const opened = found.find((p) => p.key === state.open);
    if (opened) return { whole: detail(opened) };

    // The whole project, on a page of its own.
    function detail(p) {
      const tip = briefFor(state, p), todo = suggestions(p), column = columnOf(state, p), busy = isChanging(state, p);
      return reader(ui, [
        ui.button("", { key: "back", icon: "arrow-left", variant: "ghost", tooltip: "Back to the board", shortcut: "escape", onTap: ["open", p.key] }),
        ui.spacer(),
        ...(state.answered ? [ui.button("Undo answer", { key: "undo-answer", variant: "ghost", tooltip: state.answered, onTap: ["undoAnswer", p.key] })] : []),
        ...(p.repo ? [ui.menu({ text: COLUMNS.find(([id]) => id === column)[1] }, MOVES.map(([id, name]) => ui.menuItem(name, { key: `to-${id}`, checked: id === column, onTap: ["move", id, p.key] })), { key: "move", variant: "ghost", tooltip: "Move it to another column" })] : []),
        ui.button("Copy resume", { key: "resume", variant: "ghost", disabled: !p.there || !p.last.id, tooltip: "Copies a command that reopens the last chat in a terminal", onTap: ["resume", p.key] }),
        ui.button("Remove", { key: "remove", variant: "ghost", tooltip: "From this board, until you work on it again", onTap: ["remove", p.key] }),
      ], [
        ui.text(p.name, { variant: "heading", size: "large" }),
        ui.text([ago(p.last.at), !["main", "master"].includes(p.branch) && p.branch, count(p.changed, "uncommitted file", "uncommitted files"), count(p.ahead, "unpushed commit", "unpushed commits"), p.gitError, p.archived && "archived on GitHub", !p.there && "folder missing, so Send starts in Home"].filter(Boolean).join(" · "), { size: "small", tone: "muted" }),
        ...(state.work.view?.failed?.[p.key] ? [ui.alert("GitHub didn't change it", [], { tone: "warning", description: state.work.view.failed[p.key] })] : []),
        ui.wrap([
          ...(p.repo ? [ui.button("Open on GitHub", { key: "github", variant: "outline", onTap: ["browse", p.url] })] : []),
          ...(p.there && (!p.repo || p.changed > 0 || p.ahead > 0 || (p.empty && p.work)) ? [ui.button("Back up to GitHub", { key: "back-up", variant: "outline", tooltip: "Opens a new session with the prompt written out", onTap: ["backUp", p.key] })] : []),
          ...(p.mine && (p.archived || column === "dead") ? [ui.button(busy ? "Asking GitHub…" : p.archived ? "Unarchive" : "Archive on GitHub", { key: "archive-repo", variant: "outline", disabled: busy, tooltip: p.archived ? "Makes it a normal repository again" : "It stays on GitHub, read-only, and you can bring it back", onTap: ["archiveRepos", !p.archived, p.key] })] : []),
        ], { gap: 8 }),
        ...(canAsk(p) ? [ui.card([
          ui.text("Where it stands", { variant: "heading" }),
          ui.text(tip?.now ?? (p.last.title || "Nothing in it yet.")),
          ...asked.draw(state, ui, p, tip, suggesting(state, p.key)),
        ], { key: "stands" })] : []),
        ...(todo.length ? [ui.card(todo, { key: "todo" })] : []),
        pad.card(state, ui, p),
      ]);
    }

    // A project on the board: its whole name, the one line that reminds you, and how long ago.
    const pills = (p) => [
      ...(p.archived ? [["Archived", "muted"]] : toArchive(state, p) ? [["Could be archived", "muted"]] : []),
      ...(p.empty && p.work ? [["Not backed up", "warning"]] : unfinished(p) && columnOf(state, p) !== "dead" ? [[reason(p), "warning"]] : []),
      ...(p.notes.length > 1 ? [[`${p.notes.length} notes`, "muted"]] : []),
    ];
    const project = (p) => ui.card([
      ui.text(p.name, { variant: "heading" }),
      ui.text(short(p.notes[0]?.text ?? briefFor(state, p)?.now ?? (p.last.title || "Nothing in it yet.")), { size: "small", tone: "muted" }),
      ui.wrap([ui.text(ago(p.last.at), { size: "small", tone: "faint" }), ...pills(p).map(([text, tone]) => ui.pill(text, { variant: "soft", tone }))], { gap: 8 }),
    ], { key: `project-${found.indexOf(p)}`, size: "small", onTap: ["open", p.key], contextMenu: "project-menu", contextArg: p.key });

    const repos = found.filter((p) => p.repo), others = found.filter((p) => !p.repo);
    const columns = COLUMNS.map(([id, name]) => ({ id, name, projects: repos.filter((p) => columnOf(state, p) === id) }));
    const column = ({ id, name, projects }) => ui.column([
      ui.row([ui.text(name, { weight: "medium" }), ui.text(String(projects.length), { size: "small", tone: "muted" })], { gap: 8 }),
      ...(projects.length ? projects.map(project) : [ui.text("Nothing here", { size: "small", tone: "faint" })]),
    ], { key: `column-${id}`, gap: 8 });

    const old = repos.filter((p) => toArchive(state, p));
    const top = trouble(ui, state.work);
    if (state.board.askedAt && !organizing(state)) top.push(ui.alert("Organizing didn't finish", [], { tone: "warning", description: "The helper gave no answer. Try Organize again." }));
    else if (state.board.view?.error) top.push(ui.alert("Couldn't organize", [], { tone: "warning", description: state.board.view.error }));
    if (old.length) top.push(ui.row([
      ui.text(`${names(old)} could be archived.`, { size: "small", tone: "muted", grow: 1 }),
      ui.button(old.length > 1 ? `Archive all ${old.length}` : "Archive", { key: "archive-old", variant: "outline", tooltip: "On GitHub. They stay there, read-only, and you can bring them back", onTap: ["archiveRepos", true, ...old.map((p) => p.key)] }),
    ], { key: "old", gap: 8 }));

    return {
      tools, top,
      cards: [
        pad.quick(state, ui, wide),
        ui.contextMenu("project-menu", [...MOVES.map(([id, name]) => ui.menuItem(`Move to ${name}`, { key: `menu-${id}`, onTap: ["move", id] })), ui.divider(), ui.menuItem("Remove from Up next", { key: "menu-remove", icon: "x", onTap: ["remove"] })]),
        // What only this Mac has, and projects with just a note. Above the board, because a column can be long.
        ...(others.length ? [ui.wrap([
          ui.text("Not on GitHub", { size: "small", tone: "muted" }),
          ...others.map((p, i) => ui.button(p.name, { key: `other-${i}`, variant: "ghost", onTap: ["open", p.key] })),
        ], { key: "others", gap: 8 })] : []),
        // Side by side on a page. The narrow panel on the right has them under each other, without the empty ones.
        ...(wide ? [ui.grid(COLUMNS.length, columns.map(column), { gap: 16 })] : columns.filter((c) => c.projects.length).map(column)),
      ],
    };
  }

  const on = {
    ...asked.on,
    // Only from this board: the project and its chats stay where they are.
    async remove(state, ctx, key) {
      state.work.mine.hidden[key] = Date.now();
      state.open = "";
      await save(state, ctx);
    },
    async move(state, ctx, column, key) {
      (state.work.mine.placed ??= {})[key] = { column, at: Date.now() };
      await save(state, ctx);
    },
    organize: (state, ctx) => (organizing(state) ? undefined : ask(state.board, ctx, "organize")),
    // GitHub's own archive. Brought back, a project is unfinished again.
    async archiveRepos(state, ctx, archived, ...keys) {
      for (const key of keys) {
        const { repo } = state.work.view.projects.find((p) => p.key === key);
        await ask(state.work, ctx, "archive", { key, repo, archived });
        state.changing[key] = { archived, at: state.work.askedAt };
        (state.work.mine.placed ??= {})[key] = { column: archived ? "dead" : "unfinished", at: Date.now() };
      }
      await save(state, ctx);
    },
    backUp(state, ctx, key) {
      const p = everyProject(state).find((other) => other.key === key);
      return start(state, ctx, p, backUp(p));
    },
    suggest: (state, ctx, key) => look(state, ctx, key, false),
    saveNote: thenLook(pad.on.saveNote),
    deleteNote: thenLook(pad.on.deleteNote),
    sendTip(state, ctx, key, n) {
      return start(state, ctx, everyProject(state).find((p) => p.key === key), state.tips.view[key].suggestions[n].prompt);
    },
    // The helper reads these, so that they aren't suggested again.
    async dropTip(state, ctx, key, label) {
      const dropped = (state.work.mine.dropped ??= {});
      dropped[key] = [...(dropped[key] ?? []), label].slice(-40);
      await save(state, ctx);
      await changed(state, ctx, key);
    },
    resume(state, ctx, key) {
      const { last } = everyProject(state).find((p) => p.key === key);
      ctx.toast("Copied. Paste it into a terminal.");
      return ctx.window.copyText({ text: `cd '${last.cwd.replaceAll("'", "'\\''")}' && claude --resume ${last.id}` });
    },
  };
  // Opening a project always brings a question. Claude looks again when none is waiting, or when a note came in since from the board.
  async function opened(state, ctx, key) {
    const p = everyProject(state).find((other) => other.key === key);
    if (!canAsk(p) || p.archived || suggesting(state, key)) return;
    const tip = tipFor(state, p);
    if (!asked.waits(state, key, tip) || waitingNotes(state, key).some((n) => n.at > tip.at)) await look(state, ctx, key, Boolean(briefFor(state, p)));
  }
  return { load, draw, on, opened, soon: (state) => organizing(state) || Object.keys(state.tips.asked).some((key) => suggesting(state, key)) };
}
