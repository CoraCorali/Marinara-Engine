/**
 * Fork: Fix this part and the slop highlighter. Finding phrases, finding a passage picked on screen
 * in the stored reply, and the rewrite request and its cleanup.
 */
import assert from "node:assert/strict";

const { DEFAULT_SLOP_PHRASES, findSlopMatches, locatePassage, passageOccurrence, replacePassage, sentenceAround } =
  await import("../../../packages/client/src/lib/fork/slop.js");
const { buildFixPartMessages, isValidFixRange, readFixPartReply, DEFAULT_FIX_INSTRUCTION } =
  await import("../../../packages/server/src/services/generation/fork-fix-part.js");

// ── Finding slop ──
const prose = "A Shiver down her spine. She couldn’t help but smile, a mix of fear and joy. Electricity hummed.";
const found = findSlopMatches(prose, [
  "shiver down her spine",
  "shiver down",
  "couldn't help but",
  "a mix of",
  "electric",
]);
assert.deepEqual(
  found.map((match) => prose.slice(match.start, match.end)),
  ["Shiver down her spine", "couldn’t help but", "a mix of"],
  "case-insensitive, curly apostrophes match, the longer phrase wins, and whole words only (not 'Electricity')",
);
assert.equal(findSlopMatches(prose, []).length, 0);
assert.equal(findSlopMatches("", DEFAULT_SLOP_PHRASES).length, 0);
assert.ok(DEFAULT_SLOP_PHRASES.length > 20, "a real starter list");
// A phrase with regex characters is matched literally.
assert.equal(findSlopMatches("maybe, just maybe (it worked)", ["maybe, just maybe", "(it"]).length, 2);

// ── Finding a picked passage in the stored reply ──
const stored = '*She leans in,* her voice **barely above a whisper**. "Stay," she says.\n\nThe rain keeps on.';
// The screen shows rendered markdown: no asterisks, curly quotes.
const onScreen = "her voice barely above a whisper. “Stay,” she";
const located = locatePassage(stored, onScreen);
assert.ok(located, "the rendered passage is found in the stored text");
assert.equal(stored.slice(located!.start, located!.end), 'her voice **barely above a whisper**. "Stay," she');
// A passage wrapped in bold or italics takes its markers with it, so nothing is left dangling.
const bold = locatePassage(stored, "barely above a whisper");
assert.equal(stored.slice(bold!.start, bold!.end), "**barely above a whisper**");
const opensInItalics = locatePassage(stored, "She leans in, her voice");
assert.equal(stored.slice(opensInItalics!.start, opensInItalics!.end), "*She leans in,* her voice");
// When taking the markers in would unbalance them, the passage stays as picked.
const half = locatePassage("*one two* three", "two three");
assert.equal("*one two* three".slice(half!.start, half!.end), "two* three");
// Whitespace differences on screen do not matter.
assert.ok(locatePassage(stored, "The   rain\nkeeps on."));
// Text the stored reply does not contain is refused rather than guessed.
assert.equal(locatePassage(stored, "something else entirely"), null);
assert.equal(locatePassage(stored, "   "), null);

// ── Expanding a phrase to its sentence ──
const text = "He waits. A shiver down her spine, cold. Then nothing.";
const phraseAt = text.indexOf("shiver");
const sentence = sentenceAround(text, phraseAt, phraseAt + "shiver down her spine".length);
assert.equal(text.slice(sentence.start, sentence.end), "A shiver down her spine, cold.");
const quoted = 'He said, "Fine. You win." Then left.';
const winAt = quoted.indexOf("You win");
const quotedSentence = sentenceAround(quoted, winAt, winAt + 7);
assert.equal(
  quoted.slice(quotedSentence.start, quotedSentence.end),
  'You win."',
  "a closing quote stays with its sentence",
);

assert.equal(replacePassage("abcdef", 2, 4, "XY"), "abXYef");

// ── The rewrite request ──
assert.ok(isValidFixRange("hello", 0, 5));
assert.ok(!isValidFixRange("hello", 3, 3), "an empty passage is not a passage");
assert.ok(!isValidFixRange("hello", 2, 9), "a passage past the end is refused");
assert.ok(!isValidFixRange("hello", 1.5, 3));

const reply = "She sighs. A shiver down her spine. She turns away.";
const start = reply.indexOf("A shiver");
const end = reply.indexOf(" She turns");
const [system, user] = buildFixPartMessages({
  reply,
  start,
  end,
  instruction: "",
  avoid: ["shiver down her spine", "  ", "ozone"],
  previousTurn: "I reach for her hand.",
  writerName: "Kyli",
});
assert.equal(system!.role, "system");
assert.ok(
  system!.content.includes("Never write dialogue, thoughts or actions for Kyli"),
  "the writer's character is protected",
);
assert.ok(
  system!.content.includes("  - shiver down her spine") && system!.content.includes("  - ozone"),
  "the slop list is passed on",
);
assert.ok(!system!.content.includes("  - \n"), "blank phrases are dropped");
assert.ok(
  user!.content.includes("She sighs. ⟦A shiver down her spine.⟧ She turns away."),
  "only the passage is marked",
);
assert.ok(user!.content.includes("<the_turn_it_answered>\nI reach for her hand."));
assert.ok(user!.content.includes(DEFAULT_FIX_INSTRUCTION), "no instruction means the default one");
const noAvoid = buildFixPartMessages({ reply, start, end, instruction: "Shorter." })[0]!.content;
assert.ok(!noAvoid.includes("overused phrases"), "no list, no avoid section");
const [, spelled] = buildFixPartMessages({
  reply,
  start,
  end,
  instruction: "Show it, don't tell it",
  characters: ["Vee: Guarded, dry, slow to forgive.", "  "],
});
assert.ok(spelled!.content.includes("Replace named emotions"), "a quick ask is spelled out");
assert.ok(spelled!.content.includes("<characters>\nVee: Guarded, dry, slow to forgive.\n</characters>"));
const [, ownWords] = buildFixPartMessages({ reply, start, end, instruction: "Make him angrier." });
assert.ok(ownWords!.content.includes("What to change in the marked passage: Make him angrier."));
assert.ok(!ownWords!.content.includes("<characters>"), "no cards, no characters block");

