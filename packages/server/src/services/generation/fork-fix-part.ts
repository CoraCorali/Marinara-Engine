// Fork feature: Fix this part (see FORK.md).
//
// Rewrites one marked passage of a reply and nothing else. The shape of the request and the
// cleanup of the answer live here, apart from the route, so a regression can pin both.

export const FIX_PART_OPEN = "⟦";
export const FIX_PART_CLOSE = "⟧";
const MAX_REPLY_CHARS = 16000;
const MAX_TURN_CHARS = 2000;
const MAX_INSTRUCTION_CHARS = 600;
const MAX_AVOID_PHRASES = 200;

export const DEFAULT_FIX_INSTRUCTION =
  "Make it fresher and less clichéd. Keep what happens and what is said; change how it is written.";

/**
 * The quick asks arrive as their short English labels. Each one is spelled out here, because "Show
 * it, don't tell it" alone leaves the model to guess what the Player means. A label in another
 * language, or the Player's own words, is passed on as written.
 */
const QUICK_ASKS: Record<string, string> = {
  "less cliché, same meaning":
    "Keep what happens and what is said. Replace stock phrasing with concrete, specific detail that only this scene would have, in plain everyday words.",
  "make it more in character":
    "Make it sound and move like these specific people. In dialogue, use the words, rhythm and attitude their card gives them. In narration, change the verbs and the details the camera lands on so they fit how this character carries himself or herself and what he or she would actually do or notice. Keep every action, body detail and image the original had; rewrite how they are told, do not drop them. Nobody softens, explains their feelings or gives in unless the original already had them do it.",
  "shorter and tighter":
    "Cut it to about two thirds of its length. Keep every action and line that matters; drop restatement, decoration and anything said twice.",
  "show it, don't tell it":
    "Replace named emotions and explanations with what can be seen and heard: actions, bodies, objects and the words people actually say. Let the reader work out the feeling.",
};

function spellOut(instruction: string): string {
  return QUICK_ASKS[instruction.trim().toLocaleLowerCase()] ?? instruction;
}

export interface FixPartRequest {
  /** The whole reply, as stored. */
  reply: string;
  /** The passage to rewrite, as offsets into the reply. */
  start: number;
  end: number;
  instruction?: string | null;
  /** Phrases the rewrite must not use, from the writer's slop list. */
  avoid?: readonly string[];
  /** The writer's turn the reply answered, for context. */
  previousTurn?: string | null;
  /** The writer's own character, so the rewrite never speaks for them. */
  writerName?: string | null;
  /** The characters in the chat, "Name: card text", so "more in character" has something to go on. */
  characters?: readonly string[];
  /** Each speaker's voice line from the story ledger's Notebook, "Name: how they talk". */
  voices?: readonly string[];
}

export function isValidFixRange(reply: string, start: number, end: number): boolean {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= reply.length;
}

/**
 * A long reply is cut to a window around the marked passage, never from the top: cutting the top
 * would drop the markers of a passage near the end, and the model would rewrite something else.
 */
function replyWindow(marked: string, start: number): string {
  if (marked.length <= MAX_REPLY_CHARS) return marked;
  const from = Math.max(0, Math.min(start - Math.floor(MAX_REPLY_CHARS / 3), marked.length - MAX_REPLY_CHARS));
  const to = from + MAX_REPLY_CHARS;
  return `${from > 0 ? "…" : ""}${marked.slice(from, to)}${to < marked.length ? "…" : ""}`;
}

/**
 * How every rewrite is written, by hand or automatic. The Undertow lines (tags, second-person
 * sensation lines, explicit words, no new body description) keep a fix from breaking what the
 * preset and the regex pack rely on, or swapping one stand-in for another.
 */
