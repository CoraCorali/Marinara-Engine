// ──────────────────────────────────────────────
// Fork: the slop fixer's pattern checks (see FORK.md)
// ──────────────────────────────────────────────
// A word list catches stock phrases; these catch stock sentence shapes, the habits Undertow's style
// rules name (Say what it is, Joined lines, No briefing and the rest). Each check is a set of
// patterns that only fire in narration, only in dialogue, or anywhere, and each carries its own
// rewrite instruction on the server, so the fixer is told what is wrong and not just that
// something is. The checks run on the reply's story text with tags blanked out, so offsets line up
// with the stored reply.

/** The pattern checks, named after the Undertow rule each one enforces. */
export const SLOP_CHECKS = [
  "sayWhatItIs",
  "sayItOnce",
  "joinedLines",
  "noEmDashes",
  "plainRhetoric",
  "plainSaid",
  "noTherapistTalk",
  "noBriefing",
  "noGrading",
  "ownership",
  "stockShapes",
  "plainSounds",
  "rareImages",
  "oneAdjective",
  "joinedSentences",
  "noEcho",
] as const;
export type SlopCheck = (typeof SLOP_CHECKS)[number];

/** What a flagged sentence is flagged for: a listed phrase, a pattern check, or the editor's read. */
export type SlopIssueKind = "phrase" | SlopCheck | "editor";

export interface SlopIssue {
  kind: SlopIssueKind;
  /** The words that tripped it: the phrase, the matched shape, or the editor's quote. */
  text: string;
  /** For the editor's read: the rule it named and what it said was wrong. */
  rule?: string;
  note?: string;
}

export interface IssueMatch {
  start: number;
  end: number;
  issue: SlopIssue;
}

type Where = "narration" | "dialogue" | "anywhere";

// A blank in the stored text: a space, a Braille blank or a visible-space sign (see slop.ts).
const S = "[\\s\\u2800\\u2420\\u2423]";
const AP = "['’]";

/** Matched text as a label: any run of blanks, Braille ones included, as one plain space. */
export function plainBlanks(text: string): string {
  return text.replace(new RegExp(`${S}+`, "gu"), " ").trim();
}

/** The places and things people claim as theirs mid-argument ("in my own house"). */
const OWNED_PLACES =
  "house|home|room|bedroom|kitchen|bed|car|truck|place|space|yard|porch|bathroom|apartment|shop|office|bar|land|table|roof|building|church|spot|crib|living room|garage|backyard|business|restaurant";