// ── Cleaning up the model's answer ──
const original = " A shiver down her spine.";
assert.equal(readFixPartReply("Cold settles in her.", original), " Cold settles in her.", "edge spaces are kept");
assert.equal(
  readFixPartReply("```\nCold settles in her.\n```", original),
  " Cold settles in her.",
  "a code fence is removed",
);
assert.equal(
  readFixPartReply("⟦Cold settles in her.⟧", original),
  " Cold settles in her.",
  "echoed markers are removed",
);
assert.equal(
  readFixPartReply('"Cold settles in her."', original),
  " Cold settles in her.",
  "unasked-for quotes are removed",
);
assert.equal(readFixPartReply('"Stay here."', '"Go away."'), '"Stay here."', "speech keeps its quotes");
assert.equal(readFixPartReply("   ", original), "", "an empty answer stays empty");
// One sentence out of a longer line of speech keeps the one quote mark it holds.
for (const answer of ['"Stay put."', '"Stay put.', "Stay put.", 'Stay put."']) {
  assert.equal(readFixPartReply(answer, '"Go home.'), '"Stay put.', `${answer} after an opening mark`);
  assert.equal(readFixPartReply(answer, 'Go home."'), 'Stay put."', `${answer} before a closing mark`);
}
assert.equal(
  readFixPartReply('"Go," he said. "Now.', '"Go home.'),
  '"Go," he said. "Now.',
  "more speech is left alone",
);

// ── Bug pass ──
assert.equal(
  findSlopMatches("She couldn't help but grin.", ["couldn’t help but"]).length,
  1,
  "a phrase typed with a curly apostrophe still matches the straight one",
);
const twice = '"No." She shakes her head. *"No."*';
const second = locatePassage(twice, '"No."', passageOccurrence('"No." She shakes her head. "No."', 27, '"No."'));
assert.equal(twice.slice(second!.start, second!.end), '*"No."*', "the copy picked on screen is the one fixed");
assert.equal(locatePassage(twice, '"No."', 5)!.start, 0, "an occurrence past the end falls back to the first");
const longReply = `${"Filler sentence. ".repeat(1200)}The last line.`;
const longStart = longReply.indexOf("The last line.");
const [, longUser] = buildFixPartMessages({ reply: longReply, start: longStart, end: longStart + 14 });
assert.ok(longUser!.content.includes("⟦The last line.⟧"), "a passage near the end of a long reply keeps its markers");

console.log("fork fix part: ok");

// The slop list is checked on the rewrite itself.
import { findAvoidedPhrases } from "../../../packages/server/src/services/generation/fork-fix-part.js";
assert.deepEqual(findAvoidedPhrases("He lifted the weight of her cheek.", ["the weight of", "ozone"]), [
  "the weight of",
]);
assert.deepEqual(findAvoidedPhrases("Velvety skin.", ["velvet"]), [], "whole words only");
assert.deepEqual(findAvoidedPhrases("She didn’t flinch", ["didn't flinch"]), ["didn't flinch"]);

// ── The automatic pass ──
const {
  UNDERTOW_SLOP_PHRASES,
  autoFixPassages,
  mergePhrases,
  replacePassages,
  sameTags,
  storyOnly,
  applyKeptFixes,
  withoutTags,
  MAX_AUTO_FIX_PASSAGES,
} = await import("../../../packages/client/src/lib/fork/slop.js");
const { buildAutoFixMessages, readAutoFixReply, validAutoFixPassages } =
  await import("../../../packages/server/src/services/generation/fork-fix-part.js");

// An Undertow reply: notes and ledger around the story, dialogue in colour spans.
const undertow = [
  '<margin_notes colors="CHERRY">\n· Vee: pulls out of her heat and flips her\n</margin_notes>',
  "Vee slid his cock out of her clutching heat with a wet sound. The air hit your skin.",
  '<span style="color:#6CA0DC">"Keep that face in the pillow,"</span> Vee said, lining up with her entrance again. He pushed in slow.',
  "His breath hitched. His jaw tightened against her shoulder.",
  '<story_ledger turn="16">\n## Bonds\n· Vee | Right now: heated, slick with her wet heat\n</story_ledger>',
].join("\n\n");
const phrasesForTest = [
  "her heat",
  "clutching heat",
  "wet heat",
  "her entrance",
  "breath hitched",
  "jaw tightened",
  "color",
];
const passagesFound = autoFixPassages(undertow, phrasesForTest);
const texts = passagesFound.map((passage) => undertow.slice(passage.start, passage.end));
assert.deepEqual(
  texts,
  [
    "Vee slid his cock out of her clutching heat with a wet sound.",
    "Vee said, lining up with her entrance again.",
    "His breath hitched.",
    "His jaw tightened against her shoulder.",
  ],
  "story sentences only: notes, ledger and tag attributes are never touched, and a passage stops at the nearest tag",
);
// Jules's leftover: narration glued to the end of a dialogue span. The passage is the narration
// alone, so no tag is handed to the model and a rewrite can't be thrown out for moving one.
const glued =
  '<span style="color:#E09F3E">"It matter \'cause half yo ass out, Kyli,"</span> Vee said, his voice low and thick with that dry Atlanta drawl. <span style="color:#E09F3E">"You got on three inches of fabric."</span>';
const gluedPassages = autoFixPassages(glued, ["voice low and"]);
assert.deepEqual(
  gluedPassages.map((passage) => glued.slice(passage.start, passage.end)),
  ["Vee said, his voice low and thick with that dry Atlanta drawl."],
);
const inSpeech = autoFixPassages(glued, ["three inches"]);
assert.equal(
  glued.slice(inSpeech[0]!.start, inSpeech[0]!.end),
  '"You got on three inches of fabric."',
  "speech is fixed inside its span",
);
const twoInOne = autoFixPassages("He smirked, his breath hitched. Then nothing.", ["smirked", "breath hitched"]);
assert.equal(twoInOne.length, 1, "two phrases in one sentence are one passage");
assert.deepEqual(twoInOne[0]!.phrases, ["smirked", "breath hitched"]);
assert.ok(!storyOnly(undertow).includes("margin_notes") && !storyOnly(undertow).includes("color:"));
assert.equal(storyOnly(undertow).length, undertow.length, "blanking keeps every offset");
assert.equal(autoFixPassages("Clean reply.", phrasesForTest).length, 0);
const many = Array.from({ length: 16 }, (_, i) => `Line ${i} had her heat.`).join(" ");
assert.equal(autoFixPassages(many, ["her heat"]).length, MAX_AUTO_FIX_PASSAGES, "one pass is capped");

// A rewrite must keep its tags, in order.
assert.ok(sameTags('"Hi,"</span> he said.', '"Hey,"</span> he said quietly.'));
assert.ok(!sameTags('"Hi,"</span> he said.', '"Hey," he said.'), "a dropped closing tag is refused");
assert.ok(!sameTags("plain", '<span style="color:red">plain</span>'), "an added tag is refused");
assert.equal(
  replacePassages("aa BB cc DD ee", [
    { start: 3, end: 5, replacement: "bbbb" },
    { start: 9, end: 11, replacement: "d" },
  ]),
  "aa bbbb cc d ee",
  "several swaps land on the original offsets",
);