function lineEditorRules(writer: string, avoid: readonly string[]): string[] {
  return [
    "- It must read seamlessly with the text right before and after it: the same point of view, tense, voice and names, and the same formatting: asterisks, quotation marks, and every HTML tag (such as a <span style=...> around a character's speech) kept exactly as written, in the same place around the same words.",
    '- A sentence written in second person ("The sheet was cold under your knees.") stays in second person; everything else keeps the person it was in.',
    "- Keep what is there. Every action, object, body detail and line of dialogue in the passage stays in the rewrite unless the writer asks to cut it. You change how it is written, not what is in it. Add no new description of anyone's body.",
    "- A slop-list word can name a real thing in the scene (a kind of wood, a body part, a tool). The thing stays and the word goes: call the same thing by another plain, everyday name, or by what it is made of or used for. Keeping the listed word is never the way to keep the detail.",
    '- The sentences before and after the passage stay in the story as they are, so never repeat or fold in what they say. If the passage only sets up the next sentence ("He didn\'t let go." before the line where his hand stays put), write one small concrete thing that leads into it.',
    "- Keep it about the same length unless the writer asks otherwise or the fix itself is a cut.",
    "- Write it the way a sharp, unsentimental novelist would film it: concrete, physical, specific. Name the exact thing in everyday words (shoulder, thigh, sink) instead of a vague or grand one.",
    '- In a sex scene, name bodies in plain explicit words (cock, pussy, clit, ass, tits, cum). Heat and wetness are things a body feels, never a name for one: no "her heat," "walls," "entrance," "core," "length," "bud" or "slick" standing in for a body part or for wetness, and no clinical terms.',
    "- Fold features into motion instead of listing them, and vary sentence length. Do not stack three parallel adjectives or clauses; keep the strongest one or two.",
    "- Swap a stock verb or image for a plain specific one. Do not reach for dramatic words like loomed, hefted, smirked or predatory, and add no new metaphor unless the original had one.",
    "- A rewrite is plainer than what it replaces, never prettier. No comparison the original didn't have, no hedging about what something might be, and no line hinting that a thing means something without saying what. When there is nothing plain left to say, make the sentence shorter.",
    "- Read the sentence before it first, and don't use its telling words again.",
    '- Say what a thing is, never what it isn\'t: no "not X, but Y" shapes. No "really", "truly" or "genuinely" for emphasis.',
    "- Characters keep their own voices and edges: a cold one stays cold, a crude one stays crude, a smooth one stays smooth, and nobody turns nicer or more agreeable than the original had them. Dialogue keeps the speaker's own words, slang and grammar.",
    "- A fixed line of dialogue is still that speaker talking: their card and their voice line, when one is given (sentence shape, speed, cursing, how they dodge, pet phrase), set the words. It never comes out more polished, more articulate or gentler than the speaker would say it.",
    "- Use plain, specific words, and commas or periods where an em dash might go.",
    `- Never write dialogue, thoughts or actions for ${writer} unless the original passage already did.`,
    ...(avoid.length > 0
      ? [
          "- Hard rule: the rewrite must not contain any of these phrases from the writer's slop list, or close variants of them, even as a single word inside a longer phrase. If the original used one, replace it with different, plain wording:",
          ...avoid.map((phrase) => `  - ${phrase}`),
        ]
      : []),
  ];
}

/**
 * What every fix call asks the model for. A line edit needs little thought and a short answer, but a
 * thinking model spends its output budget on thinking first: on the provider default the answer was
 * cut off after two or three fixes, and the rest were left as they were.
 */
export const FIX_CALL_OPTIONS = { temperature: 0.8, maxTokens: 8192, reasoningEffort: "low" } as const;

/** What a retry says about a listed phrase that survived a rewrite. */
export const SLOP_RETRY_HINT =
  "keeping what happens and what is said. A listed word that names a real thing gets another plain name for the same thing";

/** The cards, voice lines and the turn the reply answered: what every fix and the editor's read see. */
function contextBlocks(request: Pick<FixPartRequest, "characters" | "voices" | "previousTurn">): string[] {
  const cards = (request.characters ?? []).map((card) => card.trim()).filter(Boolean);
  const voices = (request.voices ?? []).map((line) => line.trim()).filter(Boolean);
  const previousTurn = (request.previousTurn ?? "").trim().slice(-MAX_TURN_CHARS);
  return [
    ...(cards.length > 0 ? [`<characters>\n${cards.join("\n\n")}\n</characters>`, ""] : []),
    ...(voices.length > 0 ? [`<voice_lines>\n${voices.join("\n")}\n</voice_lines>`, ""] : []),
    ...(previousTurn ? [`<the_turn_it_answered>\n${previousTurn}\n</the_turn_it_answered>`, ""] : []),
  ];
}