/** Shorthand for a pattern: a space in it matches any run of blanks, and ' either apostrophe. */
function shape(source: string): RegExp {
  return new RegExp(source.replace(/ /g, `${S}+`).replace(/'/g, AP), "giu");
}

const SHAPES: ReadonlyArray<{ check: SlopCheck; where: Where; pattern: RegExp }> = [
  // ── Say what it is: defining a thing against what it isn't ──
  // "not anger but grief", "wasn't a request, but an order", "not just X". A negated action
  // ("did not look up, but his jaw...") and a concession with its own subject ("not hungry, but she
  // ate") are ordinary sentences and stay out.
  {
    check: "sayWhatItIs",
    where: "anywhere",
    pattern: shape(
      `(?<!\\b(?:do|does|did|could|would|should|will|can|might|must|may|shall|need|dare) )\\b(?:not|wasn't|isn't|weren't|aren't)(?! (?:that|gonna|going|finna|tryna|about|trying)\\b) (?:just |only |merely |simply |even )?[^\\s.,;:!?"“”…—]+(?: [^\\s.,;:!?"“”…—]+){0,4},? but (?!(?:she|he|they|i|it|we|you|that|there|this|then|still|now|if|when|because|since|though|although|once|as|after|before|until|so|and|or|maybe|honestly|yeah|okay|ok)\\b|[\\p{L}]+ing\\b)`,
    ),
  },
  {
    check: "sayWhatItIs",
    where: "anywhere",
    pattern: shape(`\\bnot (?:just|only|merely|simply) (?:a|an|the|about)\\b`),
  },
  // "It wasn't fear. It was hunger."
  {
    check: "sayWhatItIs",
    where: "anywhere",
    pattern: shape(
      `\\b(?:it|this|that)(?: was not| is not| wasn't| isn't|'s not) [^.!?\\n]{1,60}?[.!?;] (?:it|this|that)(?: was| is|'s)\\b`,
    ),
  },
  // "less a kiss than a claim"
  {
    check: "sayWhatItIs",
    where: "anywhere",
    pattern: shape(`\\bless (?:a|an) [\\p{L}\\u0027\\u2019-]+(?: [\\p{L}\\u0027\\u2019-]+)? than (?:a|an)\\b`),
  },

  // ── Say it once: bare emphasis ──
  // "Actually" in narration mostly marks a turn against what was expected ("so he could actually
  // see her face"), so only the three pure intensifiers are flagged.
  { check: "sayItOnce", where: "narration", pattern: shape(`\\b(?:really|truly|genuinely)\\b`) },
  { check: "sayItOnce", where: "dialogue", pattern: shape(`\\b(?:truly|genuinely)\\b`) },

  // ── Joined lines: three or more stubs of one or two words in a row ("Slow. Deliberate. Final.") ──
  {
    check: "joinedLines",
    where: "narration",
    pattern: new RegExp(
      `(?<=(?:^|[.!?…]["”]?)${S}*[*_]*)(?:\\p{Lu}[\\p{L}'’-]*(?:${S}+[\\p{L}'’-]+)?[.!?…][*_]*${S}+){2,}\\p{Lu}[\\p{L}'’-]*(?:${S}+[\\p{L}'’-]+)?[.!?…]`,
      "gmu",
    ),
  },

  // ── No em dashes ──
  { check: "noEmDashes", where: "anywhere", pattern: new RegExp(`—|--|${S}–${S}`, "gu") },

  // ── Plain rhetoric: the machine habits a word list can't hold ──
  {
    check: "plainRhetoric",
    where: "narration",
    pattern: shape(
      `\\bthe (?:sheer |whole |full |solid )?(?:size|weight|heat|smell|scent|sight|sound|feel|warmth|bulk|width|breadth|shape|press|height|presence|force|mass|nearness|closeness|reality) of (?:him|them|(?:her|it)(?=[\\s\\u2800]*[,.;!?…]|[\\s\\u2800]+(?:was|is|filled|pressed|pressing|against|in|on|under|over|through|beside|made|hit|as|and|so|still|took|settled|sat|came|went|kept|seemed|felt|that)\\b))(?![\\p{L}])`,
    ),
  },
  { check: "plainRhetoric", where: "narration", pattern: shape(`\\ba kind of\\b`) },
  {
    check: "plainRhetoric",
    where: "narration",
    pattern: shape(
      `\\b(?:a|that|the|this) (?:familiar|specific|particular) (?:kind|brand|sort|flavor|flavour|type) of\\b`,
    ),
  },
  {
    check: "plainRhetoric",
    where: "narration",
    pattern: shape(`\\b(?:there (?:were|was|are|is) no words? for|beyond words|words (?:failed|fail)|no word for)\\b`),
  },

  // ── Plain said: a note on how a voice sounded instead of the words doing it ──
  {
    check: "plainSaid",
    where: "narration",
    pattern: shape(
      `\\b(?:her|his|their|the) (?:voice|tone)(?: (?:was|is|went|came out|dropped|dropping|drops|now|still))?(?: (?:a|an|so|too|all))? (?:low|lower|soft|softer|quiet|quieter|rough|rougher|thick|husky|gravelly|hoarse|tight|flat|barely|laced|dripping|heavy|edged|gentle|warm|cold|sharp|steady|level|silky|smooth|sultry|velvet|velvety|honeyed|dangerous|deadly|deceptively|dark|darker|deep|deeper|soothing|teasing|mocking|clipped|measured|even)\\b`,
    ),
  },
  {
    check: "plainSaid",
    where: "narration",
    pattern: shape(
      `\\bin a (?:low|soft|quiet|husky|rough|dangerous|dark|deep|gentle|teasing|mocking|clipped|measured|velvet) (?:voice|tone|murmur|whisper|rumble|drawl)\\b`,
    ),
  },
  {
    check: "plainSaid",
    where: "narration",
    pattern: shape(
      `\\b(?:said|says|asked|asks|murmured|murmurs|whispered|whispers|replied|replies|muttered|mutters|answered|answers) (?:softly|quietly|gently|darkly|coldly|flatly|lowly|huskily|roughly|evenly|smoothly|slowly|sharply|firmly|tightly|thickly|hoarsely|warmly|dryly|drily)\\b`,
    ),
  },
  // "he said, his voice easy again", "keeping his voice plain": a voice note hung on the line,
  // whatever word follows. Gemini's favorite way past the word list above.
  {
    check: "plainSaid",
    where: "narration",
    pattern: shape(
      `\\b(?:said|says|asked|asks|murmured|whispered|replied|muttered|answered|added|called|told (?:her|him|them|me|us))(?: (?:over (?:his|her|their) shoulder|again))?, (?:her|his|their) (?:voice|tone) [\\p{L}\\u0027\\u2019-]+`,
    ),
  },
  {
    check: "plainSaid",
    where: "narration",
    pattern: shape(`\\bkeeping (?:her|his|their) (?:voice|tone) [\\p{L}\\u0027\\u2019-]+`),
  },

  // ── No therapist talk ──
  {
    check: "noTherapistTalk",
    where: "anywhere",
    pattern: shape(
      `\\b(?:you're safe(?: now| with me| here)?(?=[\\s\\u2800]*[,.!?…"”])|you are safe(?=[\\s\\u2800]*[,.!?…"”])|i'm not going anywhere|(?:that's|it's|your feelings are|you're) valid|hold(?:ing)? space|safe space|it's (?:okay|ok|alright) to (?:feel|be|cry|not)|you don't have to (?:talk|explain|say|be strong|apologi[sz]e)|whenever you're ready|take (?:all )?the time you need|i'm here for you|(?:set|your|my|those|healthy) boundar(?:y|ies)|process (?:this|that|it|what)|you're allowed to|let yourself feel|breathe with me|use your words|that must (?:have been|be) (?:hard|difficult|scary|painful)|thank you for (?:telling|sharing|trusting)|proud of you for|what do you need(?: from me)?|how does that make you feel)\\b`,
    ),
  },

  // ── No briefing: announcing the point, flagging honesty, buddy nicknames ──
  {
    check: "noBriefing",
    where: "dialogue",
    pattern: shape(
      `\\b(?:here's (?:the (?:thing|deal|plan)|what(?:'s| is) (?:going to|gonna) happen|how this (?:works|goes|is gonna go))|let me be (?:clear|very clear|honest|real(?: with you)?)|let's be clear|to be (?:clear|honest|fair)|i'll be honest|honestly\\?|for the record|first things first|ground rules)\\b`,
    ),
  },
  {
    check: "noBriefing",
    where: "dialogue",
    pattern: shape(
      `(?<=(?:,|["“])${S}*)(?:buddy|bud|pal|champ|sport|big guy|kiddo|tiger|little (?:one|bird|mouse|lamb|dove|rabbit|bunny)|firecracker|spitfire|wildcat|trouble|kitten|princess|sunshine|buttercup)(?=${S}*[,.!?…"”])`,
    ),
  },

  // ── No grading: the narration or a line rating what was said ──
  {
    check: "noGrading",
    where: "narration",
    pattern: shape(
      `\\b(?:it|that|this) (?:wasn't|was not|isn't|is not) a (?:question|request|threat|suggestion|invitation|joke|complaint|accusation|offer|plea|warning|compliment|promise)\\b`,
    ),
  },
  {
    check: "noGrading",
    where: "narration",
    pattern: shape(`\\bthe words? (?:land(?:ed|s)?|hung|hang|hit|settled|settle|sat|linger(?:ed|s)?)\\b`),
  },
  { check: "noGrading", where: "narration", pattern: shape(`\\b(?:and|but) (?:she|he|they|i) meant it\\b`) },
  { check: "noGrading", where: "narration", pattern: shape(`\\b(?:a|the) (?:simple |plain )?statement of fact\\b`) },
  {
    check: "noGrading",
    where: "anywhere",
    pattern: shape(`\\b(?:that's|that was|it's|it was) (?:the )?(?:right|perfect) (?:thing|answer) to say\\b`),
  },

  // ── Ownership isn't an argument: "in my own house" as the point of a complaint ──
  // In speech or a thought it is the flex. In narration "slept in his own bed" is just where he
  // was, so narration only counts when the claim ends a sentence about being told off, talked back
  // to or crossed ("...telling him no in his own bedroom.").
  {
    check: "ownership",
    where: "dialogue",
    pattern: shape(
      `\\b(?:in|at|under|out of|into|inside|on) (?:my|our) own (?:damn |goddamn |fuckin' |fucking |fuckin |got-damn )?(?:${OWNED_PLACES})\\b`,
    ),
  },
  {
    check: "ownership",
    where: "dialogue",
    pattern: shape(
      `\\b(?:under (?:my|our) roof|(?:my|our) house,? (?:my|our) rules|in (?:my|our) (?:damn |goddamn |fuckin' |fucking )?(?:house|home|kitchen)(?=${S}*[,.!?…"”*]))`,
    ),
  },
  {
    check: "ownership",
    where: "narration",
    pattern: shape(
      `\\b(?:tell|telling|told|talk(?:ing|ed)? (?:to|back|down)|yell(?:ing|ed)?|cuss(?:ing|ed)?|disrespect(?:ing|ed)?|no|nobody|pick(?:ing|ed)? apart|question(?:ing|ed)?|boss(?:ing|ed)?|order(?:ing|ed)?|treat(?:ing|ed)?|call(?:ing|ed)?|curs(?:e|ing|ed)|mouth(?:ing|ed)? off)\\b[^.!?\\n"“”]{0,60}\\b(?:in|under) (?:his|her|their) own (?:damn |goddamn )?(?:${OWNED_PLACES})(?=${S}*[.!?…])`,
    ),
  },

  // ── Stock shapes: a pause timed like a stopwatch ("three seconds", "a heartbeat", "a split second") ──
  // "for a second" is ordinary talk and stays out; a counted pause or a heartbeat used as a clock
  // is the habit. Speech keeps its own ("give me two seconds").
  {
    check: "stockShapes",
    where: "narration",
    pattern: shape(
      `\\b(?:two|three|four|five|six|seven|eight|nine|ten|a few|a couple(?: of)?|several|\\d+)(?: (?:full|long|slow|more|whole))? (?:seconds|heartbeats|beats)\\b`,
    ),
  },
  {
    check: "stockShapes",
    where: "narration",
    pattern: shape(
      `\\b(?:a|one|another|half a) (?:long |full )?heartbeat\\b|\\b(?:a split|a fraction of a|half a) second\\b`,
    ),
  },

  // ── Plain sounds: a sigh, grunt or laugh announced as a thing let out ──
  { check: "plainSounds", where: "narration", pattern: shape(`\\b(?:let|lets|letting) out (?:a|an|another|one)\\b`) },
  {
    check: "plainSounds",
    where: "narration",
    pattern: shape(
      `\\b(?:breath|exhale[ds]?|exhaling|sigh(?:s|ed|ing)?|grunt(?:s|ed|ing)?|huff(?:s|ed|ing)?|snort(?:s|ed|ing)?|hiss(?:es|ed|ing)?|groan(?:s|ed|ing)?|laugh(?:s|ed|ing)?) (?:out )?through (?:his|her|its|their) (?:nose|teeth)\\b`,
    ),
  },
];

/**
 * Which characters are a character's own voice: spoken lines, and thoughts in single-asterisk
 * italics outside them (Undertow writes thoughts that way, and "she really thinks" in a thought is
 * how the person talks to themselves). Straight quotes toggle, curly ones open and close, a quote
 * mark right after a digit is inches (5'10"), and a blank line always ends a quote, so one stray
 * mark can't turn the rest of a reply into speech. Italics end at any line break; a run of two
 * asterisks is bold and changes nothing.
 */
export function dialogueMask(text: string): Uint8Array {
  const mask = new Uint8Array(text.length);
  let inside = false;
  let thought = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (char === "\n") {
      thought = false;
      if (text[index + 1] === "\n") inside = false;
    }
    if (char === "*" && !inside) {
      let run = 1;
      while (text[index + run] === "*") run += 1;
      if (run % 2 === 1) thought = !thought;
      for (let at = index; at < index + run; at += 1) mask[at] = thought ? 1 : 0;
      index += run - 1;
      continue;
    }
    if (char === "“") inside = true;
    else if (char === '"' && !/\d/.test(text[index - 1] ?? "")) {
      inside = !inside;
      mask[index] = 1;
      continue;
    }
    mask[index] = inside || thought || char === "”" ? 1 : 0;
    if (char === "”") inside = false;
  }
  return mask;
}

/**
 * Every place an enabled pattern check fires, in order. `voiced` marks more characters as a
 * character's own voice: on screen italics are already rendered, so the highlighter passes the
 * characters it found inside <em>.
 */
export function findShapeMatches(text: string, checks: readonly SlopCheck[], voiced?: ArrayLike<number>): IssueMatch[] {
  const wanted = new Set(checks);
  if (!text || wanted.size === 0) return [];
  const mask = dialogueMask(text);
  if (voiced) for (let index = 0; index < mask.length; index += 1) if (voiced[index]) mask[index] = 1;
  const matches: IssueMatch[] = [];
  for (const { check, where, pattern } of SHAPES) {
    if (!wanted.has(check)) continue;
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (end <= start) continue;
      const spoken = mask[start] === 1;
      if ((where === "narration" && spoken) || (where === "dialogue" && !spoken)) continue;
      // Two shapes of one check on the same words ("said, his voice low") are one problem.
      if (matches.some((found) => found.issue.kind === check && found.start < end && start < found.end)) continue;
      matches.push({ start, end, issue: { kind: check, text: plainBlanks(match[0]) } });
    }
  }
  return matches.sort((left, right) => left.start - right.start || right.end - left.end);
}

