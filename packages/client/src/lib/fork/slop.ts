// Fork feature: the slop highlighter and Fix this part (see FORK.md).
import {
  dialogueMask,
  findEchoMatches,
  findPileupHits,
  findPileupMatches,
  findShapeMatches,
  isPileup,
  plainBlanks,
  type IssueMatch,
  type SlopCheck,
  type SlopIssue,
} from "./slop-shapes";
import { escapeRegExp } from "@marinara-engine/shared";

/**
 * Undertow's word list, moved here from the preset's Hard Lines so there is one master list: the
 * preset keeps only the sentence shapes a phrase list cannot catch. Spelled in the forms models
 * actually write ("breath hitched" as well as "breath hitching"), since matching is literal.
 * Added to a saved list once (see the store's migrate), never replacing what the writer kept.
 */
export const UNDERTOW_SLOP_PHRASES: readonly string[] = [
  // breath and body
  "breath hitched",
  "breath hitching",
  "breath hitches",
  "breath caught",
  "breath catching",
  "caught in her throat",
  "caught in his throat",
  "spine",
  "pupils blown",
  "jaw working",
  "jaw worked",
  "jaw tightened",
  "nails biting",
  "white knuckles",
  "white-knuckled",
  "mouth opening and closing",
  // voice and texture
  "husky",
  "throaty",
  "guttural",
  "velvet",
  "velvety",
  "slick",
  "calloused",
  "musk",
  "breast",
  "breasts",
  "deep curve",
  // hard edges
  "predatory",
  "fresh meat",
  "vise",
  "like a vice",
  "furnace",
  "unadulterated",
  // scents
  "sandalwood",
  "cedar",
  "petrichor",
  "jasmine",
  // engineer words
  "load-bearing",
  "structural integrity",
  "structural failure",
  "architectural",
  "geometry",
  "file it away",
  "filed it away",
  "unhurried",
  "calculating",
  "arithmetic",
  "processed the words",
  // stock beats
  "after a beat",
  "a beat later",
  "the words sank in",
  "something shifts",
  "rippled through",
  "ripples through",
  "the air is thick",
  "a stone dropped into",
  "a key turning in a lock",
  // stock lines
  "really sees me",
  "without its usual bite",
  "something older",
  "it wasn't a question",
  "like a physical blow",
  "the only solid thing",
  "through her lashes",
  // stock endings
  "tasting the word",
  "tasted the word",
  "and waited",
  // in sex: Gemini's stand-ins for bodies, and stock lines
  "her heat",
  "wet heat",
  "snug heat",
  "tight heat",
  "clutching heat",
  "her walls",
  "inner walls",
  "snug walls",
  "fluttering walls",
  "her entrance",
  "his length",
  "her core",
  "her channel",
  "sensitive bud",
  "soft give",
  "milking",
  "milked",
  "milkish",
  "ruin me for anyone",
];

/**
 * A starting list of the phrases models reach for again and again. It is only a starting point:
 * the writer edits it, and the edited list is what gets highlighted and what a rewrite is told to
 * avoid.
 */
export const DEFAULT_SLOP_PHRASES: readonly string[] = [
  "shiver down her spine",
  "shiver down his spine",
  "shivers down",
  "barely above a whisper",
  "ministrations",
  "a mix of",
  "a mixture of",
  "mischievous glint",
  "glint in her eye",
  "glint in his eye",
  "eyes sparkling with",
  "the air was thick with",
  "the air thick with",
  "testament to",
  "tapestry",
  "a dance of",
  "couldn't help but",
  "maybe, just maybe",
  "for what felt like an eternity",
  "a wave of",
  "stark contrast",
  "palpable",
  "breath she didn't know she was holding",
  "breath he didn't know he was holding",
  "voice dropping to",
  "voice low and",
  "chuckles darkly",
  "eyes darkening",
  "pupils dilated",
  "the weight of",
  "something shifted",
  "the world narrowed",
  "knuckles white",
  "jaw clenched",
  "smirks",
  "smirked",
  "padded over",
  "ozone",
  "electric",
  "unspoken promise",
  "a hint of",
  "sending a jolt",
  "despite herself",
  "despite himself",
  "in the grand scheme",
  "a beat passes",
  ...UNDERTOW_SLOP_PHRASES,
];

export interface TextMatch {
  start: number;
  end: number;
  phrase: string;
}

/**
 * The stand-ins some presets have Gemini write in place of spaces (the Braille blank U+2800, and
 * the visible-space signs). The regex pack turns them back into spaces on screen, but the stored
 * reply keeps them, so matching treats each one as a space.
 */
