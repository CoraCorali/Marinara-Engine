/**
 * Fork: reading the kind marker Scene Spark puts on a choice, so the choice bar can show a chip
 * instead of a stray emoji.
 */
import assert from "node:assert/strict";

const { parseChoiceLabel, rememberLiveChoiceAgent, liveChoiceAgent } =
  await import("../../../packages/client/src/lib/fork/choice-kind.js");
const { guidedCommandForNote } = await import("../../../packages/client/src/lib/fork/director-note.js");

// ── The two kinds Scene Spark produces ──
const steer = parseChoiceLabel("🎬 Gia calling, he stares");
assert.equal(steer.kind, "direction");
assert.equal(steer.label, "Gia calling, he stares", "the marker does not stay in the headline");

const say = parseChoiceLabel("💬 Done asking, getting up");
assert.equal(say.kind, "action");
assert.equal(say.label, "Done asking, getting up");

// Variation selectors and separators ride along with emoji more often than not.
assert.equal(parseChoiceLabel("🎥️ : On the porch").label, "On the porch");
assert.equal(parseChoiceLabel("🗣️ — Say it plainly").kind, "action");
assert.equal(parseChoiceLabel("🗣️ — Say it plainly").label, "Say it plainly");

// ── Every other choice agent is left alone ──
const plain = parseChoiceLabel("Head for the truck");
assert.equal(plain.kind, "plain");
assert.equal(plain.label, "Head for the truck");

// An emoji that is not a kind marker is part of the label, not a chip.
assert.equal(parseChoiceLabel("🔥 Burn it down").kind, "plain");
assert.equal(parseChoiceLabel("🔥 Burn it down").label, "🔥 Burn it down");

// ── Nothing is lost ──
assert.equal(parseChoiceLabel("  spaced out  ").label, "spaced out");
assert.equal(parseChoiceLabel("🎬").label, "🎬", "a marker with no words keeps something to show");
assert.equal(parseChoiceLabel("").label, "");

// ── Re-roll knows which agent made unsaved choices ──
assert.equal(liveChoiceAgent("chat-a"), undefined);
rememberLiveChoiceAgent("chat-a", "scene-spark");
rememberLiveChoiceAgent("chat-b", "cyoa");
assert.equal(liveChoiceAgent("chat-a"), "scene-spark");
assert.equal(liveChoiceAgent("chat-b"), "cyoa", "each chat keeps its own");
rememberLiveChoiceAgent("chat-a", undefined);
assert.equal(liveChoiceAgent("chat-a"), "scene-spark", "a result with no agent does not forget the last one");
assert.equal(liveChoiceAgent(null), undefined);

// ── Director notes reach the story through /guided ──
assert.equal(guidedCommandForNote("  She finally says it.  "), "/guided She finally says it.");
// Openers /guided would read as "respond as <character>" get a lead word first.
assert.equal(guidedCommandForNote("As the storm hits, she runs"), "/guided Next: As the storm hits, she runs");
assert.equal(guidedCommandForNote("for once he listens"), "/guided Next: for once he listens");
assert.equal(guidedCommandForNote("From the porch, he watches"), "/guided Next: From the porch, he watches");
assert.equal(guidedCommandForNote("Reply as a stranger would"), "/guided Next: Reply as a stranger would");
// A word that only starts with those letters is fine as it is.
assert.equal(guidedCommandForNote("Ashamed, he looks away"), "/guided Ashamed, he looks away");
assert.equal(guidedCommandForNote("Fortune turns"), "/guided Fortune turns");

console.log("fork choice kind: ok");