// ── Pile-ups: habits that read fine once and turn to slop when a reply leans on them ──

/** The checks that only count past what one reply can carry. */
export type PileupCheck = "rareImages" | "oneAdjective" | "joinedSentences";

const ADJECTIVES =
  "big|blunt|bright|broad|calloused|careful|clean|cold|cool|crooked|damp|dark|deep|dense|dirty|dry|dull|easy|faint|fast|fat|fine|firm|flat|full|glossy|gravelly|greasy|greedy|hard|heavy|high|hoarse|hollow|hot|huge|hungry|lazy|light|little|long|loose|loud|low|massive|messy|narrow|noisy|pale|plush|quick|quiet|ragged|rapid|raw|ripe|rough|round|scarred|sharp|shiny|short|shuddering|silky|sleepy|slick|slow|small|smooth|snug|soft|solid|sore|springy|steady|sticky|stiff|strong|sweaty|sweet|swollen|tall|tender|thick|thin|tight|tiny|tired|warm|wet|wide|wild|work-rough";

const PILEUPS: Readonly<
  Record<PileupCheck, { keep: number; most: number; patterns: readonly RegExp[]; perSentence?: boolean }>
> = {
  // Comparisons. Undertow allows one a reply; speech and thoughts keep theirs.
  rareImages: {
    keep: 1,
    most: 3,
    patterns: [
      shape(
        `(?<!\\b(?:would|didn't|don't|doesn't|did|do|you|i|we|they|to|really|not|never|anything|something|nothing) )\\blike (?:(?:a|an|the|some|two|three|his|her|their|somebody|someone|nobody) [\\p{L}]|(?:it|he|she|they)(?:'d|'s|'re)? [\\p{L}]|(?:regret|trouble|sin|money|victory|defeat|heaven|hell|danger|freedom|nothing)\\b)[^.,;:!?\\n"“”*]{0,80}`,
      ),
      shape(`\\bas (?:if|though)\\b[^.,;:!?\\n"“”*]{0,80}`),
      shape(
        `\\b(?:big|black|clean|cold|crazy|dark|dry|dumb|easy|flat|guilty|happy|hard|heavy|hot|light|loud|mean|pale|plain|pretty|quick|quiet|reckless|red|sharp|slow|smooth|soft|solid|steady|stiff|still|strong|sweet|tender|thick|tight|warm|white|wide) as (?!(?:he|she|it|they|his|her|its|their|the|soon|long|much|well|ever|before|usual|always|if|though|when|we|you|i|though)\\b)(?:a |an )?[\\p{L}]+`,
      ),
    ],
  },
  // Two adjectives stacked on one noun: "rough, calloused palm", "slow, greedy squeeze".
  oneAdjective: {
    keep: 2,
    most: 3,
    patterns: [
      shape(
        `(?<![\\p{L}-])(?:${ADJECTIVES}), (?:${ADJECTIVES})(?= [\\p{L}])(?! (?:and|but|or|as|in|on|at|with|from)\\b)`,
      ),
    ],
  },
  // A main action trailing off into an -ing clause: "..., his thumb rubbing her wrist."
  joinedSentences: {
    keep: 4,
    most: 3,
    perSentence: true,
    patterns: [
      shape(
        `(?<=[\\p{L}*"“”]), (?:(?:still|already|just|both|all the while) )?(?:(?:his|her|its|their|the|both|one) (?:(?!(?:was|were|is|are|been|be|kept|keeps|had|started|stopped|went|came|stayed|and)\\b)[\\p{L}\\u0027\\u2019-]+ ){1,3})?(?:[\\p{L}]+ly )?(?!(?:during|including|according|something|nothing|anything|everything|morning|evening|ceiling|king|ring|string|thing|wing|spring|darling|being|building|clothing|wedding|railing|painting)\\b)[\\p{L}]{2,}ing\\b`,
      ),
    ],
  },
};