/** The two messages sent to the model: the editing rules, and the reply with the passage marked. */
export function buildFixPartMessages(request: FixPartRequest): Array<{ role: "system" | "user"; content: string }> {
  const { reply, start, end } = request;
  const marked = `${reply.slice(0, start)}${FIX_PART_OPEN}${reply.slice(start, end)}${FIX_PART_CLOSE}${reply.slice(end)}`;
  const avoid = (request.avoid ?? [])
    .map((phrase) => phrase.trim())
    .filter(Boolean)
    .slice(0, MAX_AVOID_PHRASES);
  const writer = request.writerName?.trim() || "the writer's character";

  const system = [
    `You are a line editor for a roleplay story. The writer marked one passage of a reply with ${FIX_PART_OPEN} and ${FIX_PART_CLOSE}. Rewrite only that passage.`,
    "",
    "- Everything outside the markers stays exactly as it is. Your text replaces only what is between them.",
    ...lineEditorRules(writer, avoid),
    "",
    "Return only the replacement passage: no markers, no quotation marks around it, no notes and no explanation.",
  ].join("\n");

  const instruction =
    spellOut((request.instruction ?? "").trim().slice(0, MAX_INSTRUCTION_CHARS)) || DEFAULT_FIX_INSTRUCTION;
  const user = [
    ...contextBlocks(request),
    `<reply>\n${replyWindow(marked, start)}\n</reply>`,
    "",
    `What to change in the marked passage: ${instruction}`,
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** One problem in a marked sentence: a listed phrase, a pattern check, or the editor's flag. */
export interface AutoFixIssue {
  kind: string;
  /** The words that tripped it. */
  text: string;
  /** For the editor's flag: the rule it named and what it said was wrong. */
  rule?: string;
  note?: string;
}

export interface AutoFixPassage {
  start: number;
  end: number;
  /** The listed phrases found in it, so the model knows what to change. */
  phrases: readonly string[];
  /** Everything it was flagged for. When missing, the phrases are the whole story. */
  issues?: readonly AutoFixIssue[];
}

/**
 * What each pattern check means and how to fix it, in the words of the Undertow rule it enforces.
 * The client finds these shapes (see slop-shapes.ts in the client); the editor is told the fix.
 */
export const CHECK_FIXES: Record<string, { name: string; fix: string }> = {
  sayWhatItIs: {
    name: "Say what it is",
    fix: "It defines something against what it isn't (not X but Y, not just X, less X than Y, it wasn't X, it was Y). Cut the negated half, keep the true part, and back it with one concrete detail: instead of calling a line an order rather than a request, write the order itself.",
  },
  sayItOnce: {
    name: "Say it once",
    fix: '"Really", "truly" or "genuinely" is there as bare emphasis. Drop it and let what happens carry the weight; keep it only where it separates the real thing from a faked one.',
  },
  joinedLines: {
    name: "Joined lines",
    fix: "Lines chopped into stubs for rhythm. Rejoin them into one sentence and put the force in word choice or a physical action.",
  },
  noEmDashes: {
    name: "No em dashes",
    fix: 'Replace each em dash with a comma or a period, or with "..." where a line is cut off.',
  },
  plainRhetoric: {
    name: "Plain rhetoric",
    fix: 'A machine habit: "the [noun] of him" in place of the thing itself, "a kind of" as a hedge, a feeling called familiar or specific to borrow weight, or saying words can\'t describe something. Write the plain version and name the actual thing (his hand, his voice, her laugh).',
  },
  plainSaid: {
    name: "Plain said",
    fix: 'A description of how a voice sounded (its pitch, volume, pace, steadiness or temperature) or an adverb on "said". Tone lives in the words and the body: cut the description and use a plain "said", an action, or nothing, keeping whatever shows who is speaking.',
  },
  noTherapistTalk: {
    name: "No therapist talk",
    fix: "Counselor talk: reflective listening, validating feelings, permission-giving, a welfare check, or digging for the real feeling. Replace it with this person's own short, clumsy reaction, in their voice, in words and in what they do.",
  },
  noBriefing: {
    name: "No briefing",
    fix: "The speaker announces the point before making it, flags their own honesty, or calls someone by a generic buddy-style nickname. Start on the point itself, and use the person's name or no address at all.",
  },
  noGrading: {
    name: "No grading",
    fix: "The narration or a line grades what was said (it wasn't a question, the words landed, he meant it). Cut the grading and let the line and the reaction stand on their own.",
  },
  ownership: {
    name: "Ownership isn't an argument",
    fix: 'Someone claims a place or thing as theirs mid-argument ("in my own house", "under my roof"). Both people already know it\'s theirs, so cut the claim and let the line go after what the other person did; authority shows in what they do next. Keep the rest of the line in their voice.',
  },
  stockShapes: {
    name: "Stock shapes",
    fix: "A pause timed like a stopwatch (a few seconds, a heartbeat, a fraction of a second). Drop the count and show what fills the moment, or let the next action simply come.",
  },
  plainSounds: {
    name: "Plain sounds",
    fix: "A sigh, grunt, laugh or breath announced as something let out, or sent through a nose or teeth. Use the plain verb for the sound (he grunted, the dog whined), or drop the sound and keep what the body does. Don't put another announced sound in its place.",
  },
  rareImages: {
    name: "Rare images",
    fix: "The narration has more comparisons than one reply can carry. Cut this one and write the plain thing it was describing, or end the sentence where the comparison began. Put no other comparison in its place.",
  },
  oneAdjective: {
    name: "One adjective",
    fix: "Two adjectives stacked on one noun. Keep the one that tells more and cut the other.",
  },
  joinedSentences: {
    name: "Joined sentences",
    fix: 'The sentence makes its point and then trails off into an -ing clause, and the reply has too many of those. Join the second action with "and" and a plain verb, give it its own sentence, or cut it if it adds nothing. Add nothing new.',
  },
  noEcho: {
    name: "No echo",
    fix: "It hands back the writer's own words from their last turn. Keep what happens, told in fresh words of this story's own, without repeating the writer's phrasing or restating what their character did.",
  },
};

/** The problems a passage was marked for, falling back to its phrases for an older client. */
function issuesOf(passage: AutoFixPassage): AutoFixIssue[] {
  if (passage.issues && passage.issues.length > 0) return [...passage.issues];
  return passage.phrases.map((phrase) => ({ kind: "phrase", text: phrase }));
}

/** One problem as the editor's list says it. */
function describeIssue(issue: AutoFixIssue): string {
  if (issue.kind === "phrase") return `stock phrase "${issue.text}"`;
  if (issue.kind === "editor") {
    const rule = issue.rule ? `${issue.rule}: ` : "";
    return `editor's note, ${rule}${issue.note || "flagged"}`;
  }
  const check = CHECK_FIXES[issue.kind];
  return check ? `${check.name} ("${issue.text}")` : `"${issue.text}"`;
}

export interface AutoFixRequest extends Omit<FixPartRequest, "start" | "end" | "instruction"> {
  passages: readonly AutoFixPassage[];
}

/** Passages that are in the reply, in order, with no two overlapping. */
export function validAutoFixPassages(reply: string, passages: readonly AutoFixPassage[]): boolean {
  if (passages.length === 0) return false;
  let lastEnd = 0;
  for (const passage of passages) {
    if (!isValidFixRange(reply, passage.start, passage.end) || passage.start < lastEnd) return false;
    lastEnd = passage.end;
  }
  return true;
}

/** Undertow's header, notes and ledger: never marked, and only noise around the story for a line editor. */
const NOT_STORY_BLOCK =
  /<(scene_header|margin_notes|story_ledger|authors_note|author_note|thought|think|thinking)\b[^>]{0,2000}>[\s\S]*?(?:<\/\1>\s*|$)/gi;

/**
 * The marked reply as the editor reads it: the story alone, cut down around the first mark if long.
 * A notes block with a marked thought in it keeps just its marked rows, so the editor sees the
 * thought it is fixing and nothing else of the notes.
 */
function storyContext(marked: string): string {
  const story = marked
    .replace(NOT_STORY_BLOCK, (block) => {
      if (!block.includes(FIX_PART_OPEN)) return "";
      const rows = block.split("\n").filter((row) => row.includes(FIX_PART_OPEN));
      return `<margin_notes>\n${rows.join("\n")}\n</margin_notes>\n\n`;
    })
    .trim();
  if (story.length <= MAX_REPLY_CHARS) return story;
  const from = Math.max(0, Math.min(story.indexOf(FIX_PART_OPEN) - 2000, story.length - MAX_REPLY_CHARS));
  return `${from > 0 ? "…" : ""}${story.slice(from, from + MAX_REPLY_CHARS)}${from + MAX_REPLY_CHARS < story.length ? "…" : ""}`;
}

/**
 * The automatic pass: every sentence holding a listed phrase is marked and numbered in one copy of
 * the reply, so one call fixes them all with the whole reply around them. Each comes back in its
 * own numbered <fix> tag; anything missing or broken is simply left as it was (see readAutoFixReply).
 */
export function buildAutoFixMessages(request: AutoFixRequest): Array<{ role: "system" | "user"; content: string }> {
  const { reply, passages } = request;
  let marked = "";
  let at = 0;
  passages.forEach((passage, index) => {
    const n = index + 1;
    marked += `${reply.slice(at, passage.start)}${FIX_PART_OPEN}${n}:${reply.slice(passage.start, passage.end)}${FIX_PART_CLOSE}`;
    at = passage.end;
  });
  marked += reply.slice(at);
  const avoid = (request.avoid ?? [])
    .map((phrase) => phrase.trim())
    .filter(Boolean)
    .slice(0, MAX_AVOID_PHRASES);
  const writer = request.writerName?.trim() || "the writer's character";

  const system = [
    `You are a line editor for a roleplay story. Some sentences of a reply are marked like ${FIX_PART_OPEN}1:sentence${FIX_PART_CLOSE}, each numbered, because each has a problem the writer wants gone: a stock phrase from their slop list, a sentence shape their style rules ban, words handed back from their own last turn, or something their story editor noticed. After the reply, a list names each sentence's problems, and a key says how to fix each kind. Rewrite only the marked sentences, fixing exactly those problems.`,
    "",
    "- Everything outside the markers stays exactly as it is. Change as little as it takes: fix the named problem with plain, specific words that fit this moment and keep the rest of the sentence.",
    "- This applies to narration and dialogue alike. In a line of dialogue, the fix is what this speaker would actually say.",
    "- A marked sentence inside <margin_notes> is a character's private thought from the writer's planning notes, in their own voice. Rewrite it as that thought: one line, inside its own pair of quotation marks, with no quotation marks or \"|\" inside it.",
    ...lineEditorRules(writer, avoid),
    "",
    'Return one <fix n="number" was="start">rewritten sentence</fix> for each marked sentence, in order, and nothing else: no markers, no notes and no explanation. "start" is the first four words of the marked sentence as it stands now, without quotation marks, so each rewrite goes back to the right sentence. A spoken line comes back as a spoken line and narration as narration.',
  ].join("\n");

  const issues = passages.map(issuesOf);
  const list = issues.map((found, index) => `${index + 1}: ${found.map(describeIssue).join("; ")}`);
  const kinds = new Set(issues.flat().map((issue) => issue.kind));
  const key = [
    ...(kinds.has("phrase")
      ? [
          "- stock phrase: swap it for plain, specific words; a listed word that names a real thing gets another plain name for the same thing.",
        ]
      : []),
    ...Object.entries(CHECK_FIXES)
      .filter(([kind]) => kinds.has(kind))
      .map(([, check]) => `- ${check.name}: ${check.fix}`),
    ...(kinds.has("editor")
      ? [
          "- editor's note: fix what the note says is wrong, the way the named rule would want it, and change nothing else.",
        ]
      : []),
  ];
  const user = [
    ...contextBlocks(request),
    `<reply>\n${storyContext(marked)}\n</reply>`,
    "",
    "What is wrong in each marked sentence:",
    ...list,
    "",
    "How to fix each kind:",
    ...key,
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** How many opening words an answer repeats to say which sentence it is for. */
const START_WORDS = 4;

const startOf = (text: string) =>
  (
    text
      .replace(/<[^>]*>/g, " ")
      .replace(/’/g, "'")
      .toLocaleLowerCase()
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []
  ).slice(0, START_WORDS);

/** The `<fix>` tag a sentence's answer opens with. */
const fixTag = (index: number, original: string) => `<fix n="${index + 1}" was="${startOf(original).join(" ")}">`;

/** The answers as one block, the way the model is asked to write them. */
export function autoFixAnswers(texts: ReadonlyArray<string | null>, originals: readonly string[]): string {
  return originals
    .map((original, index) => `${fixTag(index, original)}${(texts[index] ?? original).trim()}</fix>`)
    .join("\n");
}

/**
 * Which sentence each answer belongs to. The number says so, and `was` (the sentence's first words)
 * proves it: a model sometimes loses count and hands a rewrite back under another sentence's number,
 * which once put narration where a character's line had been. An answer whose `was` names another
 * marked sentence goes to that one; one that names none of them isn't used.
 */
function answersBySentence(raw: string, originals: readonly string[]): Map<number, string> {
  const starts = originals.map(startOf);
  const begins = (index: number, words: readonly string[]) => {
    const start = starts[index] ?? [];
    const length = Math.min(start.length, words.length);
    return length > 0 && words.slice(0, length).every((word, at) => word === start[at]);
  };
  const found = new Map<number, string>();
  const moved: Array<[number, string]> = [];
  for (const match of raw.matchAll(
    /<fix\s+n\s*=\s*["']?(\d+)["']?(?:\s+was\s*=\s*"([^">]*)")?\s*>([\s\S]*?)<\/fix>/gi,
  )) {
    const index = Number(match[1]) - 1;
    const text = match[3] ?? "";
    const was = startOf(match[2] ?? "");
    const answer = startOf(text);
    // No `was`, or the rewrite's own first words in it: the number is all there is to go by.
    const says = was.length > 0 && !was.every((word, at) => word === answer[at]);
    if (!says || begins(index, was)) {
      if (!found.has(index)) found.set(index, text);
      continue;
    }
    const named = starts.flatMap((_, at) => (begins(at, was) ? [at] : []));
    if (named.length === 1) moved.push([named[0]!, text]);
  }
  for (const [index, text] of moved) if (!found.has(index)) found.set(index, text);
  return found;
}

/**
 * The rewritten sentences, each on the sentence it is for, cleaned the way a single fix is. A
 * missing, empty or marker-bearing answer becomes null, which keeps that sentence as it was.
 */
export function readAutoFixReply(raw: string, originals: readonly string[]): Array<string | null> {
  const found = answersBySentence(raw ?? "", originals);
  return originals.map((original, index) => {
    const text = found.get(index);
    if (text === undefined || text.includes(FIX_PART_OPEN) || text.includes(FIX_PART_CLOSE)) return null;
    // The marks number each sentence, so an answer sometimes opens with its number ("2: She sat.").
    // One sentence is one line: a paragraph break in the answer would split the line it goes into.
    const number = new RegExp(`^\\s*${index + 1}\\s*[:.)]\\s+`);
    const numbered = number.test(text) && !number.test(original) ? text.replace(number, "") : text;
    const line = original.includes("\n") ? numbered : numbered.trim().replace(/\s*\n\s*/g, " ");
    const cleaned = readFixPartReply(line, original);
    return cleaned.trim() ? cleaned : null;
  });
}

/**
 * The replacement from what the model said. Models like to wrap an answer in a code fence, in
 * quotation marks it was not asked for, or to echo the markers; none of that belongs in a story.
 * Quotation marks stay when the original passage itself opened and closed with them. A passage that
 * is one sentence out of a longer line of speech holds only the mark at its own end, so the answer
 * gets exactly that one: with both taken off, or both left on, the line's speech breaks. A passage
 * with no mark at all, from the middle of a line, never gets one.
 */
export function readFixPartReply(raw: string, original: string): string {
  let text = (raw ?? "").trim();
  const fenced = text.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
  if (fenced) text = fenced[1]!.trim();
  text = text.split(FIX_PART_OPEN).join("").split(FIX_PART_CLOSE).join("").trim();
  const core = original.trim();
  const originalQuoted = /^["“].*["”]$/s.test(core);
  const bare = text.replace(/^["“]/, "").replace(/["”]$/, "").trim();
  const marks = (core.match(/["“”]/g) ?? []).length;
  const oneMark = marks === 1;
  if (oneMark && /^["“]|["”]$/.test(core)) {
    if (bare && !/["“”]/.test(bare)) text = /^["“]/.test(core) ? `${core[0]}${bare}` : `${bare}${core.at(-1)}`;
  } else if (marks === 0 && bare && !/["“”]/.test(bare)) {
    text = bare;
  } else if (!originalQuoted && /^["“][\s\S]*["”]$/.test(text) && !/["“”]/.test(text.slice(1, -1))) {
    text = text.slice(1, -1).trim();
  }
  // The same for a thought in italics: a sentence that holds only the asterisk at one end keeps it,
  // and a sentence with none doesn't gain a pair around it.
  const inner = text.replace(/^\*+|\*+$/g, "");
  if (!inner.includes("*") && inner.trim()) {
    const open = core.match(/^\*+/)?.[0] ?? "";
    const close = core.match(/\*+$/)?.[0] ?? "";
    const stars = (core.match(/\*/g) ?? []).length;
    if (stars === open.length + close.length) text = `${open}${inner}${close}`;
  }
  // Keep the passage's own edge whitespace, so it slots back in without gluing words together.
  const lead = original.match(/^\s*/)?.[0] ?? "";
  const trail = original.match(/\s*$/)?.[0] ?? "";
  return text ? `${lead}${text}${trail}` : "";
}

/** Slop-list phrases that turn up in a rewrite: case-insensitive, whole words, curly apostrophes as straight. */
export function findAvoidedPhrases(text: string, avoid: readonly string[]): string[] {
  const norm = (value: string) => value.replace(/[\u2018\u2019]/g, "'").toLocaleLowerCase();
  const haystack = norm(text);
  const hits: string[] = [];
  for (const phrase of avoid) {
    const needle = norm(phrase.trim());
    if (!needle) continue;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(haystack)) hits.push(phrase.trim());
  }
  return hits;
}

// ── Voice lines: how each speaker talks, from the story ledger's Notebook ──

const LEDGER_BLOCK = /<story_ledger\b[^>]{0,2000}>([\s\S]*?)<\/story_ledger>/gi;
const VOICE_LINE = /^[\s·•*-]*([^|\n]{1,80}?)['’]s voice\s*\|\s*(.+)$/gim;
const MAX_VOICES = 8;
const MAX_VOICE_CHARS = 300;

/**
 * The newest voice line for each speaker in a run of replies, oldest first, so a line the story
 * rewrote later wins. The writer's own character is left out: a fix never writes for them.
 */
export function voiceLinesFrom(replies: readonly string[], writerName?: string | null): string[] {
  const writer = (writerName ?? "").trim().toLocaleLowerCase();
  const byName = new Map<string, string>();
  for (const reply of replies) {
    for (const block of (reply ?? "").matchAll(LEDGER_BLOCK)) {
      for (const line of (block[1] ?? "").matchAll(VOICE_LINE)) {
        const name = line[1]!.trim();
        if (!name || name.toLocaleLowerCase() === writer) continue;
        byName.delete(name);
        byName.set(name, line[2]!.trim().slice(0, MAX_VOICE_CHARS));
      }
    }
  }
  return [...byName].slice(-MAX_VOICES).map(([name, voice]) => `${name}: ${voice}`);
}

// ── The editor's read: meaning-level slop no word list or pattern can catch ──

/**
 * The rules the editor reads against, named the way Undertow names them, so a flag and the
 * preset's rule mean the same thing. Each is something a word list or a regex can't see.
 */
export const SCAN_RULES: ReadonlyArray<{ name: string; looksFor: string }> = [
  {
    name: "Trust the reader",
    looksFor:
      "the narrator explains what a gesture, look or silence meant, names the feeling an action already showed, or comments on the scene",
  },
  {
    name: "Visible feelings",
    looksFor:
      "a feeling shown only through close-up tells a camera would catch (pupils, a caught breath, a pulse, a jaw muscle) instead of something someone in the room could see or hear",
  },
  {
    name: "No therapist talk",
    looksFor:
      "a character validates feelings, gives permission, checks on someone's welfare, mirrors back what they heard, or digs for the real feeling, in any wording",
  },
  {
    name: "No grading",
    looksFor:
      "a line that rates what the other person said, or one that sounds written to be quoted: a slogan, a rule about life, a comeback built to top the last speaker",
  },
  {
    name: "No taglines",
    looksFor:
      "the reply's last line is a vow, a mic-drop, a verdict, a reassurance built to land, a one-liner that sums up the moment, or a stock hand-off (a hand or a question left hanging, eyes resting on the writer's character)",
  },
  {
    name: "Right-sized",
    looksFor:
      "a reaction bigger than what happened, or the writer's character's words or touch treated as the first, only or best of its kind",
  },
  {
    name: "Own voice",
    looksFor:
      "a line that doesn't sound like its speaker's card or voice line: too polished, too articulate, too gentle, or something any character could say",
  },
  {
    name: "Say what it is",
    looksFor:
      "a thing defined against what it isn't in a form a pattern would miss: a sentence denying one thing and the next naming another, a softer negate-then-hedge, one character topping another's plain statement, or narration reporting what someone didn't do",
  },
  { name: "No neat threes", looksFor: "three parallel adjectives, fragments or clauses in a row" },
  {
    name: "Say it once",
    looksFor: "a fact restated for weight, the same point made twice in a row in new words",
  },
  {
    name: "Joined lines",
    looksFor:
      "a line chopped into stubs for rhythm: a phrase stranded on its own, the same fact re-delivered in flatter stubs, a noun repeated with an adjective bolted on, a filler word that stops dead before the real line (fine for a line cut off, a one-word answer, real breathlessness, or a terse character)",
  },
  {
    name: "Plain rhetoric",
    looksFor:
      'rooms, objects or weather acting alive; a split state (half one feeling, half another); a trailer line hinting at what\'s coming; a question in the narration answered right away; praise by double negative; a figure corrected upward mid-sentence; one sentence ending on a word and the next opening with it; three or more sentences in a row opening the same way; a chain of "and this and that and the other"; a line hinting that something means more than it says, without saying what',
  },
  { name: "No recaps", looksFor: "someone tells another person what they both already know" },
  {
    name: "No echo",
    looksFor:
      "a telling word or phrase from the writer's last turn picked up and held up again, or a restatement of what the writer's character just said or did",
  },
  {
    name: "Each detail once",
    looksFor:
      "a beat the last few replies already used, performed again: the same gesture or expression, a phone or other prop interrupting again, the same background sound filling a pause, the same way of tagging a line. Naming the same room, object or person again so the scene holds together is fine; doing the same beat again is not",
  },
];

/** Most flags one read returns: past this, a reply wants a new swipe, not a line edit. */
export const MAX_SCAN_FLAGS = 8;

/** The read needs judgment more than speed, and its answer is short. */
export const SCAN_CALL_OPTIONS = { temperature: 0.3, maxTokens: 8192, reasoningEffort: "medium" } as const;

/** The reply as the editor reads it: the story alone, tags turned to spaces so quotes still line up. */
function storyText(reply: string): string {
  return (
    reply
      .replace(NOT_STORY_BLOCK, "")
      .replace(/<\/?[A-Za-z][^<>]{0,2000}>/g, " ")
      // Some presets have Gemini write Braille blanks for spaces; the editor reads plain ones.
      .replace(/[\u2800\u2420\u2423]/g, " ")
      .replace(/[ \t]{2,}/g, " ")
      .trim()
      .slice(0, MAX_REPLY_CHARS)
  );
}

// ── Each detail once: word runs this reply shares with the last few, as leads for the editor ──

/** Words too common to make a run worth reporting on their own. */
const COMMON_WORDS = new Set(
  (
    "a an the and or but nor so of to in on at for with from into onto over under up down out off back as by " +
    "his her their its my your our he she they it i you we him them me us was were is are be been being had has have " +
    "that this these those then than there here just too all way not no did do does what when where while who how if " +
    "again still one about after before around through against across between"
  ).split(" "),
);
const REPEAT_RUN = 4;
const REPEAT_REPLIES = 5;
const MAX_REPEATS = 10;

/**
 * Word runs of four or more that this reply shares with the last few replies, each with how many of
 * them used it, most-used first. Leads only: most are a room or a person named again, and the editor
 * decides which are the same beat done again (a phone buzzing, a mouth twitching, a hum filling a pause).
 */
export function recentRepeats(reply: string, earlier: readonly string[]): Array<{ text: string; replies: number }> {
  const words = (text: string) =>
    storyText(text)
      .toLocaleLowerCase()
      .match(/[\p{L}\p{N}'’]+/gu) ?? [];
  const run = (list: string[], at: number, size = REPEAT_RUN) => list.slice(at, at + size).join(" ");
  const seen = new Map<string, number>();
  for (const text of earlier.slice(-REPEAT_REPLIES)) {
    const list = words(text);
    const runs = new Set<string>();
    for (let at = 0; at + REPEAT_RUN <= list.length; at += 1) runs.add(run(list, at));
    for (const each of runs) seen.set(each, (seen.get(each) ?? 0) + 1);
  }
  const mine = words(reply);
  const found = new Map<string, number>();
  let at = 0;
  while (at + REPEAT_RUN <= mine.length) {
    const count = seen.get(run(mine, at)) ?? 0;
    const telling = mine.slice(at, at + REPEAT_RUN).filter((word) => !COMMON_WORDS.has(word)).length >= 2;
    if (count === 0 || !telling) {
      at += 1;
      continue;
    }
    // Grow the run while the next four words were also used, so one repeat reads as one lead.
    let end = at + REPEAT_RUN;
    let most = count;
    while (end < mine.length && (seen.get(run(mine, end - REPEAT_RUN + 1)) ?? 0) > 0) {
      most = Math.max(most, seen.get(run(mine, end - REPEAT_RUN + 1)) ?? 0);
      end += 1;
    }
    const text = mine.slice(at, end).join(" ");
    found.set(text, Math.max(found.get(text) ?? 0, most));
    at = end;
  }
  return [...found]
    .map(([text, replies]) => ({ text, replies }))
    .sort((a, b) => b.replies - a.replies)
    .slice(0, MAX_REPEATS);
}

export function buildSlopScanMessages(
  request: Pick<FixPartRequest, "reply" | "previousTurn" | "writerName" | "characters" | "voices"> & {
    repeats?: ReadonlyArray<{ text: string; replies: number }>;
  },
): Array<{ role: "system" | "user"; content: string }> {
  const writer = request.writerName?.trim() || "the writer's character";
  const system = [
    "You are the story editor for a roleplay. A model just wrote a reply, and a line editor will rewrite every sentence you flag. A word list and pattern checks already catch stock phrases and fixed sentence shapes; you catch what they can't, the problems that live in what a sentence does rather than the words it uses.",
    "",
    "Flag a sentence when it breaks one of these rules:",
    ...SCAN_RULES.map((rule) => `- ${rule.name}: ${rule.looksFor}.`),
    "",
    "- Flag only clear cases, and leave a good sentence alone. Most replies have between none and four problems; never flag more than " +
      `${MAX_SCAN_FLAGS}.`,
    "- When the narration rides inside one character's head, their own read of a look, or a question they ask themselves, is their thought and not a narrator explaining; flag it only when it explains what the reader already saw.",
    "- The card has the final word on its character: someone the card makes polished, gentle or chatty can talk that way. Judge each line against its speaker's card and voice line.",
    `- ${writer} is the writer's own character. Never flag their lines, and never ask for anything to be written for them.`,
    "- Quote the shortest stretch that carries the problem, at most two sentences from one paragraph, copied character for character from the reply so it can be found again.",
    "- <also_in_recent_replies> lists word runs this reply shares with the last few replies, and how many of them used each. They are leads for Each detail once, not flags: most are just the same room or person named again.",
    "",
    'Answer with one <flag rule="rule name" note="what is wrong, in a few plain words">exact quote</flag> per problem, using the rule names above, and nothing else. If nothing needs fixing, answer <none/>.',
  ].join("\n");
  const repeats = (request.repeats ?? []).map((repeat) => `- "${repeat.text}" (${repeat.replies} of the last few)`);
  const user = [
    ...contextBlocks(request),
    ...(repeats.length > 0 ? [`<also_in_recent_replies>\n${repeats.join("\n")}\n</also_in_recent_replies>`, ""] : []),
    `<reply>\n${storyText(request.reply)}\n</reply>`,
    "",
    "Flag what breaks the rules.",
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** The flags from the editor's answer. Unknown rules keep their name; empty quotes are dropped. */
export function readSlopScanReply(raw: string): Array<{ rule: string; note: string; quote: string }> {
  const flags: Array<{ rule: string; note: string; quote: string }> = [];
  const attr = (attrs: string, name: string) =>
    attrs.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i"))?.[1] ??
    attrs.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, "i"))?.[1] ??
    "";
  for (const match of (raw ?? "").matchAll(/<flag\b([^>]*)>([\s\S]*?)<\/flag>/gi)) {
    const quote = (match[2] ?? "")
      .trim()
      .replace(/^["“]([\s\S]*)["”]$/, (whole, inner: string) => (/["“”]/.test(inner) ? whole : inner));
    if (quote.length < 3) continue;
    flags.push({
      rule: attr(match[1] ?? "", "rule")
        .trim()
        .slice(0, 60),
      note: attr(match[1] ?? "", "note")
        .trim()
        .slice(0, 200),
      quote: quote.slice(0, 600),
    });
    if (flags.length >= MAX_SCAN_FLAGS) break;
  }
  return flags;
}

// ── What the fixer had to fix lately, named by rule, for the next reply's prompt ──

/** One reply's fixes: how many sentences each rule needed. */
export interface ForkFixLogEntry {
  messageId: string;
  rules: Record<string, number>;
}

/** Chat metadata key holding the log, newest last. */
export const FIX_LOG_KEY = "forkFixLog";
const FIX_LOG_KEEP = 8;
/** How many of the newest replies the note counts. */
const FIX_NOTE_REPLIES = 4;
const SCAN_RULE_NAMES = new Set(SCAN_RULES.map((rule) => rule.name));

/** The rule a fixed problem broke, as the prompt names it. Never the words themselves, which get copied. */
export function fixRuleName(issue: AutoFixIssue): string | null {
  if (issue.kind === "phrase") return "stock phrases from the slop list";
  if (issue.kind === "editor") return issue.rule && SCAN_RULE_NAMES.has(issue.rule) ? issue.rule : null;
  return CHECK_FIXES[issue.kind]?.name ?? null;
}

export function readFixLog(raw: unknown): ForkFixLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const item = (entry ?? {}) as { messageId?: unknown; rules?: unknown };
    if (typeof item.messageId !== "string" || !item.rules || typeof item.rules !== "object") return [];
    const rules: Record<string, number> = {};
    for (const [name, count] of Object.entries(item.rules as Record<string, unknown>)) {
      if (typeof count === "number" && count > 0) rules[name.slice(0, 60)] = Math.floor(count);
    }
    return Object.keys(rules).length > 0 ? [{ messageId: item.messageId, rules }] : [];
  });
}

/** The log with this reply's fixes in place of any earlier pass on the same reply. */
export function withFixLog(raw: unknown, messageId: string, issues: readonly AutoFixIssue[]): ForkFixLogEntry[] {
  const rules: Record<string, number> = {};
  for (const issue of issues) {
    const name = fixRuleName(issue);
    if (name) rules[name] = (rules[name] ?? 0) + 1;
  }
  const kept = readFixLog(raw).filter((entry) => entry.messageId !== messageId);
  if (Object.keys(rules).length > 0) kept.push({ messageId, rules });
  return kept.slice(-FIX_LOG_KEEP);
}

/**
 * A line for the next reply's prompt naming the rules the fixer enforced in the newest replies still
 * in the chat, most-needed first. A swiped-away or deleted reply drops out because its id is gone.
 */
export function recentFixesNote(raw: unknown, replyIds: readonly string[]): string {
  const newest = new Set(replyIds.slice(-FIX_NOTE_REPLIES));
  const totals = new Map<string, number>();
  for (const entry of readFixLog(raw)) {
    if (!newest.has(entry.messageId)) continue;
    for (const [name, count] of Object.entries(entry.rules)) totals.set(name, (totals.get(name) ?? 0) + count);
  }
  if (totals.size === 0) return "";
  const list = [...totals]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name} (${count})`)
    .join(", ");
  return `A line editor had to rewrite sentences in your last few replies for these rules: ${list}. Write this reply so it needs none of those fixes.`;
}