// The request marks and numbers each passage, and leaves the notes and ledger out.
const asked = passagesFound.map((passage) => ({ start: passage.start, end: passage.end, phrases: passage.phrases }));
assert.ok(validAutoFixPassages(undertow, asked));
assert.ok(!validAutoFixPassages(undertow, [asked[1]!, asked[0]!]), "out of order is refused");
assert.ok(!validAutoFixPassages(undertow, []), "nothing to fix is refused");
const [autoSystem, autoUser] = buildAutoFixMessages({
  reply: undertow,
  passages: asked,
  avoid: phrasesForTest,
  writerName: "Kyli",
});
assert.ok(autoUser!.content.includes("⟦1:Vee slid his cock out of her clutching heat with a wet sound.⟧"));
assert.ok(autoUser!.content.includes("⟦3:His breath hitched.⟧"));
assert.ok(autoUser!.content.includes('4: stock phrase "jaw tightened"'), "each passage names its phrases");
assert.ok(!autoUser!.content.includes("margin_notes") && !autoUser!.content.includes("story_ledger"));
assert.ok(autoSystem!.content.includes("HTML tag") && autoSystem!.content.includes("plain explicit words"));
assert.ok(autoSystem!.content.includes("Never write dialogue, thoughts or actions for Kyli"));
const originalsForRead = asked.map((passage) => undertow.slice(passage.start, passage.end));
assert.deepEqual(
  readAutoFixReply(
    '<fix n="3">He sucked air through his teeth, mouth against her shoulder.</fix>\n<fix n="1">Vee slid his cock out of her pussy with a wet sound.</fix>\n<fix n="2">⟦broken⟧</fix>',
    originalsForRead,
  ),
  [
    "Vee slid his cock out of her pussy with a wet sound.",
    null,
    "He sucked air through his teeth, mouth against her shoulder.",
    null,
  ],
  "answers are read by number; a missing or marker-bearing one keeps the original",
);

// The master list joins a saved list once, keeping the writer's own phrases first.
assert.deepEqual(mergePhrases(["mine", "Her Heat"], ["her heat", "spine"]), ["mine", "Her Heat", "spine"]);
assert.ok(UNDERTOW_SLOP_PHRASES.includes("clutching heat") && UNDERTOW_SLOP_PHRASES.includes("unhurried"));
assert.ok(DEFAULT_SLOP_PHRASES.includes("clutching heat"), "a fresh install starts with the master list");
// The review turns single fixes on and off against the original reply.
const reviewOriginal = "One slick line. Two plain. Three her heat line.";
const reviewSwaps = [
  { start: 0, end: 15, replacement: "One wet line." },
  { start: 27, end: 48, replacement: "Three pussy line." },
];
assert.equal(applyKeptFixes(reviewOriginal, reviewSwaps, [true, true]), "One wet line. Two plain. Three pussy line.");
assert.equal(
  applyKeptFixes(reviewOriginal, reviewSwaps, [false, true]),
  "One slick line. Two plain. Three pussy line.",
);
assert.equal(applyKeptFixes(reviewOriginal, reviewSwaps, [false, false]), reviewOriginal, "undo all is the original");
assert.equal(withoutTags('"Hi,"</span> he said.'), '"Hi," he said.', "the review shows text, not tags");
// A thinking model must not run out of room before the last fix, and a listed word that names a
// real thing is renamed, not kept.
import { FIX_CALL_OPTIONS } from "../../../packages/server/src/services/generation/fork-fix-part.js";
assert.ok(FIX_CALL_OPTIONS.maxTokens >= 8192 && FIX_CALL_OPTIONS.reasoningEffort === "low");
assert.ok(autoSystem!.content.includes("The thing stays and the word goes"), "real-thing words get another name");
console.log("fork fix part, automatic pass: ok");

// ── The fixer's pattern checks, echo check, editor's read and voice lines ──
const { SLOP_CHECKS, findShapeMatches, findEchoMatches, dialogueMask } =
  await import("../../../packages/client/src/lib/fork/slop-shapes.js");
const { issuesLeft, locateEditorFlags } = await import("../../../packages/client/src/lib/fork/slop.js");
const {
  CHECK_FIXES,
  buildSlopScanMessages,
  readSlopScanReply,
  voiceLinesFrom,
  buildFixPartMessages: buildPart,
} = await import("../../../packages/server/src/services/generation/fork-fix-part.js");

const shapeKinds = (text: string) => findShapeMatches(text, SLOP_CHECKS).map((match) => match.issue.kind);
// Each check fires on its shape...
assert.deepEqual(shapeKinds("It wasn't anger, but grief."), ["sayWhatItIs"]);
assert.deepEqual(shapeKinds("It wasn't fear. It was hunger."), ["sayWhatItIs"]);
assert.deepEqual(shapeKinds("Less a kiss than a claim."), ["sayWhatItIs"]);
assert.deepEqual(shapeKinds("He really wanted it."), ["sayItOnce"]);
assert.deepEqual(shapeKinds("Slow. Deliberate. Final."), ["joinedLines"]);
assert.deepEqual(shapeKinds("He stopped — then went on."), ["noEmDashes"]);
assert.deepEqual(shapeKinds("The size of him filled the door."), ["plainRhetoric"]);
assert.deepEqual(shapeKinds('"Come here," he said, his voice low.'), ["plainSaid"]);
assert.deepEqual(shapeKinds('"Come here," he said softly.'), ["plainSaid"]);
assert.deepEqual(shapeKinds('"You\'re safe now," he said.'), ["noTherapistTalk"]);
assert.deepEqual(shapeKinds('"Here\'s the thing, kiddo."'), ["noBriefing", "noBriefing"]);
assert.deepEqual(shapeKinds("It wasn't a question. And he meant it."), ["noGrading", "noGrading"]);
assert.deepEqual(shapeKinds('"Look," Taygen said, his voice easy again.'), ["plainSaid"], "a voice note hung on said");
assert.deepEqual(shapeKinds("He shrugged, keeping his voice plain."), ["plainSaid"]);
assert.deepEqual(shapeKinds("He let three seconds pass."), ["stockShapes"], "a stopwatch pause");
assert.deepEqual(shapeKinds("For a fraction of a second she froze."), ["stockShapes"]);
assert.deepEqual(shapeKinds("She held still for a second."), [], '"for a second" is ordinary');
assert.deepEqual(shapeKinds('"Give me two seconds," she said.'), [], "speech keeps its own counts");
assert.deepEqual(shapeKinds("Her heartbeat thudded in her ears."), [], "a real heartbeat is not a clock");
// ...and stays quiet on ordinary sentences that look like it.
assert.deepEqual(shapeKinds("He did not look up, but his jaw tightened."), [], "a negated action is not the shape");
assert.deepEqual(shapeKinds("She was not hungry, but she ate."), [], "a concession with its own subject is fine");
assert.deepEqual(shapeKinds('"I really do," she said.'), [], '"really" in speech is how people talk');
assert.deepEqual(shapeKinds('"No. Stop. Please."'), [], "stubs in speech are breath, not rhythm");
assert.deepEqual(shapeKinds("He nodded. She left the room after that."), []);
// Misfires found on real chats, kept quiet.
assert.deepEqual(shapeKinds("He wasn't completely clueless, but hearing it put like that stung."), []);
assert.deepEqual(shapeKinds("\"I'm not gonna physically stop you, but if she starts, I'm out.\""), []);
assert.deepEqual(
  shapeKinds("The smell of her vanilla lotion sat in the air."),
  [],
  '"of her" + a noun is the thing itself',
);
assert.deepEqual(shapeKinds("The weight of her pressed into his lap."), ["plainRhetoric"]);
assert.deepEqual(
  shapeKinds("He tilted it so he could actually see her face."),
  [],
  '"actually" marking a turn is fine',
);
assert.deepEqual(shapeKinds('"You\'re safe with us for at least an hour," Mook said.'), []);
assert.deepEqual(findShapeMatches("He really did.", []), [], "checks that are off never fire");
assert.deepEqual([...dialogueMask('a "b" c')], [0, 0, 1, 1, 1, 0, 0], "quotes mark speech");
assert.deepEqual(
  shapeKinds("*She really thinks she's going out like that.*"),
  [],
  "a thought is the character's voice",
);
assert.deepEqual(shapeKinds("**He really wanted it.**"), ["sayItOnce"], "bold is not a thought");
assert.deepEqual(shapeKinds("He stood 6'2\" and really meant it."), ["sayItOnce"], "an inch mark opens no quote");
assert.deepEqual(shapeKinds('"Go." Slow. Deliberate. Final.'), ["joinedLines"], "stubs right after a line of speech");
assert.deepEqual(
  findShapeMatches("She really thinks so.", SLOP_CHECKS, new Uint8Array(21).fill(1)).length,
  0,
  "the highlighter can mark rendered italics as voice",
);
assert.ok(dialogueMask('"open\n\nnext').at(-1) === 0, "a blank line ends a stray quote");