const PILEUP_CHECKS = Object.keys(PILEUPS) as PileupCheck[];
export const isPileup = (kind: SlopIssueKind): kind is PileupCheck => (PILEUP_CHECKS as string[]).includes(kind);

/** Every comparison, stacked pair of adjectives and trailing -ing clause in the narration, in order. */
export function findPileupHits(text: string, checks: readonly SlopCheck[]): IssueMatch[] {
  const mask = dialogueMask(text);
  const hits: IssueMatch[] = [];
  for (const check of PILEUP_CHECKS) {
    if (!checks.includes(check)) continue;
    const { patterns, perSentence } = PILEUPS[check];
    const mine: IssueMatch[] = [];
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0;
        const end = start + match[0].length;
        if (mask[start] === 1 || mine.some((hit) => hit.start < end && start < hit.end)) continue;
        mine.push({ start, end, issue: { kind: check, text: plainBlanks(match[0]).replace(/^, /, "") } });
      }
    }
    mine.sort((left, right) => left.start - right.start);
    hits.push(
      ...(perSentence
        ? mine.filter((hit, index) => index === 0 || /[.!?…\n]/.test(text.slice(mine[index - 1]!.end, hit.start)))
        : mine),
    );
  }
  return hits.sort((left, right) => left.start - right.start);
}