const BLANK_CLASS = "[\\s\\u2800\\u2420\\u2423]";
const BLANK = new RegExp(BLANK_CLASS);
const isBlank = (char: string) => BLANK.test(char);

/**
 * Curly and straight apostrophes are the same apostrophe for matching purposes, and a space in a
 * phrase matches any blank.
 */
function phrasePattern(phrase: string): string {
  // Either spelling in the list matches both: a phone's smart punctuation types the curly one.
  return escapeRegExp(phrase.trim()).replace(/['’]/g, "['’]").replace(/\s+/g, `${BLANK_CLASS}+`);
}

/**
 * Every place a phrase from the list appears, matched whole-word and without regard to case.
 * Longer phrases win where two overlap, so "shiver down her spine" is one mark, not two.
 */
export function findSlopMatches(text: string, phrases: readonly string[]): TextMatch[] {
  const wanted = [...new Set(phrases.map((phrase) => phrase.trim()).filter(Boolean))].sort(
    (left, right) => right.length - left.length,
  );
  if (!text || wanted.length === 0) return [];
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${wanted.map(phrasePattern).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const matches: TextMatch[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    matches.push({ start, end: start + match[0].length, phrase: match[0] });
  }
  return matches;
}

/** Characters markdown adds to the stored text that never appear on screen. */
const MARKUP = new Set(["*", "_", "~", "`"]);
const QUOTES: Record<string, string> = { "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'" };

/** Text reduced to what matters for finding it again, with each kept character's original index. */
function normalizeWithMap(text: string): { normalized: string; map: number[] } {
  let normalized = "";
  const map: number[] = [];
  let lastWasSpace = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (MARKUP.has(char)) continue;
    if (isBlank(char)) {
      if (lastWasSpace || normalized.length === 0) continue;
      normalized += " ";
      map.push(index);
      lastWasSpace = true;
      continue;
    }
    normalized += (QUOTES[char] ?? char).toLocaleLowerCase();
    map.push(index);
    lastWasSpace = false;
  }
  return { normalized, map };
}

/**
 * Where a passage picked on screen sits in the stored reply.
 *
 * The screen shows the reply after markdown is rendered, so the stored text has asterisks and
 * underscores the selection does not, and curly quotes may differ. Both sides are reduced the same
 * way and the match is mapped back to stored offsets. Returns null when the passage is not in the
 * stored text at all, which happens when a display-only regex script rewrote what is shown.
 */
export function locatePassage(
  stored: string,
  picked: string,
  /** Which copy, when the passage appears more than once ("No." … "No."); 0 is the first. */
  occurrence = 0,
): { start: number; end: number } | null {
  const target = normalizeWithMap(picked).normalized.trim();
  if (!target) return null;
  const { normalized, map } = normalizeWithMap(stored);
  const first = normalized.indexOf(target);
  if (first < 0) return null;
  let at = first;
  for (let count = 0; count < occurrence; count += 1) {
    const next = normalized.indexOf(target, at + target.length);
    // Fewer copies in the stored text than on screen (a display regex): the first is the best guess.
    if (next < 0) {
      at = first;
      break;
    }
    at = next;
  }
  return balanceMarkup(stored, map[at]!, map[at + target.length - 1]! + 1);
}

/** How many copies of a passage come before the one that starts at `offset` in the shown text. */
export function passageOccurrence(shown: string, offset: number, picked: string): number {
  const target = normalizeWithMap(picked).normalized.trim();
  if (!target) return 0;
  const { normalized, map } = normalizeWithMap(shown);
  let count = 0;
  for (let at = normalized.indexOf(target); at >= 0; at = normalized.indexOf(target, at + target.length)) {
    if (map[at]! >= offset) break;
    count += 1;
  }
  return count;
}

function markupBalanced(text: string): boolean {
  for (const mark of MARKUP) {
    if (text.split(mark).length % 2 === 0) return false;
  }
  return true;
}

/**
 * Take in the asterisks and underscores that open or close right at the passage's edges, when doing
 * so leaves every marker paired. Picking "barely above a whisper" out of "**barely above a
 * whisper**" should hand over the bold with it, or a rewrite would leave four stray asterisks
 * behind; picking a sentence that opens in italics should take the opening asterisk with it.
 */
function balanceMarkup(stored: string, start: number, end: number): { start: number; end: number } {
  let from = start;
  let to = end;
  while (from > 0 && MARKUP.has(stored[from - 1]!)) from -= 1;
  while (to < stored.length && MARKUP.has(stored[to]!)) to += 1;
  if (markupBalanced(stored.slice(from, to))) return { start: from, end: to };
  return { start, end };
}

/** Titles whose full stop doesn't end a sentence ("before Mr. Garner called"). */
const TITLE = /(?<![\p{L}\p{N}])(?:Mr|Mrs|Ms|Dr|St|Prof|Sgt|Lt|Capt|Rev|Gov|Sen|Mt|Ft)$/u;

/**
 * Whether the mark at an index ends its sentence. A title's full stop, one inside a number or an
 * abbreviation ("3.5", "a.m."), and dots a small letter carries on from ("Well... maybe") don't.
 */
function endsSentence(text: string, index: number): boolean {
  const char = text[index]!;
  if (char === "\n" || char === "!" || char === "?") return true;
  if (char !== "." && char !== "…") return false;
  if (char === "." && TITLE.test(text.slice(Math.max(0, index - 6), index))) return false;
  let next = index + 1;
  while (next < text.length && /[.…]/.test(text[next]!)) next += 1;
  if (next === index + 1 && char === "." && /[\p{L}\p{N}]/u.test(text[next] ?? "")) {
    return !/\d/.test(text[next]!) && !/\p{Ll}/u.test(text[next]!) && !/(?<![\p{L}])\p{L}$/u.test(text.slice(0, index));
  }
  while (next < text.length && isBlank(text[next]!) && text[next] !== "\n") next += 1;
  return !/\p{Ll}/u.test(text[next] ?? "");
}

/**
 * The sentence around a stretch of text: what a tapped slop phrase expands to, since a phrase on
 * its own is too small a thing to rewrite well. Stops at sentence punctuation or a line break.
 */
export function sentenceAround(text: string, start: number, end: number): { start: number; end: number } {
  let from = start;
  while (from > 0 && !endsSentence(text, from - 1)) from -= 1;
  while (from < start && isBlank(text[from]!)) from += 1;
  let to = end;
  while (to < text.length && !endsSentence(text, to)) to += 1;
  // Keep the closing punctuation and any quote or asterisk that closes the sentence with it.
  while (to < text.length && /[.!?…"”'’*_]/.test(text[to]!)) to += 1;
  return { start: from, end: to };
}

/** The last character of a sentence before its closing punctuation, quotes and asterisks. */
function lastWordEnd(text: string, last: number): number {
  let at = last;
  while (at > 0 && /[.!?…"”'’*_]/.test(text[at]!)) at -= 1;
  return at;
}

/** The reply with one passage swapped out. */
export function replacePassage(stored: string, start: number, end: number, replacement: string): string {
  return `${stored.slice(0, start)}${replacement}${stored.slice(end)}`;
}

/**
 * Blocks a reply carries that are not the story: Undertow's header, notes and ledger, an author's
 * note, and thinking. Slop in them is never fixed automatically: the notes and ledger are trimmed
 * from older replies anyway, and a rewrite there could break the regex pack that draws them. The one
 * exception is the thought on a notes row, which keeps its shape (see notesThoughts). A block with
 * no closing tag (a reply cut off in its ledger) runs to the end.
 */
const NOT_STORY_BLOCK =
  /<(scene_header|margin_notes|story_ledger|authors_note|author_note|thought|think|thinking)\b[^>]{0,2000}>[\s\S]*?(?:<\/\1>|$)/gi;
const HTML_TAG = /<\/?[A-Za-z][^<>]{0,2000}>/g;

/** The reply with everything that is not story text blanked to spaces, so offsets still line up. */
export function storyOnly(content: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, " ");
  return content.replace(NOT_STORY_BLOCK, blank).replace(HTML_TAG, blank);
}

/**
 * The private thought on each "Between the lines" row of Undertow's margin notes, quotes included:
 * `· Vee: took it as a dig | "Thought here." | tired`, or `· Vee: "Thought here."`. These are a
 * character's own voice and the next reply reads them, so the fixer reaches them; the rest of the
 * notes stays untouched. The shape matches the regex pack's thought split, with Braille blanks
 * read as spaces.
 */
export function notesThoughts(content: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const block of content.matchAll(/<margin_notes\b[^>]{0,2000}>([\s\S]*?)<\/margin_notes>/gi)) {
    const inner = block[1] ?? "";
    const innerStart = (block.index ?? 0) + block[0].indexOf(inner);
    const line =
      /^·[ \t\u2800\u2420\u2423]{0,3}[^:\n|]{1,40}:[ \t\u2800\u2420\u2423]{0,2}(?:took it as[^|\n]{0,300}?[ \t\u2800\u2420\u2423]{0,3}\|[ \t\u2800\u2420\u2423]{0,3})?(["“][^"”\n]{1,400}["”])/gm;
    for (const match of inner.matchAll(line)) {
      const start = innerStart + (match.index ?? 0) + match[0].length - match[1]!.length;
      ranges.push({ start, end: start + match[1]!.length });
    }
  }
  return ranges;
}

/** Story text plus the notes' thoughts, the rest blanked: everything the fixer may rewrite. */
export function fixableOnly(content: string): string {
  let text = storyOnly(content);
  for (const { start, end } of notesThoughts(content)) {
    text = `${text.slice(0, start)}${content.slice(start, end)}${text.slice(end)}`;
  }
  return text;
}

/**
 * A rewrite of a notes thought has to keep the row's shape for the regex pack: one line, no "|",
 * and its own pair of quotation marks with none inside.
 */
export function keepsNotesShape(original: string, rewrite: string): boolean {
  const quotes = (text: string) => (text.match(/["“”]/g) ?? []).length;
  const inner = rewrite.trim().replace(/^["“]|["”]$/g, "");
  return !/[\n|]/.test(rewrite) && quotes(rewrite) === quotes(original) && !/["“”]/.test(inner);
}

/** Most sentences one automatic pass rewrites: what the server takes in one request. */
export const MAX_AUTO_FIX_PASSAGES = 12;

/** What an automatic pass looks for besides the phrase list. */
export interface AutoFixOptions {
  /** The pattern checks that are on. */
  checks?: readonly SlopCheck[];
  /** The writer's turn the reply answered, for the echo check. */
  previousTurn?: string | null;
  /** What the editor's read flagged, already placed in the reply (see locateEditorFlags). */
  editor?: readonly IssueMatch[];
}

export interface AutoFixPassagePlan {
  start: number;
  end: number;
  /** The listed phrases in it, which the server's slop retry checks again. */
  phrases: string[];
  /** Everything it was flagged for, listed phrases included, each with what tripped it. */
  issues: SlopIssue[];
}

/** Every problem in the story text of a reply: listed phrases, pattern checks, echoes and the editor's flags. */
export function findReplyIssues(
  content: string,
  phrases: readonly string[],
  options: AutoFixOptions = {},
): IssueMatch[] {
  const story = fixableOnly(content);
  const checks = options.checks ?? [];
  const found: IssueMatch[] = [
    ...findSlopMatches(story, phrases).map((match) => ({
      start: match.start,
      end: match.end,
      issue: { kind: "phrase" as const, text: plainBlanks(match.phrase) },
    })),
    ...findShapeMatches(
      story,
      checks.filter((check) => check !== "noEcho"),
    ),
    ...findPileupMatches(story, checks),
    ...(checks.includes("noEcho") ? findEchoMatches(story, options.previousTurn) : []),
    ...(options.editor ?? []),
  ];
  return found.sort((left, right) => left.start - right.start || right.end - left.end);
}

/**
 * Where each sentence the editor quoted sits in the reply, found in the story text the way a
 * passage picked on screen is (markup and curly quotes don't matter). A quote that isn't there, or
 * that sits in a notes block, is dropped.
 */
export function locateEditorFlags(
  content: string,
  flags: ReadonlyArray<{ quote: string; rule?: string; note?: string }>,
): IssueMatch[] {
  const story = storyOnly(content);
  const matches: IssueMatch[] = [];
  for (const flag of flags) {
    const quote = (flag.quote ?? "").trim();
    if (quote.length < 3) continue;
    const found = locatePassage(story, quote);
    if (!found || !story.slice(found.start, found.end).trim()) continue;
    matches.push({
      ...found,
      issue: {
        kind: "editor",
        text: quote,
        rule: flag.rule?.trim() || undefined,
        note: flag.note?.trim() || undefined,
      },
    });
  }
  return matches;
}

const issueKey = (issue: SlopIssue) => `${issue.kind}:${issue.text.toLocaleLowerCase()}`;

/**
 * The sentences an automatic fix rewrites: each one holding a problem in the story text, merged
 * where two problems share a sentence, never reaching into a notes block. Sentence edges are found
 * with tags blanked out, then cut back to the nearest tag either side, so no passage holds a tag at
 * all (sameTags still refuses a rewrite that adds one). A match that crosses a tag (an echo or an
 * editor's quote running from speech into narration) is split at the tag into its parts.
 */
export function autoFixPassages(
  content: string,
  phrases: readonly string[],
  options: AutoFixOptions = {},
): AutoFixPassagePlan[] {
  const story = fixableOnly(content);
  const thoughts = notesThoughts(content);
  const tags = [...content.matchAll(HTML_TAG)].map((tag) => ({
    start: tag.index ?? 0,
    end: (tag.index ?? 0) + tag[0].length,
  }));
  const pieces: IssueMatch[] = [];
  for (const match of findReplyIssues(content, phrases, options)) {
    let from = match.start;
    for (const tag of tags) {
      if (tag.start >= match.end) break;
      if (tag.end <= from) continue;
      if (story.slice(from, tag.start).trim()) pieces.push({ ...match, start: from, end: tag.start });
      from = tag.end;
    }
    if (story.slice(from, match.end).trim()) pieces.push({ ...match, start: from, end: match.end });
  }
  pieces.sort((left, right) => left.start - right.start || right.end - left.end);

  const passages: AutoFixPassagePlan[] = [];
  for (const match of pieces) {
    // Trim the match itself first, so a quote that ends on a blank doesn't reach the next sentence.
    let matchStart = match.start;
    let matchEnd = match.end;
    while (matchStart < matchEnd && isBlank(story[matchStart]!)) matchStart += 1;
    while (matchEnd > matchStart && isBlank(story[matchEnd - 1]!)) matchEnd -= 1;
    // A match that ends on its own full stop ("Slow. Deliberate. Final.") ends its sentence there.
    const closes = matchEnd > matchStart && /[.!?…]/.test(story[matchEnd - 1]!) ? 1 : 0;
    let { start, end } = sentenceAround(story, matchStart, matchEnd - closes);
    // A notes thought is fixed whole, quotes and all, so a rewrite can't strand half its quotes.
    const thought = thoughts.find((range) => matchStart >= range.start && matchEnd <= range.end);
    if (thought) ({ start, end } = thought);
    // Stop at the nearest tag either side, so a passage never holds one: a narration line glued to
    // the end of a dialogue span is fixed on its own, and the span is never handed to the model.
    for (const tag of tags) {
      if (tag.end <= matchStart) start = Math.max(start, tag.end);
      else if (tag.start >= matchEnd) end = Math.min(end, tag.start);
    }
    while (start < end && isBlank(story[start]!)) start += 1;
    while (end > start && isBlank(story[end - 1]!)) end -= 1;
    if (end <= start) continue;
    const last = passages[passages.length - 1];
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end);
      if (!last.issues.some((issue) => issueKey(issue) === issueKey(match.issue))) last.issues.push(match.issue);
      if (match.issue.kind === "phrase") last.phrases.push(match.issue.text);
      continue;
    }
    passages.push({
      start,
      end,
      phrases: match.issue.kind === "phrase" ? [match.issue.text] : [],
      issues: [match.issue],
    });
  }
  // Past the limit, a sentence flagged only for a pile-up gives way to one with a real problem.
  const pileupOnly = (passage: AutoFixPassagePlan) => passage.issues.every((issue) => isPileup(issue.kind));
  return [...passages.filter((passage) => !pileupOnly(passage)), ...passages.filter(pileupOnly)]
    .slice(0, MAX_AUTO_FIX_PASSAGES)
    .sort((left, right) => left.start - right.start);
}

/**
 * What a rewrite still has of the problems its sentence was flagged for: listed phrases, and the
 * pattern checks that flagged it (an echo or an editor's flag can't be re-checked on one sentence).
 * The checks run with the rewrite back in its reply, so a sentence in the middle of a spoken line
 * is still read as speech.
 */
export function issuesLeft(
  original: string,
  swap: { start: number; end: number; replacement: string },
  phrases: readonly string[],
  flagged: readonly SlopIssue[],
): SlopIssue[] {
  const checks = [...new Set(flagged.map((issue) => issue.kind))].filter(
    (kind): kind is SlopCheck => kind !== "phrase" && kind !== "editor" && kind !== "noEcho",
  );
  const story = fixableOnly(replacePassage(original, swap.start, swap.end, swap.replacement));
  const from = swap.start;
  const to = swap.start + swap.replacement.length;
  return [
    ...findSlopMatches(story.slice(from, to), phrases).map((match) => ({
      kind: "phrase" as const,
      text: plainBlanks(match.phrase),
    })),
    ...[...findShapeMatches(story, checks), ...findPileupHits(story, checks)]
      .filter((match) => match.start < to && match.end > from)
      .map((match) => match.issue),
  ];
}

/**
 * Slop a rewrite brought in that its sentence didn't have: a listed phrase, a stock shape, a
 * comparison or a doubled adjective. Asked to lose one cliché, a fix model often reaches for another
 * ("caught the light like it meant something"), so every rewrite is read against what it replaced.
 * -ing clauses don't count: one is ordinary, and the next reply's own pass sees a pile of them.
 */
export function issuesAdded(
  original: string,
  swap: { start: number; end: number; replacement: string },
  phrases: readonly string[],
  checks: readonly SlopCheck[],
): SlopIssue[] {
  const watched = checks.filter((check) => check !== "noEcho" && check !== "joinedSentences");
  const found = (content: string, from: number, to: number) => {
    const story = fixableOnly(content);
    return [
      ...findSlopMatches(story.slice(from, to), phrases).map((match) => ({
        kind: "phrase" as const,
        text: plainBlanks(match.phrase),
      })),
      ...[...findShapeMatches(story, watched), ...findPileupHits(story, watched)]
        .filter((match) => match.start < to && match.end > from)
        .map((match) => match.issue),
    ];
  };
  const had = found(original, swap.start, swap.end).map((issue) => issue.kind);
  const now = found(
    replacePassage(original, swap.start, swap.end, swap.replacement),
    swap.start,
    swap.start + swap.replacement.length,
  );
  return now.filter((issue) => {
    const at = had.indexOf(issue.kind);
    if (at < 0) return true;
    had.splice(at, 1);
    return false;
  });
}

/** The HTML tags in a stretch of text, in order. A rewrite that changes them is not used. */
export function tagsIn(text: string): string[] {
  return text.match(HTML_TAG) ?? [];
}

export function sameTags(original: string, rewrite: string): boolean {
  const before = tagsIn(original);
  const after = tagsIn(rewrite);
  return before.length === after.length && before.every((tag, index) => tag === after[index]);
}

/**
 * Whether a rewrite leaves quotation marks and asterisks the way they pair up in the reply. One lost
 * or added turns the rest of the line into speech or italics. Inside a line of speech the count has
 * to match; in narration a rewrite may add or drop a whole pair. A passage that is a whole spoken
 * line has to come back as speech: narration in its place would take the character's line away.
 */
export function keepsMarks(original: string, swap: { start: number; end: number; replacement: string }): boolean {
  const before = original.slice(swap.start, swap.end);
  const count = (text: string, mark: RegExp) => (text.match(mark) ?? []).length;
  if (count(before, /\*/g) % 2 !== count(swap.replacement, /\*/g) % 2) return false;
  const had = count(before, /["“”]/g);
  const has = count(swap.replacement, /["“”]/g);
  if (
    /^\s*["“][\s\S]*["”]\s*$/.test(plainBlanks(before)) &&
    !/^\s*["“][\s\S]*["”]\s*$/.test(plainBlanks(swap.replacement))
  )
    return false;
  if (had === has) return true;
  const story = fixableOnly(original);
  const spoken = dialogueMask(story)[swap.start] === 1 && !/^["“*]/.test(before);
  return had % 2 === 0 && has % 2 === 0 && !spoken;
}

/** Why a rewrite can't be used: the reasons Review shows. */
export type RewriteProblem = "noAnswer" | "tag" | "notes" | "marks" | "newSlop" | "repeats";

/** What keeps one rewrite out of the reply, checked on its own; null when it can go in. */
export function rewriteProblem(
  original: string,
  swap: { start: number; end: number; replacement: string; phrases: string[]; issues: SlopIssue[] },
  phrases: readonly string[],
  checks: readonly SlopCheck[],
): RewriteProblem | null {
  const before = original.slice(swap.start, swap.end);
  if (!swap.replacement.trim()) return "noAnswer";
  if (!sameTags(before, swap.replacement)) return "tag";
  if (notesThoughts(original).some((range) => swap.start >= range.start && swap.end <= range.end)) {
    if (!keepsNotesShape(before, swap.replacement)) return "notes";
  } else if (!keepsMarks(original, swap)) return "marks";
  if (issuesAdded(original, swap, phrases, checks).length > 0) return "newSlop";
  return settleRestatedNeighbors(original, [swap]).repeats.length > 0 ? "repeats" : null;
}

/** The reply with several passages swapped out at once, last first so the offsets hold. */
export function replacePassages(
  stored: string,
  swaps: ReadonlyArray<{ start: number; end: number; replacement: string }>,
): string {
  return [...swaps]
    .sort((left, right) => right.start - left.start)
    .reduce((text, swap) => replacePassage(text, swap.start, swap.end, swap.replacement), stored);
}

const wordsOf = (text: string) =>
  text
    .replace(/’/g, "'")
    .toLocaleLowerCase()
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];

/** Shorter sentences than this share their few words with too much, so only an exact copy counts. */
const MIN_RESTATED_WORDS = 6;

/** The sentences of a text, each as its bare words, for spotting an exact copy. */
const sentenceKeys = (text: string) =>
  plainBlanks(text)
    .split(/(?<=(?<!\b(?:Mr|Mrs|Ms|Dr|St|Prof|Sgt|Lt|Capt|Rev|Gov|Sen|Mt|Ft))[.!?…]["”*]*)\s+|\n+/)
    .map((sentence) => wordsOf(sentence).join(" "))
    .filter(Boolean);

/**
 * How much of a sentence a text tells over again, comparing words in order. "whole" is nearly all of
 * it with nothing but a stray word or two missing, so the sentence can go without losing anything.
 * "partly" is a copy that leaves something out. A few shared little words are "none".
 */
function restated(text: string, sentence: string): "whole" | "partly" | "none" {
  const words = wordsOf(sentence);
  const other = wordsOf(text);
  if (words.length < MIN_RESTATED_WORDS) {
    return words.length > 0 && sentenceKeys(text).includes(words.join(" ")) ? "whole" : "none";
  }
  // shared[i][j]: the most words the rest of the sentence and the rest of the text have in order.
  const shared = Array.from({ length: words.length + 1 }, () => new Array<number>(other.length + 1).fill(0));
  const runs = new Array<number>(other.length + 1).fill(0);
  let longestRun = 0;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    for (let j = 0; j < other.length; j += 1) {
      // Left to right, runs[j + 1] is still the row below's.
      runs[j] = words[i] === other[j] ? runs[j + 1]! + 1 : 0;
      longestRun = Math.max(longestRun, runs[j]!);
    }
    for (let j = other.length - 1; j >= 0; j -= 1) {
      shared[i]![j] =
        words[i] === other[j] ? shared[i + 1]![j + 1]! + 1 : Math.max(shared[i + 1]![j]!, shared[i]![j + 1]!);
    }
  }
  let missing = 0;
  let longestGap = 0;
  for (let i = 0, j = 0; i < words.length;) {
    if (j < other.length && words[i] === other[j]) {
      missing = 0;
      i += 1;
      j += 1;
    } else if (j < other.length && shared[i]![j + 1]! >= shared[i + 1]![j]!) {
      j += 1;
    } else {
      missing += 1;
      longestGap = Math.max(longestGap, missing);
      i += 1;
    }
  }
  const share = shared[0]![0]! / words.length;
  if (longestRun >= 4 && share >= 0.8 && longestGap <= 2) return "whole";
  return longestRun >= 8 || (longestRun >= 4 && share >= 0.6) ? "partly" : "none";
}

/**
 * Rewrites that took in the sentence next door. Asked to fix "He didn't let go.", a model often
 * folds in the line after it ("He just kept one palm on her hip…"), and splicing that in leaves the
 * neighbor there a second time. A swap that restates a whole neighbor grows over it, on the same
 * line and never across a tag, so the reply says it once; a neighbor that was flagged too is folded
 * into the same change. A swap that restates a neighbor it can't take the place of (only part of it,
 * one past a line break or a tag, one already rewritten) comes back under `repeats`, not to be used.
 * Swaps come in order and don't overlap.
 */
export function settleRestatedNeighbors<
  Swap extends { start: number; end: number; replacement: string; phrases: string[]; issues: SlopIssue[] },
>(original: string, swaps: readonly Swap[]): { swaps: Swap[]; repeats: Swap[] } {
  const story = storyOnly(original);
  const pending = swaps.map((swap) => ({ ...swap }));
  const settled: Swap[] = [];
  const repeats: Swap[] = [];

  /** The sentence next to a range, and whether a swap may grow over it. */
  const neighborOf = (range: { start: number; end: number }, side: -1 | 1) => {
    let at = side === 1 ? range.end : range.start - 1;
    while (at >= 0 && at < story.length && isBlank(story[at]!)) at += side;
    // Past the quote mark that opens or closes a line of speech, the sentence on the other side of it
    // still counts as next door; it just can't be grown over.
    const edge = at;
    while (at >= 0 && at < story.length && (isBlank(story[at]!) || (side === -1 && /["“]/.test(story[at]!))))
      at += side;
    if (at < 0 || at >= story.length) return null;
    const pastQuote = at !== edge;
    const inside = side === 1 ? at : lastWordEnd(story, at);
    const sentence = sentenceAround(story, inside, inside + 1);
    let start = side === 1 ? at : sentence.start;
    let end = side === 1 ? sentence.end : at + 1;
    const between = original.slice(Math.min(start, range.start), Math.max(end, range.end));
    // A quote or asterisk that closes (or opens) more than this sentence stays in the reply.
    const paired = () => {
      const text = original.slice(start, end);
      return markupBalanced(text) && (text.match(/["“”]/g) ?? []).length % 2 === 0;
    };
    while (end > start && !paired() && /["“”*_~`]/.test(original[side === 1 ? end - 1 : start]!)) {
      if (side === 1) end -= 1;
      else start += 1;
    }
    return { start, end, joinable: !pastQuote && paired() && !between.includes("\n") && tagsIn(between).length === 0 };
  };

  while (pending.length > 0) {
    const first = pending.shift()!;
    const swap = { ...first };
    const written = original.slice(first.start, first.end);
    const folded: Swap[] = [];
    let repeated = false;
    for (const side of [1, -1] as const) {
      for (let next = neighborOf(swap, side); next && !repeated; next = neighborOf(swap, side)) {
        const text = story.slice(next.start, next.end);
        const copied = restated(swap.replacement, text);
        // A sentence the original passage already repeated was the writer's doing, not the fix's.
        if (copied === "none" || restated(written, text) !== "none") break;
        const from = Math.min(swap.start, next.start);
        const to = Math.max(swap.end, next.end);
        const inTheWay = pending.filter((other) => !folded.includes(other) && other.start < to && other.end > from);
        if (
          copied === "partly" ||
          !next.joinable ||
          settled.some((other) => other.start < to && other.end > from) ||
          inTheWay.some((other) => other.start < from || other.end > to)
        ) {
          repeated = true;
          break;
        }
        folded.push(...inTheWay);
        swap.start = from;
        swap.end = to;
      }
    }
    // The last check: a sentence it copied from further off (past a neighbor it reworded, say) would
    // be told twice as well.
    const outside = [story.slice(0, swap.start), story.slice(swap.end)].map((text) => ` ${wordsOf(text).join(" ")} `);
    const around = new Set([...sentenceKeys(story.slice(0, swap.start)), ...sentenceKeys(story.slice(swap.end))]);
    const already = new Set(sentenceKeys(written));
    repeated ||= sentenceKeys(swap.replacement).some((key, index, keys) => {
      const length = key.split(" ").length;
      // The rewrite says one of its own sentences twice.
      if (length >= 4 && keys.indexOf(key) !== index) return true;
      if (already.has(key)) return false;
      // Also when it was only part of a longer sentence there ("…, Miss Nyeli, I am so sorry…").
      return (length >= 4 && around.has(key)) || (length >= 6 && outside.some((text) => text.includes(` ${key} `)));
    });
    // Nor may it mostly retell a sentence further off, as a rewrite meant for that one would.
    repeated ||= [...around].some(
      (sentence) => restated(swap.replacement, sentence) !== "none" && restated(written, sentence) === "none",
    );
    // Not used after all: whatever it was about to fold in keeps its own rewrite.
    if (repeated) {
      repeats.push(first);
      continue;
    }
    for (const other of folded) {
      pending.splice(pending.indexOf(other), 1);
      swap.phrases = [...swap.phrases, ...other.phrases];
      swap.issues = [...swap.issues, ...other.issues];
    }
    settled.push(swap);
  }
  return { swaps: settled, repeats };
}

/** The saved list with new phrases added at the end, skipping any it already has. */
export function mergePhrases(saved: readonly string[], added: readonly string[]): string[] {
  const key = (phrase: string) => phrase.trim().replace(/’/g, "'").toLocaleLowerCase();
  const have = new Set(saved.map(key));
  return [...saved, ...added.filter((phrase) => !have.has(key(phrase)))];
}

/** A passage's text without its tags, for showing a before and after to the writer. */
export function withoutTags(text: string): string {
  return text.replace(HTML_TAG, "");
}

/** The reply with only the kept fixes applied: how a review turns single fixes on and off. */
export function applyKeptFixes(
  original: string,
  swaps: ReadonlyArray<{ start: number; end: number; replacement: string }>,
  kept: readonly boolean[],
): string {
  return replacePassages(
    original,
    swaps.filter((_, index) => kept[index]),
  );
}