// The echo check sees the writer's words through a change of person and verb ending.
const echoed = findEchoMatches(
  "She sets her keys down on the counter and stares at him.",
  "I set my keys down on the counter, tired.",
);
assert.equal(echoed.length, 1);
assert.equal(echoed[0]!.issue.text, "She sets her keys down on the counter");
assert.deepEqual(
  findEchoMatches("I don't know what you mean.", "I don't know what you want."),
  [],
  "filler is no echo",
);
assert.deepEqual(findEchoMatches("anything", null), []);
assert.deepEqual(
  findEchoMatches("He looked at the side of her face.", "She pressed the side of her face to the pillow."),
  [],
  "a stock phrase both happened to use is no echo",
);

// One reply, every kind: each passage carries what it was flagged for, notes are never touched,
// an editor's quote that isn't in the reply is dropped, and a match ending on a full stop stays
// in its own sentence.
const mixed = [
  "<scene_header>It wasn't a question.</scene_header>He set his keys down on the counter. It wasn't anger, but grief.",
  '<span style="color:red">"You\'re safe now," he said.</span> His voice low and rough, a mix of things.',
  "Slow. Deliberate. Final. She laughed like the room was alive.",
].join("\n\n");
const flagged = locateEditorFlags(mixed, [
  { quote: "She laughed like the room was alive.", rule: "Plain rhetoric", note: "the room acts alive" },
  { quote: "never in the reply", rule: "No grading" },
  { quote: "It wasn't a question.", rule: "No grading" },
]);
assert.equal(flagged.length, 1, "quotes from the notes or nowhere are dropped");
const mixedPassages = autoFixPassages(mixed, ["a mix of"], {
  checks: SLOP_CHECKS,
  previousTurn: "I set my keys down on the counter.",
  editor: flagged,
});
assert.deepEqual(
  mixedPassages.map((passage) => [
    mixed.slice(passage.start, passage.end),
    passage.issues.map((issue: { kind: string }) => issue.kind),
  ]),
  [
    ["He set his keys down on the counter.", ["noEcho"]],
    ["It wasn't anger, but grief.", ["sayWhatItIs"]],
    ['"You\'re safe now," he said.', ["noTherapistTalk"]],
    ["His voice low and rough, a mix of things.", ["plainSaid", "phrase"]],
    ["Slow. Deliberate. Final.", ["joinedLines"]],
    ["She laughed like the room was alive.", ["editor"]],
  ],
);
assert.deepEqual(mixedPassages[3]!.phrases, ["a mix of"], "phrases still travel for the server's retry");
assert.equal(autoFixPassages(mixed, []).length, 0, "no list and no checks finds nothing");
const leftOriginal = 'He nodded. "I hear you. It wasn\'t anger, but grief. Okay?"';
const leftStart = leftOriginal.indexOf("It wasn't");
const leftEnd = leftOriginal.indexOf("grief.") + "grief.".length;
assert.deepEqual(
  issuesLeft(
    leftOriginal,
    { start: leftStart, end: leftEnd, replacement: "It was grief, not anger, but fine. Really, a mix of it." },
    ["a mix of"],
    [
      { kind: "sayWhatItIs", text: "x" },
      { kind: "sayItOnce", text: "x" },
    ],
  ).map((issue: { kind: string }) => issue.kind),
  ["phrase", "sayWhatItIs"],
  'the review re-checks a rewrite in its place: still speech, so its "Really" is how the speaker talks',
);

// The rewrite request names each problem and explains only the kinds in play.
const mixedAsked = mixedPassages.map((passage) => ({
  start: passage.start,
  end: passage.end,
  phrases: passage.phrases,
  issues: passage.issues,
}));
const [mixedSystem, mixedUser] = buildAutoFixMessages({
  reply: mixed,
  passages: mixedAsked,
  avoid: ["a mix of"],
  writerName: "Kyli",
  voices: ["Vee: short, flat, dodges with a joke"],
});
assert.ok(mixedSystem!.content.includes("narration and dialogue alike"));
assert.ok(mixedUser!.content.includes('2: Say what it is ("wasn\'t anger, but")'));
assert.ok(mixedUser!.content.includes('4: Plain said ("His voice low"); stock phrase "a mix of"'));
assert.ok(mixedUser!.content.includes("6: editor's note, Plain rhetoric: the room acts alive"));
assert.ok(mixedUser!.content.includes(`- ${CHECK_FIXES.joinedLines!.name}: ${CHECK_FIXES.joinedLines!.fix}`));
assert.ok(!mixedUser!.content.includes(CHECK_FIXES.noBriefing!.fix), "kinds not in play are not explained");
assert.ok(mixedUser!.content.includes("<voice_lines>\nVee: short, flat, dodges with a joke\n</voice_lines>"));
const [, partUser] = buildPart({ reply: "Hello there.", start: 0, end: 5, voices: ["Vee: short"] });
assert.ok(partUser!.content.includes("<voice_lines>"), "a hand fix sees the voice lines too");