/**
 * What one reply has too many of. A comparison or an -ing clause is ordinary writing, so a few stay;
 * past that the extras are flagged, a few a reply. The comparison kept is the longest: the specific
 * one ("like the towing sign at the gate was printed in Spanish") over the stock one ("like a kid").
 */
export function findPileupMatches(text: string, checks: readonly SlopCheck[]): IssueMatch[] {
  const hits = text ? findPileupHits(text, checks) : [];
  return PILEUP_CHECKS.flatMap((check) => {
    const { keep, most } = PILEUPS[check];
    const mine = hits.filter((hit) => hit.issue.kind === check);
    if (mine.length <= keep) return [];
    const extra =
      check === "rareImages"
        ? [...mine]
            .sort((left, right) => left.end - left.start - (right.end - right.start))
            .slice(0, mine.length - keep)
        : mine.slice(keep);
    return extra.slice(0, most);
  }).sort((left, right) => left.start - right.start);
}

// ── No echo: the writer's own words handed back ──

const PRONOUNS = new Set([
  "i",
  "me",
  "my",
  "mine",
  "myself",
  "you",
  "your",
  "yours",
  "yourself",
  "he",
  "him",
  "his",
  "himself",
  "she",
  "her",
  "hers",
  "herself",
  "they",
  "them",
  "their",
  "theirs",
  "themselves",
  "we",
  "us",
  "our",
  "ours",
]);
const FUNCTION_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "but",
  "or",
  "so",
  "of",
  "to",
  "in",
  "on",
  "at",
  "for",
  "with",
  "from",
  "up",
  "down",
  "out",
  "into",
  "onto",
  "over",
  "off",
  "is",
  "was",
  "are",
  "were",
  "be",
  "been",
  "am",
  "it",
  "its",
  "that",
  "this",
  "just",
  "not",
  "no",
  "do",
  "does",
  "did",
  "have",
  "has",
  "had",
  "as",
  "by",
  "if",
  "then",
  "there",
  "what",
  "when",
  "how",
  "like",
  "back",
  "again",
  "all",
  "don't",
  "didn't",
  "can't",
  "won't",
  "i'm",
  "you're",
  "it's",
  "that's",
  "know",
  "want",
  "get",
  "got",
  "go",
  "going",
  "gonna",
  "come",
  "see",
  "say",
  "said",
  "tell",
  "think",
  "mean",
  "make",
  "let",
  "right",
  "yeah",
  "okay",
  "well",
  "now",
  "here",
  "about",
  "too",
  "very",
  "one",
  "some",
  "any",
  "more",
  "can",
  "will",
  "would",
  "could",
  "should",
]);
/** How many words in a row make an echo. Four can happen by chance; five is a phrase handed back. */
const ECHO_WORDS = 5;
/**
 * How many of those carry meaning. Two let stock phrases through ("the side of her face", "the
 * rest of the way"); three is the writer's own description handed back.
 */
