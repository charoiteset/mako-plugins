// Questions Claude asks about a project, one at a time, and what you answered. The answers go with every prompt sent from Up next, so that goal, look and tools stay the same from chat to chat.
import { readJson } from "./panel.js";

// writing is the question you answer in your own words, answered the last one you answered, for Undo.
export const answersState = { answers: {}, writing: "", answered: "" };

export const decisions = (state, key) => {
  const known = state.answers[key] ?? [];
  return known.length ? `What I've decided for this project. Keep to it, and ask me before you do anything that goes against it:\n${known.map((a) => `- ${a.ask} ${a.answer}`).join("\n")}` : "";
};

export function answers(mako, changed) {
  const read = async (state, ctx) => { state.answers = await readJson(ctx, "answers.json", {}); };
  const open = (state, key, tip) => (tip?.questions ?? []).filter((q) => !state.answers[key]?.some((a) => a.ask === q.ask));

  async function change(state, ctx, key, edit) {
    await read(state, ctx); // the same panel can be open in two windows
    state.answers[key] = edit(state.answers[key] ?? []);
    await ctx.datafs.write("answers.json", JSON.stringify(state.answers));
    mako.blocks.reload("prs");
  }

  // Only the question and its answers. The box comes with "Something else…".
  function draw(state, ui, p, tip, thinking) {
    const q = state.writing ? { ask: state.writing } : open(state, p.key, tip)[0]; // what you're answering stays, also when new questions come in
    if (!q) return thinking ? [ui.progress(0, { variant: "spinner", text: "Thinking of a question…" })] : [];
    const box = `answer-${p.key.replace(/[^a-z0-9]+/g, "-")}-${state.answers[p.key]?.length ?? 0}`; // a new key empties the box for the next question
    return [
      ui.text(q.ask, { tone: "warning" }),
      state.writing
        ? ui.input("", { key: box, placeholder: "Your answer, then press Enter…", autoFocus: true, onSubmit: ["answerBox", p.key, q.ask, box] })
        : ui.wrap([
          ...q.options.map((option, i) => ui.button(option, { key: `option-${i}`, variant: "outline", onTap: ["answer", p.key, q.ask, option] })),
          ui.button("Something else…", { key: "write", variant: "ghost", onTap: ["write", q.ask] }),
        ], { gap: 8 }),
    ];
  }

  const on = {
    async answer(state, ctx, key, ask, answer) {
      await change(state, ctx, key, (known) => [...known.filter((a) => a.ask !== ask), { ask, answer, at: Date.now() }]);
      Object.assign(state, { writing: "", answered: ask });
      await changed(state, ctx, key);
    },
    async answerBox(state, ctx, key, ask, field) {
      const answer = (ctx.values[field] ?? "").trim();
      if (answer) await on.answer(state, ctx, key, ask, answer);
    },
    write(state, ctx, ask) { state.writing = ask; },
    async undoAnswer(state, ctx, key) {
      const { answered } = state;
      state.answered = "";
      await change(state, ctx, key, (known) => known.filter((a) => a.ask !== answered));
      await changed(state, ctx, key);
    },
  };
  return { load: read, draw, on, waits: (state, key, tip) => open(state, key, tip).length > 0 };
}