// Voice lines come from the ledger's Notebook, newest wins, and never the writer's own.
assert.deepEqual(
  voiceLinesFrom(
    [
      "<story_ledger>\n## Notebook\n· Vee's voice | short, flat (assumed)\n· Kyli's voice | chatty\n</story_ledger>",
      "story text with Vee's voice | not in a ledger",
      '<story_ledger>\n· Vee’s voice | clipped, curses, pet phrase: "bet"\n· Mook\'s voice | loud, slow\n</story_ledger>',
    ],
    "Kyli",
  ),
  ['Vee: clipped, curses, pet phrase: "bet"', "Mook: loud, slow"],
);

// The editor's read: story only, rules named the Undertow way, and its answer read back.
const [scanSystem, scanUser] = buildSlopScanMessages({
  reply: mixed,
  writerName: "Kyli",
  previousTurn: "I set my keys down.",
});
assert.ok(
  scanSystem!.content.includes("- No therapist talk:") && scanSystem!.content.includes("Never flag their lines"),
);
assert.ok(scanSystem!.content.includes("Kyli is the writer's own character"));
assert.ok(!scanUser!.content.includes("scene_header") && !scanUser!.content.includes("<span"));
assert.ok(scanUser!.content.includes('"You\'re safe now," he said. His voice low'), "tags become spaces");
assert.deepEqual(
  readSlopScanReply(
    '<flag rule="No taglines" note="ends on a vow">I\'ll always find you.</flag>\n<flag rule="Own voice" note="too polished">"Indeed, darling."</flag><flag rule="x">a</flag>',
  ),
  [
    { rule: "No taglines", note: "ends on a vow", quote: "I'll always find you." },
    { rule: "Own voice", note: "too polished", quote: "Indeed, darling." },
  ],
  "flags are read with their rule and note; an empty quote is dropped",
);
assert.deepEqual(readSlopScanReply("<none/>"), []);
console.log("fork fix part, pattern checks and the editor's read: ok");

// ── Ownership isn't an argument, and the thoughts on the notes' rows ──
const { notesThoughts, keepsNotesShape, fixableOnly } = await import("../../../packages/client/src/lib/fork/slop.js");
const ownKinds = (text: string) => findShapeMatches(text, ["ownership"]).map((match) => match.issue.text);
assert.deepEqual(ownKinds('"Not in my own damn house, Kyli."'), ["in my own damn house"]);
assert.deepEqual(ownKinds("*Under my roof, she gonna act like that.*"), ["Under my roof"], "a thought counts");
assert.deepEqual(ownKinds('"My house, my rules."'), ["My house, my rules"]);
assert.deepEqual(ownKinds("Somebody started picking apart Jason in her own bedroom."), [
  "picking apart Jason in her own bedroom",
]);
// Where someone is, said plainly, is not the flex.
assert.deepEqual(ownKinds("He slept in his own bed."), []);
assert.deepEqual(ownKinds("Three hours in his own bed had done what the couch couldn't."), []);
assert.deepEqual(ownKinds('"I\'m sleeping in my bed."'), []);
assert.deepEqual(ownKinds('"We got our own water heater."'), []);

// A real stored notes block: Braille blanks for spaces, one thought per row.
const notesReply = [
  '<margin_notes\u2800colors="CHERRY">',
  "✎\u2800Between\u2800the\u2800lines",
  "·\u2800Vee:\u2800\"Aight,\u2800cool.\u2800Tell\u2800me\u2800to\u2800be\u2800quiet\u2800in\u2800my\u2800own\u2800bedroom.\u2800I\u2800ain't\u2800sayin'\u2800another\u2800word.\"",
  '· Dee: took it as a joke | "Vee quiet as hell." | amused',
  "✎ Next moves",
  "· Vee: in my own house, he says nothing",
  "</margin_notes>",
  'He kicked the door shut. "Not in my own house," he said.',
].join("\n");
const rows = notesThoughts(notesReply).map((range: { start: number; end: number }) =>
  notesReply.slice(range.start, range.end),
);
assert.equal(rows.length, 2, "both row shapes are read, and only the quoted thought on each");
assert.ok(rows[0]!.startsWith('"Aight') && rows[0]!.endsWith('word."') && rows[1] === '"Vee quiet as hell."');
assert.ok(!fixableOnly(notesReply).includes("Next") && fixableOnly(notesReply).includes("Vee quiet as hell"));
const notesPassages = autoFixPassages(notesReply, [], { checks: ["ownership"] });
assert.deepEqual(
  notesPassages.map((passage: { start: number; end: number }) => notesReply.slice(passage.start, passage.end)),
  [rows[0], '"Not in my own house," he said.'],
  "a notes thought is fixed whole, quotes included; the Next moves row is never touched",
);
assert.ok(keepsNotesShape('"a. b."', '"a, b."'));
assert.ok(!keepsNotesShape('"a. b."', '"a | b."'), "a bar would split the row");
assert.ok(!keepsNotesShape('"a. b."', '"a.\nb."'), "a line break would split the row");
assert.ok(!keepsNotesShape('"a"', "a"), "the quotes stay");
assert.ok(!keepsNotesShape('"a"', '"he said "no""'), "no quotes inside");
const [notesSystem, notesUser] = buildAutoFixMessages({
  reply: notesReply,
  passages: notesPassages.map((passage: { start: number; end: number; phrases: string[]; issues: unknown[] }) => ({
    ...passage,
  })),
});
assert.ok(notesSystem!.content.includes("private thought from the writer's planning notes"));
assert.ok(notesUser!.content.includes("<margin_notes>\n·\u2800Vee:\u2800⟦1:"), "the marked row is shown");
assert.ok(
  !notesUser!.content.includes("Next moves") && !notesUser!.content.includes("Dee:"),
  "nothing else of the notes",
);
assert.ok(notesUser!.content.includes("Ownership isn't an argument"));
console.log("fork fix part, ownership and notes thoughts: ok");

// ── Each detail once: repeat leads for the editor, and the fix log for the next prompt ──
const { recentRepeats, withFixLog, recentFixesNote } =
  await import("../../../packages/server/src/services/generation/fork-fix-part.js");
const earlierReplies = [
  "<scene_header>Scene: 1</scene_header>His primary phone buzzed against the marble counter. The room stayed quiet except for the hum of the fridge.",
  "He set his keys down. His primary phone buzzed against the marble counter again.",
];
const repeats = recentRepeats(
  "Kyli laughed. His primary phone buzzed against the marble counter, and he ignored it. It was the same day.",
  earlierReplies,
);
assert.deepEqual(
  repeats,
  [{ text: "his primary phone buzzed against the marble counter", replies: 2 }],
  "one lead per repeated run, and runs of common words (it was the same) are not leads",
);
const [, leadUser] = buildSlopScanMessages({ reply: "His primary phone buzzed.", repeats });
assert.ok(
  leadUser!.content.includes('<also_in_recent_replies>\n- "his primary phone buzzed against the marble counter" (2 of'),
);
const [leadSystem] = buildSlopScanMessages({ reply: "x" });
assert.ok(leadSystem!.content.includes("- Each detail once:"));
assert.ok(!buildSlopScanMessages({ reply: "x" })[1]!.content.includes("also_in_recent"), "no block without leads");