const ECHO_MEANING_WORDS = 3;

interface Word {
  key: string;
  start: number;
  end: number;
}

/**
 * The words of a text, each reduced so a change of person or a verb ending doesn't hide an echo:
 * "I set my keys down" and "you set your keys down" read the same, as do "walk" and "walks".
 */
function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  for (const match of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)) {
    let key = match[0].replace(/’/g, "'").toLocaleLowerCase();
    if (PRONOUNS.has(key)) key = "•";
    else {
      key = key.replace(/'s$/, "");
      if (key.length > 3 && key.endsWith("s") && !key.endsWith("ss")) key = key.slice(0, -1);
    }
    const start = match.index ?? 0;
    words.push({ key, start, end: start + match[0].length });
  }
  return words;
}

const carriesMeaning = (key: string) => key !== "•" && key.length > 2 && !FUNCTION_WORDS.has(key);

/**
 * Stretches of the reply that repeat five or more words in a row from the writer's last turn, with
 * at least three words that carry meaning (so "I don't know what you" by chance is not an echo).
 */
export function findEchoMatches(text: string, previousTurn: string | null | undefined): IssueMatch[] {
  const turn = wordsOf((previousTurn ?? "").replace(/<[^<>]{0,2000}>/g, " "));
  if (!text || turn.length < ECHO_WORDS) return [];
  const seen = new Set<string>();
  for (let index = 0; index + ECHO_WORDS <= turn.length; index += 1) {
    seen.add(
      turn
        .slice(index, index + ECHO_WORDS)
        .map((word) => word.key)
        .join(" "),
    );
  }
  const reply = wordsOf(text);
  const matches: IssueMatch[] = [];
  let index = 0;
  while (index + ECHO_WORDS <= reply.length) {
    const at = (from: number) =>
      reply
        .slice(from, from + ECHO_WORDS)
        .map((word) => word.key)
        .join(" ");
    if (!seen.has(at(index))) {
      index += 1;
      continue;
    }
    let last = index;
    while (last + 1 + ECHO_WORDS <= reply.length && seen.has(at(last + 1))) last += 1;
    const run = reply.slice(index, last + ECHO_WORDS);
    if (run.filter((word) => carriesMeaning(word.key)).length >= ECHO_MEANING_WORDS) {
      const start = run[0]!.start;
      const end = run[run.length - 1]!.end;
      matches.push({ start, end, issue: { kind: "noEcho", text: plainBlanks(text.slice(start, end)) } });
    }
    index = last + ECHO_WORDS;
  }
  return matches;
}