let fixLog = withFixLog(undefined, "r1", [
  { kind: "plainSaid", text: "his voice low" },
  { kind: "phrase", text: "a beat" },
  { kind: "editor", text: "q", rule: "Each detail once" },
  { kind: "editor", text: "q", rule: "A rule nobody named" },
]);
fixLog = withFixLog(fixLog, "r2", [{ kind: "plainSaid", text: "said softly" }]);
fixLog = withFixLog(fixLog, "r2", [{ kind: "stockShapes", text: "three seconds" }]);
assert.deepEqual(fixLog, [
  { messageId: "r1", rules: { "Plain said": 1, "stock phrases from the slop list": 1, "Each detail once": 1 } },
  { messageId: "r2", rules: { "Stock shapes": 1 } },
]);
const fixNote = recentFixesNote(fixLog, ["r0", "r1", "r2"]);
assert.ok(fixNote.includes("Plain said (1)") && fixNote.includes("Stock shapes (1)"));
assert.ok(!fixNote.includes("a beat") && !fixNote.includes("his voice low"), "rule names only, never the words");
assert.equal(recentFixesNote(fixLog, ["r3"]), "", "a reply that is gone from the chat drops out");
assert.equal(recentFixesNote("broken", ["r1"]), "");
console.log("fork fix part, each detail once and the fix log: ok");

// ── A rewrite that takes in the sentence next door replaces it, instead of telling it twice ──
const { settleRestatedNeighbors } = await import("../../../packages/client/src/lib/fork/slop.js");
const swapFor = (reply: string, sentence: string, replacement: string) => {
  const start = reply.indexOf(sentence);
  assert.ok(start >= 0, `"${sentence}" is in the reply`);
  return { start, end: start + sentence.length, replacement, phrases: [], issues: [] };
};
const spliced = (reply: string, ...swaps: Array<ReturnType<typeof swapFor>>) =>
  replacePassages(reply, settleRestatedNeighbors(reply, swaps).swaps);
const blanked = (value: string) => value.replaceAll(" ", "\u2800");
// Jules's Nolan chat (2026-12-23), Braille blanks and all.
const heaterLine =
  "He just kept one palm hooked under the curve of her ass, thumb rubbing slow circles into the crease where her thigh met her hip, and used his other hand to bang the side panel of the wall unit.";
const heaterFix = heaterLine.replace("He just kept", "He kept");
const heater = blanked(`He didn't let go of her. ${heaterLine} The coils clanked twice.`);
assert.equal(
  spliced(heater, swapFor(heater, blanked("He didn't let go of her."), heaterFix)),
  `${heaterFix}${blanked(" The coils clanked twice.")}`,
  "the next sentence, already in the rewrite, is not left there a second time",
);
// The sentence before, too.
const before = "She set the bowl down on the table by the lamp. It wasn't loud. He looked up.";
assert.equal(
  spliced(before, swapFor(before, "It wasn't loud.", "She set the bowl down on the table by the lamp with a click.")),
  "She set the bowl down on the table by the lamp with a click. He looked up.",
);
// An ordinary rewrite touches nothing but its own sentence, even when little words are shared.
const plain = "He didn't let go of her. He looked at the pot on the stove and then at her.";
assert.equal(
  spliced(plain, swapFor(plain, "He didn't let go of her.", "He held on to her hip and leaned in.")),
  "He held on to her hip and leaned in. He looked at the pot on the stove and then at her.",
);
// A copy it can't take the place of isn't used: the sentence stays as written, and nothing is told
// twice or lost. Past a line break, past a tag, only part of the neighbor, or one already rewritten.
const bowl = "He put the bowl down on the counter by the sink.";
const unused: Array<[string, Array<[string, string]>, string?]> = [
  [`He didn't move.\n\n${bowl}`, [["He didn't move.", bowl]]],
  [`<span style="color:#fff">"Not now."</span> ${bowl}`, [['"Not now."', `"${bowl}"`]]],
  [
    "He didn't let go. He kept one palm on her hip and used the other to reach for the spoon, then tasted the stew.",
    [["He didn't let go.", "He kept one palm on her hip and used the other to reach for the spoon."]],
  ],
  [
    "It wasn't anger. He dragged the chair out from under the table with his boot, sat down hard, pulled off his gloves one finger at a time, and looked at the clock until she turned around.",
    [["It wasn't anger.", "He dragged the chair out from under the table with his boot, jaw set."]],
  ],
  [
    "He put the bowl down on the counter by the slick sink. It wasn't loud.",
    [
      [
        "He put the bowl down on the counter by the slick sink.",
        "He put the bowl down on the counter by the wet sink.",
      ],
      ["It wasn't loud.", "He put the bowl down on the counter by the sink with a click."],
    ],
    "He put the bowl down on the counter by the wet sink. It wasn't loud.",
  ],
];
for (const [reply, changes, expected] of unused) {
  const swaps = changes.map(([sentence, replacement]) => swapFor(reply, sentence, replacement));
  const settled = settleRestatedNeighbors(reply, swaps);
  assert.equal(replacePassages(reply, settled.swaps), expected ?? reply);
  assert.equal(settled.repeats.length, 1, "and Review can say which one");
}
// Inside one line of speech the closing quote stays.
const speech = 'She turned. "It\'s not that. I was standing at the gate for forty minutes." He sat.';
assert.equal(
  spliced(speech, swapFor(speech, "It's not that.", "I was standing at the damn gate for forty minutes.")),
  'She turned. "I was standing at the damn gate for forty minutes." He sat.',
);
// Jules's Charles chat (2026-12-30): a five-word sentence hid the copy after it, and the line lost its
// opening quote mark, so half of what David said was there twice.
const davidParts = [
  '"Magnolia Commons.',
  "I have Phil Garner's cell number up on my screen, and Tyler is pulling the rec center desk line now.",
  "Stay comfortable on your bench.",
  "Nobody will touch the Targa, and I will call you back in two minutes once the manager comes out to apologize.",
];
const david = blanked(`<span style="color:#6D9DC5">${davidParts.join(" ")}"</span> The line went quiet.`);
const davidFix = `${davidParts.join(" ").replace("up on my screen, and", "up on my screen now, and").replace("line now.", "line.")}"`;
for (const flagged of [davidParts[0]!, davidParts.slice(0, 2).join(" ")]) {
  const answer = readFixPartReply(davidFix, flagged);
  assert.equal(
    spliced(david, swapFor(david, blanked(flagged), answer)),
    `${blanked('<span style="color:#6D9DC5">')}${davidFix}${blanked("</span> The line went quiet.")}`,
  );
}
// The same chat, one reply later: a sentence from the middle of Tina's line was fixed, and the answer
// began with what she had said before "Tina said", quote mark and all.
const tinaParts = [
  "That was completely my fault for sending Gary out before Mr Garner called.",
  "If any of the residents said something, a formal notice, a real one, goes on their account before lunch.",
];
const tina = blanked(
  `<span>"And please don't say you won't come back, Miss Nyeli, I am so sorry if anyone made you feel like you weren't supposed to be here,"</span> Tina said, her eyes on the shades. <span>"${tinaParts.join(" ")} The board isn't in on Thursdays."</span>`,
);
const tinaCopy =
  "\"And please don't say you won't come back, Miss Nyeli. I am so sorry if anyone made you feel like you weren't supposed to be here. ";
const tinaLast =
  "If any of the residents said something, you give me their names and I will put a notice on their account.";
for (const answer of [`${tinaCopy}${tinaParts[0]} ${tinaLast}`, `${tinaCopy}${tinaLast}`]) {
  const swap = swapFor(tina, blanked(tinaParts[1]!), readFixPartReply(answer, tinaParts[1]!));
  assert.ok(!/["“]/.test(swap.replacement), "no quote mark in the middle of a line");
  const settledTina = settleRestatedNeighbors(tina, [swap]);
  assert.deepEqual([settledTina.swaps.length, settledTina.repeats.length], [0, 1]);
}
// Without the copy, the same fix is used.
assert.ok(spliced(tina, swapFor(tina, blanked(tinaParts[1]!), tinaLast)).includes(tinaLast));
// Nor does a rewrite get to say its own sentence twice.
const own = "She set the keys down by the lamp. He looked up.";
const ownTwice = "She put the keys down by the lamp. She put the keys down by the lamp.";
assert.equal(
  settleRestatedNeighbors(own, [swapFor(own, "She set the keys down by the lamp.", ownTwice)]).repeats.length,
  1,
);
// A short sentence that only shares a few words is not a copy.
const short = "He didn't let go. She sat down. The dog barked.";
assert.equal(
  spliced(short, swapFor(short, "He didn't let go.", "He held on until she sat down again.")),
  "He held on until she sat down again. She sat down. The dog barked.",
);
// A sentence copied from past a neighbor the fix reworded: not used, and Review can say so.
const skipped = "It wasn't far. Stay on your bench. Nobody will touch the car while I'm on the phone.";
const { swaps: none, repeats: far } = settleRestatedNeighbors(skipped, [
  swapFor(skipped, "It wasn't far.", "It was close. Sit tight. Nobody will touch the car while I'm on the phone."),
]);
assert.deepEqual([none.length, far.length], [0, 1]);
// When the neighbor was fixed as well, the two become one change.
const { swaps: both } = settleRestatedNeighbors(heater, [
  swapFor(heater, blanked("He didn't let go of her."), heaterFix),
  swapFor(heater, blanked(heaterLine), heaterFix),
]);
assert.equal(both.length, 1);
assert.equal(replacePassages(heater, both), `${heaterFix}${blanked(" The coils clanked twice.")}`);
assert.ok(notesSystem!.content.includes("never repeat or fold in what they say"), "and the model is told not to");
console.log("fork fix part, a rewrite that takes in its neighbor: ok");

// ── Pile-ups, and a rewrite that brings in new slop ──
const { findPileupHits, findPileupMatches } = await import("../../../packages/client/src/lib/fork/slop-shapes.js");
const { issuesAdded } = await import("../../../packages/client/src/lib/fork/slop.js");
assert.deepEqual(shapeKinds("The dog let out a long sigh."), ["plainSounds"]);
assert.deepEqual(shapeKinds("He sighed through his nose."), ["plainSounds"]);
assert.deepEqual(shapeKinds("He let the dog out. She let out the seam."), [], "letting something out is no sound");
const pileups = (text: string) =>
  findPileupMatches(text, SLOP_CHECKS).map((match) => [match.issue.kind, match.issue.text]);
// One comparison is a reply's allowance; of two, the specific one stays. Speech keeps its own.
assert.deepEqual(pileups("He ran like a kid."), []);
assert.deepEqual(
  pileups('He ran like a kid. "Quit squealing like a pig," he said. The sign hung there like it was printed in Greek.'),
  [["rareImages", "like a kid"]],
);
assert.deepEqual(
  findPileupHits("She would like a drink. He didn't like the look of it. As soon as he could, he left.", SLOP_CHECKS),
  [],
  "wanting something is not a comparison",
);
assert.deepEqual(pileups("A rough, calloused palm. A slow, heavy step. A low, lazy laugh."), [
  ["oneAdjective", "low, lazy"],
]);
const tail = "He sat down, his thumb rubbing the glass. ";
assert.equal(pileups(tail.repeat(4)).length, 0, "a few trailing clauses are ordinary writing");
assert.deepEqual(
  pileups(tail.repeat(6)).map(([kind]) => kind),
  ["joinedSentences", "joinedSentences"],
);
assert.deepEqual(
  findPileupHits("It was late, and her shorts were lying there. He was tired, during the morning.", SLOP_CHECKS),
  [],
);
assert.deepEqual(pileups(tail.repeat(6).replace(/ /g, "\u2800")).length, 2, "Braille blanks read as spaces");
// Past the limit, a pile-up gives way to a listed phrase further down.
const crowded = `${"He shrugged, his hand rubbing his neck. He really wanted it. ".repeat(11)}A shiver down her spine.`;
const crowdedPassages = autoFixPassages(crowded, ["shiver down her spine"], { checks: SLOP_CHECKS });
assert.equal(crowdedPassages.length, 12);
assert.ok(crowdedPassages.some((passage) => passage.phrases.length > 0));
assert.ok(crowdedPassages.every((passage) => passage.issues.every((issue) => issue.kind !== "joinedSentences")));
// The two lines from Jules's Charles chat that the fixer wrote itself.
const chain = "The chain was a testament to money. Dana squinted.";
const chainEnd = chain.indexOf(" Dana");
const kindsAdded = (replacement: string) =>
  issuesAdded(chain, { start: 0, end: chainEnd, replacement }, ["testament to"], SLOP_CHECKS).map(
    (issue) => issue.kind,
  );
assert.deepEqual(kindsAdded("It caught the light like it meant something."), ["rareImages"]);
assert.deepEqual(kindsAdded("The gin already tasting like regret."), ["rareImages"]);
assert.deepEqual(kindsAdded("The chain was real gold."), []);
assert.deepEqual(
  kindsAdded("The chain was still a testament to money."),
  [],
  "what the sentence already had isn't new",
);
for (const kind of ["plainSounds", "rareImages", "oneAdjective", "joinedSentences"]) assert.ok(CHECK_FIXES[kind], kind);
console.log("fork fix part, pile-ups and new slop in a rewrite: ok");

// ── The audit of 2026-12-30: answers that broke the line they went into ──
const {
  keepsMarks,
  rewriteProblem,
  sentenceAround: around,
} = await import("../../../packages/client/src/lib/fork/slop.js");
const picked = (text: string, word: string) => {
  const at = text.indexOf(word);
  const { start, end } = around(text, at, at + word.length);
  return text.slice(start, end);
};
// A title, a number, an abbreviation or trailing dots don't end a sentence.
const garner = blanked("He sat. That was my fault for sending Gary out before Mr. Garner called. She nodded.");
for (const word of ["fault", "called"]) {
  assert.equal(picked(garner, word), blanked("That was my fault for sending Gary out before Mr. Garner called."));
}
assert.equal(picked("It cost 3.5 million. He paid.", "million"), "It cost 3.5 million.");
assert.equal(picked("They met at 9 a.m. on the porch. He paid.", "porch"), "They met at 9 a.m. on the porch.");
assert.equal(picked("Well... maybe he would. He paid.", "maybe"), "Well... maybe he would.");
assert.equal(picked("She waited... He paid.", "paid"), "He paid.");
assert.equal(picked("He knew the truck. She paid.", "paid"), "She paid.");
assert.equal(picked("He asked for him. Dr. Bell paid.", "paid"), "Dr. Bell paid.");
// The sentence's number, a paragraph break and stray italics are cleaned off an answer.
const answerTo = (answer: string, sentence: string) =>
  readAutoFixReply(`<fix n="1">${answer}</fix>`, [sentence])[0] as string | null;
assert.equal(answerTo("1: She sat down.", "She sank down."), "She sat down.");
assert.equal(answerTo("She sat down\n\nand waited.", "She sank down and waited."), "She sat down and waited.");
assert.equal(answerTo("*She sat down.*", "She sank down."), "She sat down.");
assert.equal(answerTo("Hold on.", "*Hold the hell on."), "*Hold on.", "a thought's opening asterisk stays");
assert.equal(answerTo("*Hold on.*", "*Hold the hell on."), "*Hold on.");
assert.equal(answerTo("He *hated* it.", "He *truly* hated it."), "He *hated* it.");
// A rewrite that would unpair a quote mark or asterisk is refused, and says why.
const marked = 'He sat. "Go home. Take the truck. I mean it." *Not now.* She left.';
const problemWith = (sentence: string, replacement: string) =>
  rewriteProblem(marked, swapFor(marked, sentence, replacement), [], []);
assert.equal(problemWith("Take the truck.", 'Take the "truck".'), "marks", "quotes inside speech would close it");
assert.equal(problemWith("*Not now.*", "*Not yet."), "marks");
assert.equal(problemWith("Take the truck.", "Take my truck."), null);
assert.equal(problemWith("She left.", '"Bye," she said.'), null, "narration may gain a whole pair");
assert.ok(!keepsMarks(marked, swapFor(marked, "She left.", '"Bye.')));
assert.equal(problemWith("Take the truck.", " "), "noAnswer");
// A reply cut off inside its ledger: the rows are still not story.
const cutOff = 'She let out a sigh.\n\n<story_ledger turn="3">\n## Characters\n· Ty | Body: let out a sigh, tired';
assert.deepEqual(
  autoFixPassages(cutOff, [], { checks: ["plainSounds"] }).map((passage) => cutOff.slice(passage.start, passage.end)),
  ["She let out a sigh."],
);
console.log("fork fix part, answers that broke the line: ok");

// ── 2026-12-31: a rewrite handed back under another sentence's number ──
// Blair's two spoken lines came back as narration that belonged to sentences further down.
const { settleRestatedNeighbors: settleFar } = await import("../../../packages/client/src/lib/fork/slop.js");
const parkLine = '"I thought you knew every family on Wisteria Court."';
const parkVoice = "Her voice was pleasant, the same one she used on the hospital auxiliary committee.";
const parkFrown = "Malaki frowned the exact way his daddy frowned when somebody got a number wrong.";
const park = blanked(`${parkLine} Blair said. ${parkVoice}\n\nTheo came running after the ball.\n\n${parkFrown}`);
const parkSwap = (sentence: string, replacement: string) => swapFor(park, blanked(sentence), replacement);
const narrated = "Blair said it pleasant, the same voice she used on the hospital auxiliary committee.";
assert.equal(rewriteProblem(park, parkSwap(parkLine, narrated), [], []), "marks", "a spoken line stays spoken");
assert.equal(rewriteProblem(park, parkSwap(parkLine, '"You know Wisteria Court."'), [], []), null);
assert.equal(
  rewriteProblem(park, parkSwap(parkLine, '"You know Wisteria Court," she said, "all of it."'), [], []),
  null,
);
assert.equal(
  settleFar(park, [
    parkSwap("Theo came running after the ball.", "His daddy frowned when somebody got a number wrong."),
  ]).repeats.length,
  1,
  "a sentence that mostly retells one further off isn't used",
);
assert.equal(settleFar(park, [parkSwap(parkFrown, "Malaki frowned the way his daddy did.")]).repeats.length, 0);
// The model says which sentence each answer is for, so a wrong number is caught and put right.
const parkOriginals = [parkLine, parkVoice, parkFrown].map(blanked);
assert.deepEqual(
  readAutoFixReply(
    `<fix n="1" was="Her voice was pleasant">${narrated}</fix>\n<fix n="2" was="Malaki frowned the exact">Malaki scowled.</fix>\n<fix n="3" was="I thought you knew">"You know Wisteria Court."</fix>`,
    parkOriginals,
  ),
  ['"You know Wisteria Court."', narrated, "Malaki scowled."],
  "answers go to the sentence they name",
);
assert.deepEqual(
  readAutoFixReply('<fix n="1" was="Dana took a pull">Dana drank.</fix>', parkOriginals),
  [null, null, null],
  "an answer for no marked sentence isn't used",
);
assert.deepEqual(
  readAutoFixReply(
    '<fix n="3" was="Malaki scowled">Malaki scowled.</fix><fix n="2">She was pleasant.</fix>',
    parkOriginals,
  ),
  [null, "She was pleasant.", "Malaki scowled."],
  "echoing the new words, or nothing, goes by the number",
);
assert.ok(
  buildAutoFixMessages({
    reply: "She sank down.",
    passages: [{ start: 0, end: 14, phrases: ["sank"] }],
  })[0]!.content.includes('was="'),
);
console.log("fork fix part, answers under the wrong number: ok");
