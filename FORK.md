# Jules' Marinara fork

Personal fork of [Pasta-Devs/Marinara-Engine](https://github.com/Pasta-Devs/Marinara-Engine), focused on Roleplay mode.
Upstream changes come in through GitHub's **Sync fork** button. This file lists what the fork adds and every
upstream file it touches, so conflicts after a sync are quick to find.

## Changes

### 2026-10-13

- **Edit & resend.** While editing your newest message in a Roleplay chat, a blue send button next to Save keeps the
  edit and gets a fresh reply in one tap. The old reply stays as a swipe. With no reply yet, it retries like an empty
  Send. Only the newest user turn offers it, so later turns are never left built on old wording.
  In a group chat set to manual reply order with no reply yet, it saves the edit and lets you pick the speaker,
  the same as an empty Send.
- **New lorebook entries match whole words by default**, so a key like "ass" no longer fires inside "class".
  Imports and the per-entry toggle still decide for themselves. Existing entries are unchanged; use the lorebook's
  batch edit to switch them. Whole words means a key like "kiss" no longer catches "kissed", so add the forms
  you want as extra keys.
- **Re-roll works for custom choice agents.** The choice bar remembers which agent made its choices, so Re-roll
  reruns that agent (for example Scene Spark) instead of only the official CYOA Choices agent.
- **Spark button.** When a Roleplay chat has an active custom agent whose result type is Interactive Choices
  (Scene Spark), a 💡 **Spark** button appears above the message box. It runs that agent right now, skipping its
  keyword, cadence and Decision-model gates. It also works on a chat with no story yet, where Scene Spark offers
  opening scenes. Choices from any choice agent now reach the choice bar, not only the official CYOA agent's.
  On a chat with no messages the choices live until the page reloads, since there is no message to store them on.
- **Update a preset in place.** Importing a preset you already have asks whether to update it or add a copy.
  Updating keeps the preset's id, so every chat using it stays on it, and keeps its generation parameters and the
  toggle picks you had made for variables the new version still has. Sections, groups and choice blocks are
  replaced. A file exported from here remembers which preset it came from, so re-importing it updates that one
  however it has been renamed since. Failing that the name decides, ignoring the version number in it, so
  "FF 5.4.8 Jules Custom" is updated by "FF 5.4.9 Jules Custom" rather than sitting beside it. Two presets that
  both match means no obvious target, so that always adds a copy.
- **Preset regex packs.** A preset export now carries the regex scripts assigned to that preset alone, so one file
  installs both. Updating a preset replaces its pack instead of leaving old copies behind. Scripts that are global,
  or shared with another preset, are never touched. Imported scripts accept this fork's shape and SillyTavern's;
  unsafe patterns are skipped the same way Marinara skips them elsewhere.
- **Reference board.** A roleplay chat gets a board of pinned reference pictures with captions.
  Pins marked "in scene" are sent to the AI with every reply, so an outfit or a room stays the same
  instead of drifting. **This chat** pins belong to one roleplay; **Always on** pins belong to the
  persona and follow them into every chat (hair, jewellery, a wedding ring). A strip above the
  message box shows what the AI is currently seeing, with a Board button to open the full board.
  Pins and lorebook reference images share one image budget per reply, so a board cannot crowd out
  lore. A board holds at most 60 pins. Pin pictures reuse the lorebook reference-image store, so
  they share its size and type limits, its validated paths and its serving route.
  The board's table registers itself the way capability packages register theirs, so it needs no
  storage-format bump and stock Marinara simply ignores the file.
- **Director's chair.** A 🎬 **Director** button above the message box opens an off-the-record chat
  with the chat's own model. It sees the same scene the writer model does, so you can say
  "that felt out of character" and work out what should happen instead. Nothing said there enters
  the roleplay. As you talk it keeps a short **note**, and **Rewrite reply** regenerates the last
  reply with that note as its direction, keeping the original as a swipe. **Save for next** puts the
  note in the composer as a `/guided` command instead, so it steers your next reply. The
  conversation is kept per chat while the app is open.

### Bug pass after the first build

- Deleting a chat or a persona now clears its board and the pictures with it. The board is
  registered storage, so Marinara's own delete cascade does not reach it.
- **Rewrite reply** only offers itself while the newest message is the reply. With a message of
  yours after it, rewriting an older reply would strand everything written since, so only
  **Save for next** is available there.
- **Save for next** refuses to overwrite a message you have already started typing.
- The Director reads only the tail of a chat instead of loading every message on each turn.

### What the Director reads

Checked after the first build, because "it can see the cards and the scene" was only half true.
It now gets five things, each left out when the chat has nothing to put in it:

- **The character cards** in the scene (name, description, personality), up to six.
- **Your own character** — the chat's persona or persona card, which it was missing entirely,
  so "would she really say that" has something to answer from.
- **The lore in play**: the chat's own lorebooks plus its characters' and its persona's, scanned
  against the same recent messages the Director is reading, under the chat's lorebook token
  budget. Constant entries come through, lorebooks you excluded for this chat do not, and at most
  twelve entries go so lore cannot crowd out the scene. A lorebook that fails to load is logged
  and skipped rather than failing the turn.
- **The story so far**: the chat's running Roleplay summary, so it knows what happened before the
  tail it can read.
- **The recent scene**: the last ten messages, with system, hidden and command-only messages
  dropped. Your turns read as the writer's, narration and replies read as the story.

Markup is stripped and every part is length-capped before it is sent.

### 2026-10-14

- **Rain stops dropping frames.** Two things in the draw loop, both in the engine rather than in
  any theme. Every raindrop used to cost its own path and its own stroke, so a thunderstorm spent
  120 driver calls a frame on a field of two-pixel lines; drops now share a path with the others of
  roughly their width and alpha, which bounds the strokes at fifteen however hard it rains, and the
  rounding is finer than the eye follows on a falling line. Separately, the test for which
  particles drift sideways built a fresh array for every particle on every frame, around seven
  thousand throwaway arrays a second in a storm, all of it work for the garbage collector; it is a
  Set now. Both apply to every weather, not only rain, and neither changes what you see.
  This does not touch whatever a theme's own blur and glow cost on top.

- **The relationship tracker.** A bond between your persona and one character in one roleplay,
  and the point of it is that bonds are not all the same shape. Each kind tracks its own two
  things, so a sister is never scored on "wanting" and a friend is never scored like a love
  interest: romantic tracks wanting and patience, family tracks closeness and friction, a rival
  tracks respect and hostility, an ex tracks unfinished business and bitterness.
  Boyfriend and husband are not kinds, they are rungs: a romance carries a ladder from talking
  through dating, together, living together, engaged and married, and no other kind has one.
  Changing a romance into a friendship drops the rung rather than hiding it, and changing back
  starts at the bottom instead of quietly restoring what it used to be.
  Where everything stands is sent with every reply as a short note placed next to the newest turn,
  late in the prompt on purpose, since a relationship is what a model most often contradicts after
  twenty messages. Meters go as words rather than numbers, because a model reads "patience almost
  gone" better than it reads 34. A chat that never opens the tracker sends nothing.
  Marinara's own Relationship Tracker is a downloadable agent that lives in Marinara-Agents, so it
  is untouched; this is the fork's own, Engine-side.
- **The Director's chair and Scene Spark got their interfaces fixed.** In the Director the note is
  the thing you act on, so it no longer scrolls away inside the conversation: it is pinned above
  the two buttons, and it is editable, because the model's wording is a starting point rather than
  a verdict. The composer grows to a few lines instead of being a single-line box. An empty panel
  leads with the four openers rather than a strip of chips under nothing. There is a way to start
  over, and when **Rewrite reply** is unavailable it now says why instead of just sitting greyed
  out. In Scene Spark the control row was 9px type in 22px-tall buttons; it is readable type in
  real tap targets now, the choices themselves are a size up, and the labels no longer run a
  continuous accent animation, which four choices were doing at once on every turn.

### Bug pass over the tracker and the new interfaces

- **The bonds note was reaching the model twice.** It was pushed onto the shared message list and
  again onto the per-responder list, which is built from that same list, so every roleplay prompt
  carried it twice. Only the per-responder push remains, which is also the right place: it runs
  after macros resolve and lands once per responder in a group chat.
- **Editing a field no longer saves on every keystroke.** The tracker's names, notes and
  sliders each called the server from `onChange`, which meant one request per
  character typed and one per step of a dragged slider. Besides the traffic, the replies arrive out
  of order and could overwrite the box mid-word. Fields now save a moment after you stop, a pending
  edit always beats what comes back from the server, and closing a panel mid-edit saves rather than
  loses what was typed.
- **The tracker can follow someone who is not a card.** The add row used to disappear once every
  card in the chat was tracked, so a neighbour, a boss or the man at the door could never be
  tracked at all. There is a "someone else" option now, and the row no longer hides itself.

### The tracker fills itself in

- **An agent can now move the tracker.** Storage, the panel and the prompt note shipped first,
  which left the numbers to be dragged by hand; this is the half that watches the scene. A custom
  agent set to the **Relationship Tracker Update (Fork)** result returns where it thinks each bond
  now stands, and what that is allowed to do to what is already stored is decided in
  `fork-bond-updates.ts` rather than trusted:
  - A meter moves at most 20 in one reply. One sharp line will otherwise send patience from 80 to
    5, and a tracker that teleports contradicts itself and then feeds the contradiction back into
    the prompt. A real collapse still arrives over a few turns, which is how long it takes in the
    writing anyway.
  - A romance moves at most one rung. Nobody goes from talking to married in one reply.
  - A bond it does not name is left alone, and a field it leaves out never resets anything: no
    kind in the update means the kind stays, so a romance is never quietly demoted to "knows each
    other". A kind it invents is ignored rather than normalised into something it did not mean.
  - A name it does not recognise becomes a new bond rather than overwriting the nearest one, and
    starts at the middle on both meters, because a first impression is not a measurement.
  - Naming the same person twice in one reading applies once.
    It runs on a normal reply and on a re-roll, and it needs the agent to hold **Edit trackers**.
    Nothing happens without such an agent, so the tracker still works entirely by hand if you prefer
    that. The panel re-reads the bonds whenever you open it, so what an agent moved is there.

### Back on track

A review of everything built so far, after the theme detour.

- **The closet is gone.** The reference board already does that job: pin a picture, set it to
  "Currently wearing" and caption it ("her black slip dress, hair down"), and it rides along with
  every reply. Anyone who used the closet keeps its old table file and pictures on disk; nothing
  reads them any more.
- **Board captions now reach the model as words too**, under "Pinned for reference in this scene",
  so a provider that drops images still knows what she has on. A pin with no caption sends only
  its picture.
- **A board caption saves while you type**, a moment after you stop, and when the board closes. It
  used to save only when you tapped out of the box.
- **A branch keeps the board and the tracker.** Branching a roleplay used to start the new branch
  with an empty board and no relationships. It now gets its own copy of both, pictures included,
  so deleting a pin in one branch never takes it from the other.
- **Deleting a chat with all its branches clears their boards and bonds.** Only a single-chat
  delete did before, so the group delete left pictures on disk.
- **The Director reads the reply you are talking about.** Every message it saw was cut to its
  first 600 characters, so "the ending felt off" was a question about text it never saw. The
  newest reply and the turn it answered are now read whole, older messages get 1200 characters,
  and character cards get 4000 per field instead of 1200.
- **The Director knows where the relationships stand and what is pinned**, the same note the
  writer model gets, so it judges a reply against the same picture of things.
- **The Director's prompt shows in debug mode**, like every other model route.
- **Save for next** only writes into this chat's message box.
- **The romance ladder is tappable.** Each rung was an 8px-tall button; the bar is still thin but
  the button around it is a full tap target.
- **"Unfinished business"** reads as that in the prompt, not "unfinished high".
- **The tracker agent can see the tracker.** It was never shown where the bonds stood, so it
  guessed every number fresh each turn and only the 20-point cap slowed the drift. It now gets a
  `<current_relationships>` block with each bond's name, kind, rung, meters and note, and is told
  to report a change from there using the same names. Only that agent sees it.
- **One tap to switch it on.** The tracker panel has a **Keep this updated automatically**
  button. It makes the Relationship Tracker (Fork) agent if there is none yet, with its prompt,
  its result type, the **Edit trackers** permission and the cards and persona as context, and
  switches it on for this chat. Once it is on, the panel says so instead. Nothing to paste.

### Weather that matches the scene

- **Drizzle, rain, heavy rain and thunderstorms each look different.** Drizzle is fine, short and
  faint; rain is what it was; heavy rain is dense, fast and slanted; a thunderstorm is heavy rain
  with the lightning. Fast drops fade in over a few frames instead of sixty, which is why a
  downpour used to look half there: a drop crossed the screen before it finished fading in.
- **Light snow, snow, heavy snow and blizzards.** Light snow is a few small slow flakes, heavy
  snow is thick, and a blizzard blows in sideways from the left edge as well as the top, so the
  bottom of a tall screen gets snow too.
- **Wind is its own effect.** "Windy" draws faint streaks of moving air with a few leaves, and
  wind with rain or snow adds the streaks on top instead of replacing the weather.
- **The wrong picks are gone.** "Cold rain" showed snow, "windy and rainy" showed leaves and no
  rain, "drizzle" and "showers" showed nothing, "dust storm" would have read as a rainstorm, and
  "flash flood" matched "ash". Precipitation is decided first now and words match whole.
- **Seasons.** The scene's date sets a quiet seasonal layer: a few petals in spring, drifting
  golden motes in summer, orange and red leaves in autumn, and a few flakes in winter when nothing
  else is falling. A season named in the weather or the date wins ("late autumn"); otherwise the
  month decides, northern hemisphere. "Fall" only counts in the date, since a weather line says
  "snowfall". A season never adds to a storm, and it shows even when no weather is tracked.
- Particle movement lives in one shared function now, used by both the worker and the
  main-thread fallback, so the two can no longer drift apart.

### Fix this part, and the slop highlighter

- **Fix this part.** Select some of a reply and a **Fix this part** button appears under the
  selection, stacked below Marinara's own **Add to lorebook**. It opens on the passage you picked,
  with four quick asks (less cliché, more in character, shorter, show don't tell) and a box for
  your own. **Rewrite this part** sends the whole reply to the chat's own model with only that
  passage marked, and the model is told to change nothing else, match the point of view, tense,
  voice and formatting either side of it, keep about the same length, and never speak or act for
  your character unless the original did. The rewrite is shown next to the original; **Use it**
  splices it in through the normal message edit, **Try again** asks for another. Nothing is saved
  until you say so, and if the reply changed while you were deciding, it refuses rather than
  splicing into the wrong place.
- **The passage is found in the reply as stored, not as shown.** The screen shows rendered
  markdown, so a picked passage has no asterisks and may have curly quotes where the stored text
  has straight ones; both are reduced the same way and matched back. Bold or italics that open or
  close at the edge of the passage come with it when that keeps them paired, so a fix never leaves
  a stray asterisk. A passage the stored text does not contain at all (a display-only regex
  rewrote it) is refused with a message rather than guessed.
- **The slop highlighter.** Phrases from your slop list get a soft orange wash and a wavy
  underline in every reply. They are drawn by the browser over the text, so the message itself is
  never changed and copying it copies plain text. **Tap a marked phrase** and Fix this part opens
  on its whole sentence. The list starts with fifty-odd of the usual offenders (a shiver down her
  spine, barely above a whisper, the air was thick with, ministrations...) and is yours to edit
  from the **Slop** button above the message box, one phrase per line, with a switch to turn the
  marks off and a reset back to the starter list. Every rewrite is told to avoid the whole list.
  The list is a browser preference, kept in its own small store rather than in Marinara's
  settings. Marks need a browser with the CSS Custom Highlight API (current Chrome, Safari and
  Firefox); without it there are simply no marks.
- **Fix this part and the Director use the same model the story does**, resolved in one shared
  helper, and Fix this part logs its prompt in debug mode.

### The tidy row and the tracker cards

- **One row above the message box.** The in-scene strip, Board, People, Director, Spark, Push story,
  Encounter and Slop used to stack in two or three rows. They are now pills in one row that scrolls
  sideways when it runs out of width. The pictures the AI is seeing ride on the **Board** pill as a
  little stack of up to three, so they no longer need a row of their own, and Slop is an icon at the
  end. Icons take the theme's accent colour, so the row turns sapphire under Sapphire Nocturne.
- **"Add to lorebook" can be switched off.** The Slop panel has a switch for it. With it off, a
  selection offers only **Fix this part**, which moves up into its place.
- **Tracker cards (Option A).** A present character is a card now instead of a cramped two-column
  table: a portrait ring, the mood as a pill, the thought as a bubble, then labelled **Wearing** and
  **Looks** rows that wrap instead of cutting off, then the stats as bars with a word beside the
  number ("wary 45"). Cards take the full width of the panel. Everything is still tap to edit. The
  add, delete, hide and lock modes switch back to Marinara's own card, which carries every control
  for them.
- **Persona stats are rings with a word under each** ("steady", "low"), whatever the stat display
  setting says, since that is what Option A showed.

### The relationship tracker, Pura-style

The tracker is rebuilt as a dating sim told in words, after Pura's Relationship Tracker, and the two
meters per bond are gone.

- **A love interest follows Pura's route.** A rung on the warm ladder (Stranger, Noticed,
  Acquaintance, Familiar, Friendly, Close, Confidant, Intimate, Devoted), the cold one (Wary, Guarded,
  Resentful, Hostile, Nemesis) or a tangled state (Complicated, Codependent, Estranged, Rivals,
  Frenemies, Unrequited, Forbidden). Then a route (🌱 Slow Burn, 🩹 Second Chance...), a condition
  (💛 SHIFTING, ⚡ VOLATILE...), a drift (🌅 WARMING, 🍂 COOLING...), and heart, trust, wants, guard,
  likes, dislikes, tell, unsaid, memory, date idea, what moved them, and what would move them next.
- **Status is separate from feelings.** Talking, dating, together, living together, engaged and
  married stay as their own row of pills, so a husband can still be Guarded and cooling.
- **Every other kind has its own ladder and fields** in the same card style. Family: Estranged to
  Close, with role, old wound, what they expect of you and how they protect you. Friend:
  Acquaintance to Ride-or-die, with the vibe, an inside joke, favours owed and a hangout idea.
  Rival: Annoyance to Nemesis, or across to Grudging respect, with what they respect, the grudge,
  what they want to beat you at and the weakness they have spotted. Ex: Bitter to Rekindling, with
  why it ended, what still pulls and what still hurts. Nobody but a love interest is asked for a
  date idea.
- **The cards** take the theme's accent: a portrait ring, a header with the rung, condition and
  drift, a route banner, route progress pills (the rung below, the current one, the locked one
  above), four colour-coded mini cards, then the rest of the fields. Every field is editable and
  saves a moment after you stop typing.
- **Moments.** Each time a bond moves a rung or a status, by the agent or by hand, it is kept on
  that person's card as "Close → Confidant" with what happened (the scene's turn, or a line you
  write). Branches keep the moments so far; deleting a chat or a bond clears them.
- **The agent moves things carefully.** One rung per scene on the same ladder. Onto another ladder
  it lands on that ladder's first rung, so falling out with someone Devoted makes them Wary, not a
  Nemesis overnight; a tangled state can be named directly. A status moves one step. When a rung
  rises the drift becomes 💗 HEART EVENT and when it falls 🥀 FALLING OUT, whatever the agent said.
  A field it leaves out or sends empty is never cleared, a field the kind does not have is
  dropped, and a made-up kind, rung or condition is ignored.
- **The agent always gets today's format.** The full spec (every ladder, field, condition and drift)
  is built on the server from one shared list and sent with every run, so an agent made by the first
  version answers in the new shape too. Its old prompt is also replaced the next time the People
  panel opens.
- **What the writer is told** is words only: each person's kind, status, route, rung, condition and
  drift, then the fields that matter for writing them. The keepsake memory, the date idea and the
  scene's turn stay on the card.
- **Old bonds keep their note**, which becomes the heart of the card. Their two numbers are no longer
  used.

### Fix this part as a sheet, Slop chips, a polaroid board, and Pin from chat

- **Fix this part opens as a sheet from the bottom** instead of a full screen, so the reply stays in
  view above it. The passage you picked glows in place in the reply (theme accent, drawn by the
  browser over the text, so the message is untouched), and the reply scrolls up so it sits above
  the sheet. Once there is a rewrite, a **Before / After** toggle shows the original or the new
  version in the same spot. The quick asks are a sideways-scrolling row of chips that light up
  when picked. Escape or the × closes it.
- **The Slop list is chips.** Each phrase is a chip with its own ×, there is an add box at the
  top, and a line says how many phrases from the list are in the newest reply. Those phrases' chips
  glow orange, so you can see what the model is actually leaning on. The switches for the
  highlighter and "Add to lorebook" stay at the top.
- **The reference board is polaroids**: a cream frame, a square photo, the caption written under it
  in italic serif, a strip of tape in the theme colour on pins that are in scene, and a slight tilt
  either way. Pins that are not in scene fade. A **sort** menu offers my order, in scene first, by
  category and newest first. In "my order", the grip handle on each polaroid drags it to a new
  place with a finger or a mouse, and moves it with the arrow keys too. The dragged order stays on
  screen until every save lands.
- **Pin from chat.** Open any picture in a Roleplay chat (an illustration, a selfie, an attachment)
  and a **Board** button beside Marinara's own pin and download buttons puts it on that roleplay's
  reference board. It shares the board's size and type limits, and says so if a picture is refused.

### The weather panel and weather sounds

A **Weather** pill in the row above the message box opens a panel for the roleplay's weather. Its
choices are remembered per chat in the browser; the sound switches are one preference for all chats.

- **Follow the story or pick it yourself**: clear, drizzle, rain, downpour, thunderstorm, snow,
  blizzard, fog, windy, autumn leaves, petals, aurora, embers or a sandstorm. A pick is the line the
  tracker would have written, so it draws exactly like story weather. The **time of day** can follow
  the story or be set to dawn, day, dusk or night.
- **Sliders** for amount, speed, size, opacity and brightness, and a colour **tint** laid softly over
  the scene. Amount scales every layer but never switches one off. Opacity, brightness and tint are
  applied by the browser to the canvas, so they cost no drawing. The sliders save when you let go,
  since a weather canvas can only be handed to its background worker once and each change makes a
  new one.
- **Sky**: a starry night with the odd shooting star (two of them, each waiting a while between
  crossings), aurora ribbons over any weather, and the sun and moon following the hour, hidden, or
  placed by hand.
- **Weather sounds**, made in the browser with no audio files: rain whose loudness follows drizzle
  through downpour, wind for windy weather, snow and sand, thunder now and then in a storm, and a
  fireplace crackle for embers or whenever its own switch is on. Everything fades rather than
  switching, there is a volume slider, and sound pauses while the tab is hidden. Browsers keep audio
  silent until the page is touched, so it starts with your first tap.

### LinkAPI fixes, and regexes that wait for a reply to finish

Tested against LinkAPI itself with small requests. What it does with Gemini 3.5 Flash through its
OpenAI-compatible endpoint: streaming works and thinking stays hidden, but the thinking counts
against Max Tokens, and neither `reasoning_effort: low`, `thinkingBudget` nor the model-name
suffixes turn it down (only "minimal" switches it off). A 300-token budget came back as about 287
tokens of thinking and a reply cut off mid-sentence.

- **A reply cut short by thinking says so.** When a reply stops at the output limit and hidden
  thinking used most of it, a warning names the numbers ("287 of its 296 output tokens thinking")
  and says to raise Max Tokens or turn reasoning down. Marinara already explained a reply that came
  back empty; this is the one that came back short.
- **A leaked plan goes to the thinking box.** FF5 asks the model to think through "Task 0" to
  "Task 10" before writing, and Gemini sometimes writes that plan into the reply. When a reply opens
  with Task 0 (or Task 1), the plan up to the first blank line after its last task heading is
  lifted into the thinking box and the reply starts at the prose. It is narrow on purpose: a plan
  in the middle of a reply, prose that mentions a task, or a reply that would be left empty is left
  alone.
- **Blocked replies are named as blocked** (content filter, safety, prohibited content and the
  like), with what to try next, instead of "returned an empty response".
- **Try again** gave way to Marinara 2.5.1's own **Failed · Retry** line under your message. It
  shows only when your message is the newest one, so a failed swipe or regenerate is tried again
  with another swipe.
- **A backup model** was already in Marinara: Connections, then Defaults and fallbacks, then a
  **Fallback** for Main. When the main connection fails before writing anything (LinkAPI busy, a
  model with no channel), the fallback connection takes the turn. A second LinkAPI connection with
  another model works as the fallback.
- **Regexes can wait until the reply is finished.** A regex script has a **Wait until the reply is
  finished** checkbox in its editor. While a reply streams in, those scripts are skipped, so a check
  for something that only comes at the end (like a "this reply was cut off" warning) no longer
  flashes on every half-written reply. Saved per script in the browser, so the regex table itself is
  unchanged.

### The Director's chair, dressed for the set

- **Prettier bubbles.** Your lines are rounded bubbles in a soft theme-accent gradient; the
  Director's answers sit beside a little clapperboard avatar, and both keep their line breaks.
- **The note is a film slate**: a striped clapper bar across the top, then a dark board with the
  direction chalked on in a typewriter face, "Take 2" counting the Director's answers, and
  **Rewrite reply** and **Save for next** underneath. The slate grows with the note.

### Bug pass over everything

A full review of every fork feature, with a test for each fix that has logic in it.

- **Swiping a reply no longer stacks relationship moves.** Each reply's tracker run is remembered,
  and a swipe or re-roll of that reply takes it back before stepping again, along with its moments.
  Three swipes of one reply move a bond one rung, not three. A value is only put back while it still
  holds what that run left, so a later reply or a change made by hand is never undone.
- **Leaving a tangled state lands where it is named.** A marriage that went "Complicated" and then
  back to "Devoted" no longer drops to Stranger.
- **Old bonds keep their place.** A bond from the first version takes its rung from its old stage
  (a husband reopens Devoted, not Stranger) or from its old closeness meter, and that rung is written
  down on its first edit, so a status change does not move it.
- **The agent's words are read without caring about case** ("Love", "MARRIED"), and people who are
  not cards keep separate ids even when their names are in Japanese or Cyrillic.
- **Generation no longer depends on startup order.** The fork's tables are registered when storage
  opens rather than in app startup, so nothing that opens storage can fail with "Unsupported table".
- **Updating a preset keeps scripts you wrote for it.** Only scripts with the same name as one in the
  new file's pack are replaced, and a file with no pack leaves the preset's scripts alone.
- **Wait until the reply is finished** works in Conversation mode too.
- **Stars and fireflies are drawn at all.** They were born with no opacity, and the renderer skips
  anything invisible, so the night sky and the Stars switch only ever showed the shooting stars.
- **The weather no longer falls back to the slower renderer** after tapping a chip that is already
  picked: the drawing and its canvas now follow one key. Tint, opacity and brightness no longer
  rebuild the canvas at all.
- **Weather sounds**: crackles and thunder no longer pile up into one loud pop when audio wakes, the
  sound keeps playing when the weather canvas appears or goes, and a key press or a lifted finger
  wakes it as well as a touch.
- **Fix this part** edits the copy you picked when the same words appear twice, keeps its markers on
  a very long reply, closes with the phone's back button, and ignores Escape meant for typing or for
  a dialog on top. Slop phrases typed with a phone's curly apostrophe now match.
- **The board**: Newest goes by when a pin was added, quick arrow-key moves build on each other, and a
  second drag before the first save lands is no longer snapped back.
- **Re-roll after Scene Spark on a new chat** asks Spark again, not the official choice agent.
- **The Director** skips messages you hid from the AI, and a failed model call is logged and answered with
  a clear error. **Pin from chat** says plainly when it could not read a picture.
- Smaller: the moments list shows status names, the bond ring has a plain-colour fallback, tracker
  card rows keep their own keys.

### UI pass, and the prompts checked end to end

Every fork panel was walked through at phone width with a navy theme, and every feature that talks
to a model was traced from its prompt to what is done with the answer.

- **Every model feature has a working prompt**: the relationship tracker agent, the Director and Fix
  this part each carry their own, and what comes back is read and applied. Scene Spark is the one
  that needs an agent you make yourself; the Spark button appears once an active custom agent gives
  Interactive Choices.
- **The relationship and board note goes before a preset's assistant prefill**, so the prefill stays
  the last turn. Pushed after it, the model started a fresh reply and the prefill was glued on front.
- **A swipe is told where things stood before the reply it replaces**, both the writer and the
  tracker agent. Before, the agent saw the old swipe's move, reported no change, and the undo then
  took the move away with nothing put back.
- **The Director sees its current note**, so a note you edited by hand is kept rather than
  overwritten by its next answer, and an answer with only a note shows the note, not raw JSON.
- **A save that fails says so.** Captions, categories, in-scene, bond fields and moments used to
  snap back silently.
- **Confirm before** resetting the slop list, starting the Director over, or removing a moment you
  wrote up.
- **The People and Director panels use the whole phone screen** instead of a small inner window.
- **Theme colours**: on/off settings are pill switches, the Director's slate takes the theme's tint,
  an armed Push story lights up in the accent, Scene Spark's choice chips are readable, the board's
  delete icon uses the theme's destructive colour, and Edit & resend uses the accent.
- **Fits a phone**: route-bar rung names wrap instead of cutting off, the board's tabs and Pin button
  stay on one line, tap targets are at least 40px, and no text is under 11px.
- **Small things**: the pill row fades at its edge so more pills look swipeable, a person you add opens
  and scrolls into view, tapping another mark no longer throws away a rewrite waiting to be used,
  tracker cards no longer make the list jump, and Fix this part respects reduced motion and the
  app's safe-area inset.
- **Two upstream regressions updated** for earlier fork changes: the agent result list now ends with
  the tracker's result, and the weather repaint test knows the field is built by one shared helper.

### Your feedback, built: smaller, linked up, and between the characters

- **Smaller everywhere**: the pill row's buttons and icons are smaller with less gap, panel rows are
  tighter, and the long explanations moved behind a ? like the rest of Marinara. Text fields keep
  their size on a phone (`styles/fork.css`) instead of jumping to 16px.
- **Scene Spark can be put away**: choices are compact cards that open with a chevron, and a ✕ puts
  them away for good (Re-roll still gets new ones).
- **The weather panel and the world state are one weather**: the panel shows what the story says
  now, its chips write the world state, and "Keep it this way" locks the weather and time so the
  tracker leaves them alone. The tracker's weather tile opens the panel.
- **Theme effect switches**: a theme can name its effects in CSS comments
  (`/* @fork-effect id | label | roleplay|everywhere | on|off */`); the weather panel lists them as
  switches and `<html data-fork-fx-off>` turns the ones you switch off off.
- **The board knows who wears what**: a wearing pin says who (you, a character, or nobody in the
  scene), which slot (full outfit, top, shoes, hair, makeup, nails, bag…) and whether the picture is
  on a model or just the clothes. A new outfit takes the old one out of the scene; shoes replace
  shoes. Describe it writes the caption from the picture.
- **A message that mentions a pin sends its picture** with that reply ("the blue sundress she
  likes"), replacing what it conflicts with for that reply only. The model is told to keep each
  person's own body and only take the clothes from a picture.
- **Outfits follow the board**: changing who wears what updates the tracker's outfit line, and when
  the tracker's outfit changes the app asks whether to take the pin out of the scene.
- **The persona card**: who you are today, what you are wearing (from the board), where you are,
  who you are closest to, your stats as rings with a word, and what you are holding. Each line opens
  where it comes from. It is in the Tracker Panel and the phone's Player & Tracker popup, with an
  Edit stats button for Marinara's own editor.
- **Between the characters**: People keeps how two characters stand with each other: a kind, a rung
  on its ladder, and a line for each side. The tracker agent reports these too, one rung per scene;
  swipes undo them; the writer and the Director read them.
- **Relationships in the tracker**: a compact list of bonds and pairs in the Tracker Panel and the
  Player & Tracker popup, in place of the downloadable Relationship Tracker. People shows a banner to
  switch that one off when it is still on.

### Final check

- **Fixed after review**: a caption with a small word in it ("dress with lace") is found when typed
  out; a chat outfit covers your always-on persona-board outfit, so the model is never told two;
  undoing a pair's change of kind brings back its rung; a pair that changes kind takes the named
  rung; removing a pair that is gone says so; Relationships and Closest refresh after every reply;
  the tracker panel keeps Marinara's persona block when no persona is attached; love statuses show
  as words; outfit sync no longer overwrites one character with another or a stale list; putting
  choices away cannot bring them back; the weather tile button gets out of the way in lock mode;
  and the ? buttons and Open People are easier to tap.
- **Live tests with Opus 4.6, Opus 5.5 and Fable 5.1 through LinkAPI**: Describe it named the
  pieces and told a flat-lay from an outfit on a model, without describing anyone's body; a hair
  close-up now gets a hair-only caption (it used to list the jewelry and top in the shot too). A
  message mentioning the navy outfit sent its picture, and the replies used it on Kyli's own curvy
  build and the hair pin's curls.
- **`fork` is a reserved chat-metadata namespace** (`forkPersonaToday`), so a package cannot take it;
  the upstream check for this now passes.
- **Regressions**: 538 of 540 passed in the full run. The capability check failed on the metadata
  namespace and now passes. `ruleset-combat-director` passes its checks but sits about 23 seconds
  before exiting, the same on untouched upstream code, so it can hit the 30-second limit on a slow
  machine.

### The closet, what changed lately, and milestones

- **👗 Closet** (a third tab on the board): saved outfits that work in every chat. Save a look
  someone has on, save one pin from its editor, or start a new outfit from pictures. Tap **Wear** to
  put it on you or a character in this chat: its pieces join the chat's board in scene, the whole
  outfit first, and the board's usual rule takes out what they replace. Closet pieces are board pins
  in their own `outfit` scope with their own copies of the pictures, so deleting a chat never empties
  the closet and deleting an outfit never touches a chat wearing it. A piece keeps Describe it.
- **What changed lately**: each reply's tracker turn is read back, so the writer gets "What changed
  lately" (newest first, the last twelve replies) and the Relationships rows show "↑ Intimate · last
  reply" for a couple of replies after a move. People refreshes after every reply.
- **Milestones**: a step up a warm ladder, or a romance's next status, is a milestone. The Director
  is told about fresh ones and shows a chip ("💞 Theo reached Intimate. Ideas?") that asks it for a
  small beat that lets the story notice it, never forced.
- **Weather sounds**: the Sounds switch moved near the top of the weather panel, sounds swell in and
  fade out instead of stopping, and the help says a clear sky is quiet and an iPhone's silent switch
  mutes them. A browser test confirmed they play once the page is touched.

### Whole-engine bug sweep

Six read-only reviews (reply pipeline, saved data and imports, chat screen, panels and editors,
agents and trackers, security) were checked against the code; these were real and are fixed:

- **Replies through a proxy**: an error a gateway sends mid-stream (an error chunk that still has
  choices, or `finish_reason: "error"`) now fails the reply instead of saving a cut-off one as a
  success. Stop only calls KoboldCpp's abort endpoint on a local backend, without waiting on it.
- **Prefill**: macros in a preset's prefill (`{{char}}`) are resolved; Continue no longer sends the
  prefill again or writes it into the middle of the message.
- **Trackers**: an agent reply cut off at the token limit is retried instead of being repaired into
  a shortened "complete" list (which deleted characters and fields); `recentEvents` is text-only and
  capped at 20; Retry agents patches the map keys rather than rewriting all chat metadata; your
  locks, hidden fields and edits to untouched fields survive an agent update arriving.
- **Editors**: the regex editor saves before you leave it; preset option and section fields keep an
  edit made just before collapsing or closing; fast option edits no longer undo each other; a stale
  section reorder keeps sections it did not list instead of dropping them from the prompt.
- **Chat screen**: tapping a `<summary>` no longer toggles the message bar or opens the editor on a
  double tap; `<details open>` stays open; Enter during IME composition does not send; Send/Stop
  and quest objective controls have labels and touch-sized hit areas; tracker section buttons are
  bigger on touch; a message with damaged extra data still renders.
- **Imports**: updating a preset in place refuses a damaged file before touching anything and only
  removes the old rows once the new ones are written; a chat re-imported from another install no
  longer points messages at characters that do not exist; a SillyTavern card's lorebook keeps its
  depth, role, position, probability, groups, timed effects and recursion settings; a preset regex
  pattern that starts and ends with "/" round-trips intact.
- **Fork data**: closet pieces keep their scope (Describe it works on them); a closet save that fails
  part-way is rolled back and Wear checks the chat exists; deleting a character clears its bonds and
  pairs; deleting a reply takes back its relationship tracker run; a persona's board is cleared only
  after the persona delete succeeds.
- **New regressions**: `fork-stream-error`, `fork-st-book-extensions`, plus cases in
  `fork-bonds`, `fork-preset-update` and `fork-reference-board`.

Left as they are, with the reason:

- A regenerated swipe's trackers start from the previous swipe's row: upstream does this on purpose
  in two places (see the ruleset live-sheet comment); worth raising upstream rather than guessing.
- Character-scoped regex scripts run over the whole assembled prompt on a fresh send in a
  single-character chat; the fix changes how every prompt is targeted, so it belongs upstream.
- The client keeps the last quest when a patch sends an empty quest list: that guard stops other
  trackers wiping quests.
- Profile export leaves out the fork's tables (a full data-folder backup includes them); a branch
  copies relationships as they are now rather than as of the branch point; a preset's regex pack
  replaces a same-named script of yours that targets only that preset.

### Chapters and chapter memory

- **📖 Ch. pill** (in the row above the message box): shows the chapter you are in. Its sheet ends
  the chapter here, marks where an older chapter ends (split mode puts "✂ End a chapter here" under
  each message of the current chapter, so an old chat can be cut into chapters afterwards), or
  continues the last chapter (its recap is deleted and its messages go back into the history). A dot
  on the pill and a note in the sheet suggest ending a chapter after about 150 messages.
- **The recap** is written in a fixed shape: a title, What happened (about one sentence per three
  or four messages, never under about 200 words), Where people stand (told to agree with People),
  Open threads, Keep in mind, and Lines to remember. A chapter over 40 messages is noted in even
  slices of at most 40 (each part sees the notes on the part before), then merged, so its middle is
  not lost. It uses the chat summary's connection (Chat Settings →
  summary model, else the agents' default, else the chat's own), and a recap whose stream broke
  part-way is refused rather than saved. Recap calls stream, since LinkAPI drops a non-streamed
  request that runs past about 30 seconds. Recaps can be edited or rewritten; an edit, swipe or delete
  inside a finished chapter marks its recap "may be out of date" instead of rewriting it.
- **In the chat**: a finished chapter is one row ("Ch. 2 · The county fair · 112 msgs"). Tap it to
  read its recap and messages (indented under a thin line), tap again to fold it. "✦ Chapter 3 ✦"
  marks where the current chapter starts. Folded messages are not mounted, and a chapter whose
  messages are not loaded yet still shows its row and recap.
- **What the model gets**: the history starts at the current chapter's first message (like
  Marinara's "new start" marker; whichever is later wins). Every recap goes in the chat summary slot,
  oldest first, before the rolling summary, which then only covers the current chapter. With
  Advanced Memory on (it owns the summary slot) the recaps ride in the fork note instead. A swipe or
  continue inside a finished chapter counts only the chapters before it. Once the whole recaps pass
  about 3,000 tokens, the older ones (all but the two newest) are merged into one "Earlier" recap for
  the prompt, kept in chat metadata (`forkChaptersEarlier`); the original recaps stay saved, and an
  edit to a merged chapter drops the merge until the next chapter ends.
- **The Director** reads the recaps too and can offer a button: "End the chapter here" at a natural
  break, or "Skip to the next morning" (which puts a time-skip direction in the note) with "End this
  chapter first".
- **Branches** keep the chapters whose every message they copied, pointing at their own copies; a
  branch from inside a finished chapter keeps that chapter open. Deleting a chat deletes its chapters.
- **Storage**: one new registered table, `fork_chapters` (no storage-format bump). Regression:
  `fork-chapters`.

### The board beyond clothes

Places, things, people and vibes used to be a picture and a caption; now each is a card with its own
fields, its own way into the scene, and its own wording for the model.

- **Filter chips** sit above the grid: All, clothes, places, things, people, vibes, each with a count
  and disabled when empty. On the **places** shelf the polaroids group under their building with a
  room count ("Theo's apartment · 3 rooms"), and the place the story is standing in wears a
  "📍 here" badge. On the **things** shelf they group by whose they are ("Kyli's things",
  "Theo's things", "Shared / nobody"). Grouping and the badges are decided in
  `lib/fork/board-groups.ts` so they can be tested without a browser; a polaroid shows the pin's
  name when it has one, and falls back to its caption.
- **A badge tells you what is going on at a glance**: a thing's short status ("⛽ low"), ★ for
  important, "🎁 from Theo" when a feeling says it was a gift, and "has it" when the holder is
  someone other than the owner. A lost thing, or one left at a place, gets no "has it" badge.
- **The editor** shows fields by category. A **place** has a Building and a Room, an album with a
  look each for Day, Night and Rain (a new picture replaces that look's old one and deletes its file),
  and "Comes in when the story is here" on by default. A **thing** is one universal card with no
  per-kind fields: a name or nickname, whose it is, who has it (the persona, a card, at a place,
  lost, or nobody), what it is inside, a "Right now" line the story also updates, how people feel
  about it, the memories chapter recaps left on it, ★ Important, and "Comes in with whoever has it",
  off by default. A **person** has a name, a role and a link to a card. A **vibe** has a title, up to
  six palette colours, up to eight mood words, and whether it is for this chapter or the whole story
  (a chapter vibe remembers which chapter it was set in).
- **Holding**: a chat's thing pins whose holder is the persona appear in the persona card's Holding
  list, beside the inventory rows, through `useHeldThingNames`.
- Every field on a card saves through the pin's merged `details`, so clearing one field never
  disturbs the others, and text fields wait until you stop typing.
- After review: a person has a **Name** and a vibe a **Title**; "Link a card" lists only the cast,
  never the persona; a vibe colour is added once, when the colour picker closes; hand reordering
  works only on the **All** view, since a filtered drag renumbered just the visible pins; an album
  picture has its own small × with a confirm, so tapping a thumbnail never deletes it; the feeling
  and vibe-word boxes have placeholders and labels; a failed album upload is caught (the hook
  already says so); the tracker panel's persona card reads the held things again (it used a name it
  never declared, which broke the build).
- Regression: `fork-board-grouping`. The board's own strings live under `ui.chat.forkboard.*`.

### Light that follows the story, and seasons by place

- **Story light**: a soft wash of colour over the chat background (under the messages) in five
  phases from the story's time: dawn (5–8), day, golden hour (16–18), dusk (18–20) and night, which
  adds a warm lamp glow in the bottom corner. Words work when there is no clock ("golden hour",
  "sunset", "midnight"). It uses `mix-blend-mode: soft-light`, so the theme's own colours still
  lead, and fades over 20 seconds by opacity alone (no repaint while you scroll); with reduced motion
  it switches at once. No time recorded, no wash. Switch: "Light follows the story's time" under
  **Cozy touches** in the weather panel, per chat, on by default. Roleplay only. It never rebuilds
  the weather canvas when switched.
- **Seasons by place**: the weather canvas used to take the season from the month, northern
  hemisphere only. Now `POST /api/fork-weather/chats/:id/season` asks the chat summary's model once
  which season it is at the story's date and place (Sydney in December is summer, Singapore has
  none) and caches it in the chat (`forkSeason`, by place and month). A season named in the weather
  line still wins ("autumn rain"). The question rides in one user turn, since through LinkAPI a
  system turn was ignored; it is asked plainly first and streamed once if the gateway fails. If both
  fail, the month is used and nothing is cached, so it is asked again next time. Each season has
  its own switch under Cozy touches (spring petals, summer fireflies, autumn leaves, winter frost);
  seasonal particles were already halved when rain or snow is falling.
- Tested live with all three models: every answer the models gave was right; LinkAPI returned 502
  on some calls, which fell back as designed.
- Regressions: `fork-story-light`, `fork-season`.

### Swipe replies with your thumb

- Marinara already has **Intuitive swipe navigation** (Settings): a sideways swipe on the chat goes
  to the newest reply's next or previous version, past the end writes a new one ("reroll at the
  end"), and it is blocked while a reply streams, while you type, with text selected or over a
  button. The fork builds on it instead of adding a second gesture:
  - **"Swipe replies with your thumb"** under Cozy touches in the weather panel turns on both halves
    (navigation and reroll at the end) in one switch.
  - **The reply follows the thumb** (a third of the drag, at most 90px) and a counter above it says
    where it lands ("2/3", or "✦ new"), using the same rules as Marinara's swipe
    (`lib/fork/swipe-feel.ts`), so what it promises is what happens. It springs back on release.
    Android gives a short buzz when a new reply starts. Touch screens only; off while streaming.
  - **Long-press a sentence**: on a phone the long-pressed word grows to its whole sentence (once
    per press, so dragging the handles afterwards is left alone), and Fix this part's button opens
    on it. It reuses the slop highlighter's `sentenceAround`.
- Tested in the browser with real touch events: a left drag showed "✦ new" and wrote a second
  version; a right drag showed "1/2" and went back. Regression: `fork-swipe-feel`.

### Pocket Phone, part 1: your phone

- **A 📱 Phone pill** in the row above the message box. Pocket Phone is **off by default** per chat
  (Roleplay has no era, and a fantasy story has no phones): the first tap explains it and offers
  "Turn on for this chat". Settings live in chat metadata as `forkPhone`; "Turn the phone off for
  this chat" is in the phone's look screen. When off, nothing is sent to the model.
- **Your phone**: a thread per card character (newest conversation first, an unread dot, an unread
  count on the pill). Typing sends a text; it is stored with the story's time (from the world state)
  and the newest story message it followed, and shows in the chat as a small card after that
  message ("Kyli → Theo: …"), which opens the conversation. Your own texts can be deleted (with a
  confirm).
- **Skins** (approved in round 3): the pearly **slider** (pink pearl, midnight, mint, lilac; its
  keypad slides out while you type), the sticker **candybar** (sky, bubblegum, silver; QWERTY keys
  that really type into your text, or number keys, and silver with number keys is the classic) and the
  **smartphone** (blush, lilac, graphite; any board picture as wallpaper). **Bling** for any skin:
  rhinestone flowers on the frame, dot-matrix calls (used by calls in part 2) and the candybar's
  stickers. All CSS (`styles/fork-phone.css`), no images.
- **What the writer gets**: a phone block in the fork note with the last 8 texts in each thread with
  the persona (with their story times), the latest calls, and "these texts and calls really
  happened; the characters remember them".
- **Data**: two registered tables, `fork_phone_threads` (one per pair, sorted, so it is shared by
  both phones) and `fork_phone_messages` (sender, body, kind, story time, the reply it followed,
  `user` or `agent`, swipes). A deleted reply takes the AI's texts after it and leaves yours; a
  branch keeps the texts up to its branch point, tied to its own copies; deleting a chat deletes its
  phones.
- Regression: `fork-phone`.

### Pocket Phone, part 2: texting and calling on their own

- **A phone agent** runs after each story reply while the phone is on (one streamed model call on
  the chat's summary connection, so it can be a cheaper model; prompt and answer logged in debug).
  It reads the last 8 story messages, the world state (date, time, place, who is present), People
  and pairs, the persona's recent texts and calls, the characters' private threads, your unanswered
  texts, what is waiting in the queue and any call in progress. It answers in JSON: texts to you
  (`now`, or `later` after 1–3 replies), calls, lines in characters' threads with others (another
  card character or a side contact like "Mom"), unsent drafts, which phones the story left within
  reach (saved for peeking in part 3), and queued items to send early or drop (a time skip).
- **It is told silence is the usual answer**, and the code holds it to that whatever it says:
  **10 texts and calls a story day**, a **2-reply cooldown** for a character who texted unprompted
  (answering your text is always allowed), at most 2 texts per character, 4 thread lines and 2 drafts
  per reply, **one call at a time** (a second waits a reply). It is **skipped with no model call**
  while everyone with a phone is in the scene and nothing waits (no queued text, no call, none of your
  texts unanswered). A world state that does not track who is present never skips, and the agent is
  told to judge presence from the story.
- **Arriving**: "now" items come in after the reply; a toast says "📱 New text from Theo" with Open.
  Queued items arrive after their replies, or **after 3 minutes in the chat without typing**.
- **Calls**: a ringing card above the message box (Answer / Decline, the name in sparkly dot
  letters when that bling is on, a little buzz that stops with reduced motion). Answer opens the call
  screen with the caller's first line; you type, they answer line by line (one short model call per
  line). Hang up and the chat shows "📞 Theo · 2 min · the scarf", which opens the thread, where the
  call folds open into its transcript. Decline leaves "📞 Missed call from Theo", which the next run
  sees and may turn into a text. You can call any card character from their thread (they pick up);
  hanging up before anyone speaks leaves no card. The writer's phone block now has each recent call's
  last 6 lines.
- **Undo**: a swipe of a reply runs its phone agent again and takes back everything the earlier run
  did: its texts, thread lines and drafts, what it queued, what it delivered from the queue (which
  waits again), and a call it rang that was not answered. A deleted reply takes its AI texts, and
  what it queued is dropped on the next run. Turning the phone off drops what was waiting.
- **Private stays private**: characters' threads with others and drafts never show in the chat or on
  your phone and never count as unread; the writer is not told them (they wait for peeking).
- State lives in chat metadata: `forkPhoneQueue`, `forkPhoneRuns` (the last 20 replies with a run),
  `forkPhoneLog` (what reached you, for the cap and cooldown), `forkPhoneCall`, `forkPhoneReachable`.
- Live check (Fable 5.1 via LinkAPI, Kyli in the bakery with Theo): no text to Kyli, who was right
  there; Mira privately texted Theo "so you're actually doing it saturday?? kyli confirmed??". A call
  to Mira about Saturday answered in her voice, two short lines at a time. Right after that call,
  Opus 5.5 and Opus 4.6 each had Mira follow up by text ("babe i will be so gentle with him", "babe
  he ASKED for this / i'll be nice i promise"): the call reached the agent.
- Regression: `fork-phone-agent` (reading the answer, now and later, cap, cooldown, one call at a
  time, undo, idle, skipping, the call lines in the writer's block, the prompt).

### Pocket Phone, part 3: character phones and peeking

- **Peeking is a story choice.** When the phone agent flags that the latest reply left a card
  character's phone within reach ("sets his phone face-down on the counter"), a **👀 Peek at Theo's
  phone** chip shows under that reply (with a ? explaining it). It is only there while that reply is
  the newest message; the server checks the same.
- **Their phone is written once.** The first look makes one streamed model call (summary connection,
  prompt and answer logged in debug) that writes what is on it from the story, People and pairs and
  what is already on their phone: up to 5 conversations with other card characters and side contacts
  ("Mom", an ex, a supplier), photos sent in them, up to 3 unsent drafts, a camera roll of up to 6
  photos described in words, up to 6 recent calls, and **a phone look that suits them**, picked from
  the approved skins and colours (you can change it with the palette button while peeking). It is
  saved, tied to no reply, so looking again shows the same phone and a swipe never rewrites it; it
  never writes their conversation with you (that one is real). Stored as ordinary phone messages
  plus `forkPhoneWritten` (the camera roll) in chat metadata.
- **Read-only**: their conversations (newest first), Photos, Calls (↙ in, ↗ out, missed), Drafts.
  Nothing can be typed; on a candybar the keys are only for the look.
- **Putting it down** adds "_I glance around, then pick up Theo's phone._" to your next message
  (once per look), through Marinara's own insert-into-message event.
- **What the writer is told**: the phone block gains "Kyli looked at Theo's phone at 11 PM without
  asking and saw the list of conversations" (each with its newest line, unsent drafts to you
  included) and the lines of every conversation opened, then "Whether anyone noticed the look is up
  to the story". Only texts that were there at the moment of the look count; looking twice reads as
  one look. The last 6 looks are kept (`forkPhonePeeks`); a swipe of the reply takes its look back.
- **A character who leaves the chat** keeps a greyed "Mira (left)" thread on your phone that you can
  read but not write to, and is never owed a reply by the phone agent. The phone data now carries
  every thread character's name for this.
- **Keyboard fixes** (found while checking the keyboard): the slider's **C** key closed the
  conversation; it now deletes a letter, and goes back only when the box is empty. The candybar's
  QWERTY keys now type into a call too, and while they show, your own phone's keyboard stays down so
  the two don't stack. Text in the slider's typing box was light pink on light pink; it now uses the
  bubble's dark ink.
- Live check (Fable 5.1 via LinkAPI, about 100 s): Theo's phone had Mira putting him on the open-mic
  board as "??????", a terse dad ("Good. Keep the blue one."), an ex sorting out a box of cookbooks,
  a co-worker short on rye, the oven-service man, a photo of an empty guitar-shaped gap in the
  closet, and an unsent "front row is too far forward. sit somewhere you can leave if it's bad" to
  Kyli, on a midnight slider.
- Regression: `fork-phone-peek` (reading a written phone safely, the writer's block, looking twice,
  texts after the look, undo, the write prompt).

### Pocket Phone contacts: texting people without a card

- **Contacts on your phone** for people with no character card: Mom, a coworker, an ex. "+ New
  contact" (a button in the Messages bar and a row under your conversations) asks for a **name**, what
  they are to you (**Family, Best friend, Close friend, Friend, Other**, like a real phone's contact
  card) and an optional **who they are** ("worries a lot, texts in all caps"). The label shows as a
  small tag; the pencil in their conversation changes the label or note; deleting asks first and takes
  your texts with them. A name stays once saved, since their texts are found by it. At most 30, names
  unique whatever their case. Stored in the chat's `forkPhone.contacts`.
- **They answer as themselves.** Your text to a contact gets their answer right away (one streamed
  model call on the summary connection, prompt logged in debug), with a "typing…" bubble meanwhile:
  one to three texts in their voice, written from the label, the note, your last 12 texts with them
  and the story for tone only. They were not in the scenes, so they are told they know only what you
  have told them. The answer shows in the chat after the same story message as your text.
- **The AI knows them.** The phone agent sees your contacts and may let one text you now and then on
  its own (same daily cap and cooldown; only contacts you saved, never a name it made up), and the
  writer's phone block lists them with their labels. You can call a contact too; they speak from the
  same label and note.
- ponytail: a swipe of the story message your text followed takes the contact's answer back (like any
  AI text after it) while your text stays; the next text you send gets a fresh answer.
- Live check (LinkAPI, "Jess", best friend, "my roommate, chaotic, lives for gossip, uses way too many
  emojis"): Fable 5.1 "WAIT WHAT. THEO?? THEO THEO?? 😭😭😭 … also what are you wearing. this matters";
  Opus 5.5 "A CROISSANT AGAIN???? K. K. that's not a thing that's a WHOLE THING 🥐🥐🥐"; Opus 4.6
  "BRING THE SIGN … you're still not answering me about the outfit. I've asked THREE times 🔪🔪". The
  outfit question carried across all three. 7–11 s each.
- Regression: `fork-phone-contacts`.

### Pocket Phone, part 4: swipes and Fix this part on texts

- **Their newest text swipes** like a story reply: drag it left for a new version (it follows your
  thumb, the same rules and thresholds as story swipes), right to go back. Under it, a small
  ‹ 1/2 › row does the same with taps (✦ at the end makes a new version), plus a 🪄 to fix it. Only
  the newest text in the conversation, from a character or a contact; never your own, and never one
  already answered. A new version is one streamed model call (summary connection, prompt logged in
  debug) that keeps the moment and the meaning in their voice; up to 12 versions are kept.
- **Fix this text**: long-press (or right-click) any of their texts, or tap 🪄, to open the fixer in
  the phone: quick picks (less cliché, more in character, shorter) or your own words, Rewrite, see
  it, Keep it or Try again. It uses Fix this part's own rewriter with a second target: the fix
  endpoint takes `phoneMessageId` instead of a story message, fixes the whole text, and is told the
  text it answered. Nothing is saved until you keep it.
- **Your own texts** have a ✏️ (and long-press) to edit them. The writer's phone block reads every
  text as it is now, so an edit or a kept fix is what the story remembers. A kept fix replaces the
  shown version, so swiping away and back keeps it.
- **Order fix**: texts sent together (a contact's three-text answer, a written phone) could share a
  millisecond and show out of order; each new text in a chat now gets a time strictly after the
  last.
- Live check (LinkAPI, Jess's newest text): Fable 5.1, Opus 5.5 and Opus 4.6 each wrote a new
  version in her voice ("okay but the SIGN and the OUTFIT are two separate emergencies and you're
  only answering the fun one 🪧🪧"), and each fixed it shorter ("still no outfit. three times, K.
  THREE. sign's its own crisis 🪧"). 4–9 s, one at 43 s.
- Regression: `fork-phone-texts`.

### Bug sweep after the phone (live)

Found by running the whole thing live through LinkAPI at phone size (story replies, the phone agent,
contacts, peeking, branches, deletes), then fixed:

- **A stuck model call locked the phone.** LinkAPI left one stream open with no answer; since phone
  steps take turns per chat, every phone action in that chat (texts, calls, peeks) waited forever
  until a restart. Phone calls now give up after 2½ minutes (4 for writing a whole phone) with "The
  model took too long", and chapter recaps after 5.
- **A failed phone run after a swipe** left the queue and a ringing call pointing at texts it had
  already taken back; the rewound state is now saved before the model is asked.
- **What a peek tells the writer**: unsent drafts were reported as seen in the conversation list,
  though they only show on the Drafts screen. Now the writer hears about drafts, calls or photos
  only when those screens were opened.
- **Branches**: a branch copied the source's phone memory as is, so a look at a phone, a queued text
  or a phone left in reach from after the branch point carried over, and the branch's writer was
  told about a peek that never happened there. The branch now keeps only what came from its own
  replies, mapped onto its copies (Marinara writes the branch's metadata after the fork data is
  copied, so the mapped memory is handed back and written with it). A call's transcript lines also
  pointed at the source's call card; they now point at the branch's copy.
- **Lighting cost**: the story light kept five full-screen blend layers over the weather canvas
  (four invisible). It now keeps only the current one, plus the one fading out during a change, so
  less is blended on every frame of rain.
- Checked and fine: a chat with no characters (only contacts, the agent skips quietly), deleting a
  reply (the AI's texts after it go, yours stay), the phone agent not offering a peek when the story
  had the phone turned face-down again, the writer receiving the peek block, no console errors or
  sideways overflow at 432×860 in Pink Singularity and Sapphire Nocturne.

### Softer story light

- The time-of-day wash read as a haze over dark themes (70% strength, with a strong flat tint at
  dawn and golden hour, on top of Marinara's own faint time-of-day tint). It now shows at 40%, with
  the colour kept in the glow (the low sun at dawn, the warm corner at golden hour, the lamp at
  night) and the flat tint over the whole screen cut back, so the theme's own background shows
  through. Seasons were never a tint: they only add a few petals, pollen, leaves or flurries.
- **In step with the weather's sky.** The light now reads the sky exactly as Marinara's weather
  does: the same weather and time (the weather panel's picks included), the same clock and words,
  in the same order. Night lighting shows only while the moon is out (from 9 PM; it used to start
  at 8 PM while the weather still drew a setting sun), golden hour and dusk only while the sun is
  setting, and "morning" is sunrise for both. The warm glow sits where the sun is drawn (left at
  dawn, right at golden hour and dusk) and follows a sun placed by hand. Weather that hides the
  sun (rain, storms, fog, cloud, snow) turns the glow into an even, muted grey; the night lamp stays,
  since it is indoors. A change of light, weather or time crossfades over 20 seconds.
- Regression: `fork-story-light` now checks the light against the sky at every hour, for word
  times, for the sun's place and for weather that hides it.

### Settings that agree with each other

From an audit of every fork switch (31 of them) and of features reading the same thing two ways:

- **Weather choices are saved with the chat** (`forkWeather` in chat metadata) instead of only in
  the browser, so a chat looks the same on the phone and the PC. A slider saves once it settles.
  Choices kept in a browser before this move into the chat the first time its Weather panel opens,
  and keep applying until then. Reset clears the chat's saved choices.
- **"Swipe replies with your thumb"** now switches only Marinara's swipe navigation. It used to
  switch "Reroll past the newest swipe" too, without showing it; that stays Marinara's own setting.
- **"All chats"** beside the switches that are one setting for every chat (sounds, fireplace, swipe,
  the seasons, theme effects), among the ones that are for this chat.
- **The Weather panel says when Marinara's "Weather effects" are off** (nothing in the panel shows
  then), with a button to turn them on.
- **Season switches say what they show**: "Summer pollen" (golden motes, not fireflies; Marinara's
  own fireflies come out at night) and "Winter flurries".
- Not changed: "Wait until the reply is finished" for a regex script is still kept in the browser.
  Keeping it with the script needs a new field in Marinara's regex storage and its import and
  export format, which is a storage change.
- Checked and already in step: the weather panel writes the world state, so the tracker, the
  writer, the phone and the light read one weather and time; weather sounds come from the same
  weather the screen draws.
- Regression: `fork-weather-prefs-sync`.

### Phone fixes from real use

- **A contact's answer vanished.** A story reply is saved and shown before Marinara finishes its
  agents; a text sent to a contact in that gap got its answer after that reply, and when the reply
  finished, the phone agent's run for it took back every AI text after it, the answer included. A
  contact's answer to your text is now kept like your own texts (it answers you, not the story).
- **Contacts knew things they should not.** Their prompt carried the story's latest scenes "for
  tone", and models used them (a letter only the persona had seen). Contacts are now given only
  your texts with them, for answers, new versions and calls; the phone agent is told a contact must
  never mention what you have not texted them.
- **Thumb swipes on texts work again.** They had been tied to Marinara's "Swipe replies with your
  thumb", which is off by default, so swiping a text did nothing. Texts always take thumb swipes,
  and a swipe past the last version always writes a new one, as on a phone; that switch stays with
  the story's replies.
- Live check (Fable 5.1 via LinkAPI): Jess answered, the phone agent then ran again for the same
  story reply, and her three texts stayed; her prompt held only your texts with her, and her answer
  only mentioned what had been texted. A real left thumb swipe on a contact's newest text, with
  Marinara's swipe setting off, made a new version.

### Characters answer your texts right away

- Texting a card character used to wait for the next story reply, because only the phone agent
  (which runs after replies) answered. Now they answer as soon as you send, with the typing dots,
  like contacts do. Their prompt has the story's latest part, the scene's time and place, whether
  they are in the scene with the persona, and your conversation with them.
- They can leave you on read: when the story has them asleep, busy, without their phone or right
  next to the persona, the model sends nothing. The text then stays unanswered, and the phone agent
  can still answer it after a later story reply.
- Their answer is kept like a contact's (it answers you, not a story reply), so re-running the
  phone agent for that reply never takes it back.
- Live check (Opus 5.5, Fable 5.1, Opus 4.6 via LinkAPI): with Kyli standing next to Theo in the
  bakery, all three sent nothing; with Theo alone in the car park after the open mic, all three
  answered in his voice from that moment. In the browser, the dots showed and his texts arrived.
- Regression: `fork-phone-agent`.

### Phone and story agree (from real-use screenshots)

- **The story wrote texts the phone never had.** A reply narrated "her phone buzzed" and wrote
  out a new text from Deidra that was not on the phone, so Deidra never knew she had sent it and
  her next answer did not fit. While the phone is on, the writer is now told texts and calls happen
  on the phones: the story may say a phone buzzed or someone is typing, and quote texts already
  there, but never writes out a new one. The phone agent, which reads that reply, sends the text.
- **A contact forgot their own letter.** Deidra's letter said she got the address from someone at
  the club; her text said she got it from Kyli's mom. Contacts were given no story at all (so they
  could not leak it), which also hid their own part. They now get up to three recent story
  passages that name them (a first name is enough, so "Deidra cousin" finds "Deidra"), with the
  rule that from those they know only what they did, wrote or said, never what anyone else did,
  saw or found out. A contact the story never names, like Molly, still gets no story.
- **An empty name on phone cards** ("Molly → :") when the chat has no persona; it now reads "You".
- Live check (Opus 5.5, Fable 5.1, Opus 4.6 via LinkAPI): asked "how did you get my address?",
  Deidra answered "someone you worked with at the club" on all three; Molly, texted in the same
  chat, never mentioned the letter. A story reply to "her phone buzzes, a text from the number in
  the letter" (Opus 4.6) referred only to texts already on the phone and wrote no new one.
- Regression: `fork-phone-contacts`.

### Deleting story messages clears their texts

- **Deleting story messages left their texts on the phone.** Only the AI's texts went; your texts
  and the answers they got stayed. Deleting a story message (one or many) now removes every phone
  message shown after it, yours included: that part of the story is gone. A swipe still keeps
  your texts and only redoes the AI's.
- Texts waiting to arrive later from a deleted reply are dropped before idle delivery too, not
  only before the next story reply.
- **Their texts can be deleted on the phone.** The delete button was only under your own texts; it
  is under every text now. Deleting a call removes what was said on it too.
- Checked through the real routes: deleting one story message removed the three texts after it
  (yours, a contact's and Theo's); a bulk delete removed the rest. In the browser, Theo's text
  showed a delete button and went after confirming.
- Regression: `fork-phone`.

### Texts the story mentions, and unknown numbers

- **A text the story mentions now reaches the phone.** If your message or a reply says Kyli got a
  text or a call, the phone helper is told it must put that text or call on the phone (unless it
  is already there), from that person, in words that fit the story. It marks it as told by the
  story, so the daily cap and the per-character cooldown never hold it back.
- **Contacts know their own part when they text on their own** (a letter they sent), the same
  rule their direct replies already had; the writer's contact list says so too.
- **Unknown numbers.** Someone with no card who is not saved can text Kyli: the helper names them
  and marks the text "unsaved", and the phone shows "Unknown number". The writer and the helper
  still know who it is, and are told Kyli does not unless the texts say so. You can text back
  (they answer right away, like a contact), and the add-contact button in that conversation saves
  the number: its texts move to the new contact. Unknown numbers text only; calls still come from
  card characters.
- Live check (Opus 5.5, Fable 5.1, Opus 4.6 via LinkAPI): after "Kyli received a text from an
  unknown number, the same number from her letter", with no Deidra contact saved, all three put a
  text from Deidra on the phone as an unknown number, true to the letter ("I got your number from
  someone you used to work with at the club"). Texting back got an answer at once; saving the
  number moved the whole conversation to the Deidra contact. In the browser the home screen
  showed "Unknown number" and its conversation had the save button.
- Regressions: `fork-phone`, `fork-phone-agent`, `fork-phone-contacts`.

### Phone touches: ping, clear, day lines, "Read", renaming, calls from anyone

- **Ping.** A soft two-note chime (Web Audio, no sound file) and a short buzz where the device
  can, for each new text or call on your phone. What was already there when the chat opened stays
  quiet. A switch in Phone look turns it off ("Ping when a text or call comes in"; on by default).
  Browsers keep sound asleep until the first tap, so a ping before any tap is silent.
- **Clear this conversation.** An eraser button in a conversation deletes every text and call in
  it, after asking. The contact stays.
- **Day lines.** Texts keep the story's day from the world state; a small line with the day shows
  wherever it changes. Texts sent before this have no day, so they show none.
- **"Read".** When someone you text leaves you on read (their answer was nothing), your text shows
  "Read" and the story time, while it is the last word. The writer and the phone helper see
  "(seen, not answered)" next to it.
- **Rename a contact.** The name is editable on the contact form; their texts, a waiting text and
  a call on the line move to the new name.
- **Calls from contacts and unknown numbers.** The phone helper may now have a saved contact or an
  unknown number call (with the same "unsaved" mark texts use); you can call an unknown number
  back once it has reached you. On the call they speak from your conversation and their own part
  in the story, never the rest of the scenes. The ringing card shows the contact's name or
  "Unknown number".
- Two fields were added to phone messages (`storyDate`, `seenAt`) with empty defaults: older rows
  read them as empty, so this is not a storage-format change.
- Live check (Opus 4.6 via LinkAPI): "her phone rings, the number from the letter" rang as an
  unknown number with Deidra's opening line; on the call she answered "How did you get my
  number?" in line with the letter. "Deidra is calling" with Deidra saved rang from the contact.
  Renaming Deidra to Dee moved the conversation; clearing it left the contact. Theo, standing next
  to Kyli, left her text on read: "Read 8:30 PM" showed under it, under a "December 14, 2026" day
  line. In the browser, no ping on load and one ping when Jess answered.
- Bug check after: a call whose card was deleted (its story message deleted, its conversation
  cleared, its contact deleted) stayed "on the line", so the phone kept showing it and every later
  call failed with "You are already on a call". The phone now treats such a call as over: the
  screen drops it and calling out works. Asking an unknown number that never texted you to reply
  no longer leaves an empty "Unknown number" row. Checked through the routes: a call to Theo, his
  conversation cleared, then a call to Molly went through.
- Regressions: `fork-phone`, `fork-phone-agent`, `fork-phone-contacts`.

### Fuller contacts

- **Labels:** Staff joins Family / Best friend / Close friend / Friend / Other, and "Custom…" takes
  your own word (Gardener, Boss, Ex), which is what the AI is told.
- **Shown as:** an optional name for your phone ("Theo (Gardener)"). The phone shows it; the AI
  and their texts keep the plain name.
- **Close with:** you and/or any characters. A contact texts or calls only the people they are
  close with (unless the story says they did), and one close with a character can text that
  character, which you see by peeking at that character's phone. The writer and the phone helper
  see who each contact is close with, so characters know who they are.
- **Personality** and **How they text** are their own fields; the helper follows "how they text"
  for when they reach out.
- **Delete fully:** deleting a contact removes every conversation they are in, including theirs
  with characters.
- Older contacts read the new fields as empty and close with you, so nothing changes for them.
- The writer's phone rule now says it holds over any other instruction to show phone screens,
  chat bubbles or texts in the reply (a preset's "format texts as code" toggle, for one).
- Live check (Opus 4.6 via LinkAPI): Gary, Staff, close with Kyli and Theo, "texts when work is
  done; contacts Theo about pay". After "Gary finishes the hedges and sees the pump is leaking",
  he texted Kyli about the pump; after "Theo handles the payments now", he texted Theo, who
  answered him, in a conversation only Theo's phone has. Deleting Gary removed both
  conversations. The form, and "Gary (Gardener)" with its own label, checked in the browser.
- Regressions: `fork-phone-contacts`.

### UI check, fork-wide

- Swept every fork bar button and panel (Board, People, Weather, Slop list, Chapters, Phone,
  Director) and the phone's inner screens (conversations, Fix this text, contact form, Phone look,
  peeking, the People editor, the board editor) at 360, 390 and 1280 px, in a dark custom theme,
  plain dark and plain light: no page errors, no failed requests, no sideways scroll, no control
  off screen.
- Fixed: in a contact's conversation on a small phone, the name shrank to "M…" between the label,
  edit, clear and call buttons. The label now sits under the name.
- Fixed: the help button next to "Peek at …'s phone" was a 14px tap target; it now has the same
  padded tap area as the other help buttons.
- Contact form placeholders now read as examples ("e.g. Theo (Gardener)").
- Marinara's own browser smoke tests pass on desktop (7/7) and phone size (5 passed, 2 skip there
  by design).

### The fork's own prompts, rewritten

A pass over every prompt the fork sends, using what rebuilding the preset taught: say what to do
and why, keep characters' edges, keep em dashes out, and back the rules that matter with code. It
started from a screen recording of the relationship tracker.

- **The tracker filed the user's own character as the love interest.** A Gabriel story got a bond
  named "Kyli". The agent is now told that every bond is with someone else and given the persona's
  name, and an update naming the persona is dropped on the server, whatever the agent says.
- **A stranger became a confidant in seven replies.** The agent read "one rung per scene" as one rung
  per reply. It is now told a rung is where the relationship stands across the story and usually
  takes several scenes, and the server holds a bond's rung and status for three replies after it
  moves. Fields still update while it holds.
- **Fields were long retellings of the scene**, the same moment copied into heart, trust, what moved
  them and the moment line, with em dashes. Every field is now one short line in the agent's own
  words, each moment in one field only, and an em dash the agent sends anyway becomes a comma.
- **The tracker reads the scene as it happened, not as a romance should go**: hurt, suspicion and
  anger count as much as warmth, and stay on the card until the story resolves them. Agents made
  with the earlier prompt are upgraded the next time People opens.
- **The Director** now calls you the Player and the story model the storyteller, so "the writer" no
  longer means two people. It steers away from fixes that make a character nicer than their card,
  finds the version of a soft moment that still sounds like them, and its note never scripts your
  character.
- **Fix this part** spells out the four quick asks instead of sending the short label (what "show,
  don't tell" actually means), reads the chat's cards so "more in character" has something to go
  on, keeps characters' voices and edges, and avoids em dashes.
- **Chapter recaps** keep a fight unresolved if it ended unresolved, keep secrets secret, and never
  make anyone kinder or closer than the story did. The quote line no longer uses an em dash, which
  the recaps then copied.
- **The phone**: everyone texts and talks the way they feel about you right now, so an angry
  character's texts stay short and a grudge still shows. The rule for the story model is worded as
  what to do. Board picture headings use a colon instead of an em dash.

### Ready for Undertow 2.0

- **Recaps and the Director read only the story.** Undertow 2.0 writes margin notes before each
  story and a ledger after it, and each message is cut to a fixed length before a recap or the
  Director reads it, so those notes used to crowd the story out. They (and plans in think tags, and
  the older GFX ledger) are now dropped first, in one shared helper.
- **Recaps track who knows what.** "Where people stand" says what each person now believes about the
  other, wrong beliefs included, and every secret in "Open threads" says who knows it, who only
  suspects it, and who believes something else.

### Slop fixed automatically, one master list (2026-11-02)

- **Automatic fixing.** When a reply finishes, every sentence in its story that holds a phrase from
  the Slop list is rewritten in one call, then spliced in through the normal message edit, so the
  slop never sits in the history the model reads next turn. A toast says how many sentences were
  fixed and offers **Review**: a sheet with each change's before and after and the phrase that
  flagged it, where any one change can go back to the original (or forward again), or **Undo all**.
  A sentence that was flagged but not fixed is listed under **Not fixed** with the reason and a
  **Fix this part** button, and a fix that still holds a listed phrase says so; the toast says
  "Fixed 1 of 2" when that happens.
  **Review the last automatic fix** in the Slop list opens it again after the toast is gone. Undertow's header, margin notes, ledger and author's note are never
  touched, and neither are tags: a passage stops at the nearest tag either side, so narration glued
  to the end of a dialogue colour span is fixed on its own and the span is never handed over (a
  rewrite that adds a tag is thrown away). Nothing is spliced into a reply that changed while the
  fix ran. At most 8 sentences a reply. A switch in the Slop list turns it off.
- **A model for fixes.** The Slop list has a **Model for fixes** picker: any chat connection, or the
  chat's own model (the default). Both the automatic pass and Fix this part use it, so a different
  model can clean up the one that writes the story.
- **One master list.** Undertow's word list moved out of the preset into the starter list (breath and
  body, voice and texture, scents, engineer words, stock lines, and Gemini's sex-scene stand-ins like
  "her heat," "snug walls," "her entrance"). A saved list gets the new phrases once, added after your
  own. The preset now only warns off the sentence shapes a phrase list can't catch.
- **The fixer knows Undertow.** Every rewrite keeps HTML tags exactly, keeps second-person sensation
  lines in second person, adds no new body description, and names bodies in plain explicit words in
  a sex scene instead of trading one stand-in for another.
- **Big regex packs import whole.** The import sends one request per script, and a 197-script pack
  ran into the server's per-minute request limit partway ("Too many requests"), skipping the rest.
  A rate-limited script now waits a few seconds and tries again (a note says it is waiting), so the
  pack lands whole and in order. Both the preset and the character regex imports do this.

### The automatic fix finishes the job (2026-11-16)

- **Why it stopped after two or three.** A fix call used the provider's default output limit, and a
  thinking model (Gemini 4 Carbon cannot turn thinking off) spent most of it thinking, so the answer
  was cut off partway and the later sentences were left as they were. Fix calls now ask for low
  thinking effort and a larger output limit (`FIX_CALL_OPTIONS`).
- **A second call for anything unanswered.** Sentences that came back with no rewrite get one
  call of their own before the pass gives up on them.
- **Listed words that name real things.** The editor was told both to keep every object and to never
  use a listed word, so "cedar doors" or a listed body word stayed. It is now told the thing stays
  and the word goes: call it by another plain name.
- **Up to 12 sentences a reply** (was 8), which is what the server already accepted.

### A model for each helper, and side calls that finish (2026-11-16)

- **Pick a model per helper.** The Slop panel, under **Model for fixes**, has **Models for the other
  helpers**: the Director, chapter recaps, the phone, the season lookup and "describe a board
  picture" each take any chat connection, the way agents do. **Usual model** keeps what the helper
  used before: the chat's own model for the Director and pictures, the agents' connection for
  chapters, the phone and the season. The choice is saved on the server (`forkJobModels` in app
  settings), because the phone and recaps can run with no screen open. A picked connection that was
  deleted falls back to the usual model.
- **Side calls leave room for thinking.** Every helper now asks for low thinking effort and a larger
  output limit. A thinking model on the old limits (300 for the season, 400 for a picture, 800 and
  1,500 for the phone) could answer cut off or not at all.
- **A recap cut off at the limit is refused**, like one whose stream broke, instead of being saved as
  the chapter's memory.
- The Director panel's lint error is fixed, so `pnpm check` passes again.

### Synced with Marinara 2.5.2 (2026-11-05)

Merged upstream v2.5.2 (through the fork's `main`, which took it first) into this branch, which already had
2.5.1. Where `main` and this branch had each fixed the same thing, this branch's version was kept: tables
registered when storage opens, Re-roll on Spark's unsaved choices, the bonds note staying ahead of a prefill
and Gemini's rewrite instruction, and Edit & resend clearing the "Failed · Retry" line.

- **The fork's side calls use this chat's model.** When a chat has its own model picked (new in 2.5), the
  Director, Fix this part and the board's helpers use that model instead of the connection's default one
  (`resolveForkChatProvider`).
- **Save for next works for every Director note.** `/guided` reads a direction starting with "As", "For" or
  "From" as "respond as a character" and only shows its help, so a note like "As the storm hits…" never
  reached the story. Such notes now go in as `/guided Next: …`.
- **Spark's choices get the same quote cleanup** the official choices agent's get.
- **Every way a chat is deleted clears its fork data**, including the empty setup and DM chats upstream
  removes on its own.
- **SillyTavern lorebook settings under `extensions`**: 2.5.2 reads these itself now, so the fork's own
  version of that fix is gone and the importer is stock again.

### Synced with Marinara 2.5.3 (2026-11-29)

Merged upstream main (v2.5.3 and the README hotfix after it). Seven files conflicted:

- `generate.routes.ts` and `retry-agents-route.ts`: upstream moved the agent result handling (choices, World
  State and the trackers) out of both routes into `services/generation/agent-result-effects/`. The fork's two
  additions moved with it: the choices remember which agent made them (`cyoa-choices.ts`), and the
  relationship agent is now one shared effect (`agent-result-effects/fork-bonds.ts`) that both a reply and a
  re-roll use. Board pins and the outfit still share the image budget beside upstream's new emoji pictures.
- `marinara.importer.ts`: updating a preset in place also carries upstream's new game story settings.
- `prompts.routes.ts`, `ImportPresetModal.tsx`, `chats.storage.ts`: both sides kept.
- `CyoaChoices.tsx` and `ChatInput.tsx`: upstream swapped its spinner icon for a shared `Spinner`; the fork's
  larger buttons stay.

Upstream now wants regression tests in area folders, so the fork's tests moved to `scripts/regressions/fork/`
(added as an area in `check-regression-layout.mjs`).

On this branch (through `main`), the rest of what it took:

- The relationship agent's shared effect also passes the reply and the persona's name, so a swipe or re-roll
  replaces its earlier reading and "with Kyli" means the persona (`personaName` on the effect's deps).
- World State's recent events keep the branch's cap (text only, the newest 20), now in generate's save.
- The mid-stream error check for gateways (LinkAPI, OpenRouter) sits in upstream's new SSE reader.
- Weather: the panel's tuning, season layers, sounds and tint sit on top of upstream's new indoor and painted
  background handling. Indoors, the season's layers and shooting stars stay outside like the rest.
- Upstream no longer stops a reply when the app drops its connection, so the fork's local-only abort on
  disconnect is gone with it (Stop still uses it). Roleplay messages lost their open-chat stagger upstream.
- Smaller: the push-story menu uses upstream's `useDismiss`; Fix this part reads open dialogs from
  `layer-stack`; Pin to board stays in the image viewer, hidden while editing.

### Bug sweep after the 2.5.3 sync (2026-11-29)

- **Applying a settings profile no longer wipes or swaps a story's fork state.** A profile copies every chat
  setting except a list of per-story ones, and the fork's keys were not on it: applying one replaced this story's
  phone (contacts, waiting texts, calls), earliest-chapters recap, "Appearance today" and weather picks with
  another chat's, and the new-chat wizard carried them into new chats. They are on the list now.
- **The phone's back button steps back a screen** (a conversation to the message list, a call to its thread)
  before it closes the phone.
- **Side calls get a model's "error" finish back** instead of a thrown error, so the phone can ask again and a
  summary says it did not complete. The story reply still fails on it. A chunk with no choices is left to
  upstream's own "missing choices" message.
- **Stop waits for a local backend's abort again**, as upstream does, so a quick resend cannot start while
  KoboldCpp is still writing. A hosted API is still never sent it.
- **Continue Chapter and Rewrite recap use the app's own confirm dialog** instead of the browser's.
- Upstream guards kept green: the phone writes its run state with its keys spelled out (the metadata-ownership
  sweep), and the regex imports keep the call upstream's import check looks for.

### The slop fixer owns all the slop (2026-12-03)

The fixer used to rewrite only sentences holding a listed phrase. Now it finds and rewrites every
kind of slop, in narration and dialogue alike, so the preset can stop carrying long lists of what
not to write.

- **Pattern checks.** Ten checks catch sentence shapes a phrase list can't, each named after the
  Undertow rule it enforces: Say what it is ("not anger, but grief", "It wasn't fear. It was
  hunger."), Say it once (bare "really", "truly", "genuinely"), Joined lines (stubs like "Slow.
  Deliberate. Final."), No em dashes, Plain rhetoric ("the size of him", "a kind of", "a specific
  kind of tired"), Plain said (a voice described after a line, "said softly"), No therapist talk,
  No briefing (announcing the point, buddy nicknames), No grading ("It wasn't a question.", "the
  words landed", "and he meant it"), and No echo (five or more of the writer's own words handed back,
  read through a change of person and verb ending). Each check fires only where its rule applies:
  "really" and stubs are fine in speech, a briefing only counts in speech. They were run over the
  Elias, Vee and Charles chats and tightened until the hits were real ones. The checks show as
  chips in the Slop panel and each can be turned off. The highlighter marks their hits too (all but
  the echo check, which needs the writer's turn).
- **The editor's read.** With it on (the default), a second model reads each finished reply first
  and flags what no list or pattern can catch: a narrator explaining a gesture, therapy talk in new
  words, a line written to be quoted, a tagline ending, a reaction bigger than what happened, a line
  that doesn't sound like its speaker. It quotes each sentence with the rule it breaks and a short
  note, and those go into the same fix call as everything else (`/fork-fix/scan`). It has its own
  **Model for the editor's read** picker (the fix model by default). If the read fails, the pass
  goes on with the list and the checks.
- **Every fix knows what is wrong.** Each marked sentence is listed with its problems, and the fix
  model gets a short key, in the preset's own wording, for only the kinds in play. Review shows the
  same labels for each change ("Say what it is (“wasn't anger, but”)", "Editor, No taglines: ends on
  a vow"), and "Still has" re-checks a rewrite for the shapes it was flagged for.
- **Dialogue fixes keep the speaker's voice.** Every fix, automatic or by hand, now reads each
  speaker's newest voice line from the story ledger's Notebook ("Vee's voice | …") next to their
  card, and is told a fixed line never comes out more polished or gentler than the speaker.
- Matched text shows with plain spaces in labels, and the editor reads plain spaces, even when the
  reply uses Braille blanks.
- **Sweep fixes (same day).** Thoughts in single-asterisk italics count as the character's own voice,
  so "she really thinks" in a thought is left alone (bold is not a thought); an inch mark (6'2") no
  longer opens a quote; stubs right after a line of speech are caught. Review's "Still has" re-checks
  a rewrite in its place in the reply, so a sentence in the middle of a spoken line is still read as
  speech. The highlighter skips the rendered notes, ledger and planning panels (the automatic pass
  never touches them) and reads rendered italics as thoughts. A failed editor's read no longer also
  says "The reply is clean," and a pass cancelled mid-read no longer clears every toast on screen. A
  fix or editor's-read model that was deleted falls back to the chat's own model instead of failing
  every call.
- **Ownership isn't an argument (same day).** An eleventh check catches the flex Jules sees most:
  "in my own house," "in my own bedroom," "under my roof," "my house, my rules," "in my kitchen."
  In speech and thoughts it always counts; in narration only when it ends a sentence about someone
  being told off or crossed ("...telling him no in his own bedroom."), so "slept in his own bed"
  is left alone. On her chats it found 7 sentences, all real.
- **Notes thoughts are fixed too.** Most of those lines were in the "Between the lines" rows of the
  margin notes, which the fixer used to skip, and the next reply reads the newest notes. The quoted
  thought on each row (`· Vee: "..."` or `· Vee: took it as ... | "..." | ...`) is now fixable, whole
  and with its quotes; the rest of the notes stays untouched. The fix model sees only the marked row,
  and a rewrite that would break the row for the regex pack (a line break, a "|", quotes added or
  lost) is not used and shows under **Not fixed**, without a Fix this part button.
- **The preset was trimmed to match.** Undertow row 100 cut the rules the fixer now owns (Say what it
  is, Say it once, Joined lines, Plain rhetoric, Plain said, No therapist talk, No briefing, No grading,
  No echo) to one positive line each. The editor's read took over the parts no pattern catches (a fact
  restated for weight, stubs in any form, double-negative praise, sentences opening the same way), and
  it reads a narrator inside one character's head as that character thinking.

### Repeats across replies, and telling the model what it needed (2026-12-04)

From Jules's Taygen chat on Neon (32 replies). The pattern checks found only 5 problems in it; what
was left lived across replies, where no one-reply check can see it ("his primary phone" in 20 replies,
"the corner of his mouth pulling up" in 7, "quiet except for the hum of" in 7).

- **Each detail once.** A new rule in the editor's read: a beat the last few replies already used,
  done again (the same gesture, a phone or other prop interrupting again, the same background sound
  filling a pause, the same way of tagging a line). The editor gets leads under
  `<also_in_recent_replies>`: runs of four or more words this reply shares with the five replies
  before it (story text only, runs of common words skipped), with how many of them used each. It is
  told that most leads are just a room or a person named again, so a counter or a bedroom isn't
  renamed for variety.
- **Plain said** also catches a voice note hung on the line, whatever word follows ("he said, his
  voice easy again", "keeping his voice plain"). Two shapes of one check on the same words count as one.
- **Stock shapes**, a twelfth check: a pause timed like a stopwatch in narration ("three seconds", "a
  few seconds", "a heartbeat", "a split second", "a fraction of a second"). "For a second" and counts
  in speech are left alone. Found 15 in the Taygen chat.
- **The next reply hears which rules were needed.** After each automatic pass the server notes, in the
  chat (`forkFixLog`), how many sentences each rule needed for that reply. The fork's note next to the
  newest turn then names the rules for the four newest replies still in the chat, most-needed first
  ("Plain said (3), Each detail once (2)"), and never the words themselves, since quoted phrases get
  copied. A swiped-away reply drops out because its id is gone. After TeleWire TRP-AO's violation loop
  and Sola V5.1's carried audit issues.

### A fix no longer tells the next sentence twice (2026-12-23)

From the first reply in Jules's Nolan chat: "He kept one palm hooked..." was followed by "He just kept one
palm hooked...", nearly word for word. The fixer had been given only the sentence before it, one with nothing
of its own to say, and the model pulled the next sentence into the rewrite while the original stayed.

- After a pass, each rewrite is compared with the sentence on either side of it
  (`settleRestatedNeighbors`). When it tells that whole sentence over again, near enough word for word,
  it replaces that sentence too. If the neighbor was flagged as well, the two show as one change in Review.
- A rewrite that copies a neighbor it can't replace is not used, and shows under **Not fixed**: it has only
  part of that sentence, the sentence is past a line break or a dialogue tag, or it was already rewritten.
  So nothing is told twice, and no part of a sentence is lost.
- Sentences under six words are left alone, and a retelling in different words is not caught.
- Every fix, automatic or by hand, is now told not to repeat or fold in the sentences around it.

### The fixer checks its own work, and four more habits (2026-12-29)

From 54 replies of Jules's Ty, Tucker and Charles chats. The fixer left almost nothing it knew how to find.
What still read as slop was habits no check covered, and lines the fixer wrote itself: in the Charles chat
"caught the light like it meant something" and "already tasting like regret" were both rewrites.

- **A rewrite is read before it is used** (`issuesAdded`). If it brings in a listed phrase, a stock shape, a
  comparison or a doubled adjective its sentence didn't have, that sentence gets one more try, told what went
  wrong. If the second one still adds slop, the original stays and Review lists it under **Not fixed**.
- **Plain sounds**: "let out a long sigh", "breath through his nose" (47 in those replies).
- **Pile-ups.** Three checks only count what is past a reply's share, in narration only: **Rare images**
  (comparisons, 1 stays, the longest), **One adjective** ("rough, calloused", 2 stay) and **Joined sentences**
  (a sentence trailing off into an -ing clause, 4 stay). Each flags 3 a reply at most, and when a pass is full
  they give way to other problems. Like No echo, they aren't highlighted on screen. Speech and thoughts are
  left alone, so a character who talks in comparisons still does.
- The fix model is told a rewrite is plainer than what it replaces: no new comparison, no hedging, no line that
  hints something means more than it says.
- **No line told twice (2026-12-30).** In a Charles chat half of what David said was in the reply twice, and the
  line had lost its opening quote mark. A sentence under six words was never counted as a copy, so "Stay
  comfortable on your bench." hid the copied sentence after it. An exact copy now counts at any length, a rewrite
  that repeats a sentence from anywhere else in the reply isn't used, and one sentence out of a longer line of
  speech keeps the one quote mark it holds.
- The same day, Tina's line: a copy that came from the speech before "Tina said" got past that check, because a quote
  mark stood in between and the commas had become full stops. Both are now seen, the rewrite isn't used, and a
  sentence from the middle of a spoken line can't pick up a quote mark.
- **An audit of the whole pass (2026-12-30).** Ten kinds of bad answer were run through the fixer on Jules's saved
  replies. Fixed: "Mr.", "a.m.", "3.5" and mid-sentence dots no longer cut a sentence in half; a sentence number
  ("2: She sat."), a paragraph break or stray italics is cleaned off an answer; a thought keeps its asterisk; a
  rewrite that would unpair a quote mark or asterisk isn't used, and Review says so; a ledger with no closing tag
  is never read as story; an already fixed reply isn't fixed a second time. A rewrite refused for any of these, or
  for retelling a neighbor, now gets a second try that is told what went wrong (`rewriteProblem`).
- **Every rewrite says which sentence it is for (2026-12-31).** In a Charles chat the fix model lost count, and
  Blair's two spoken lines came back as narration written for sentences further down. Each `<fix>` now repeats its
  sentence's first words (`was`); an answer under the wrong number goes to the sentence it names, and one that names
  none isn't used. A whole spoken line has to come back as speech (`keepsMarks`), and a rewrite that mostly retells
  a sentence anywhere in the reply isn't used, not only the one next door.
- A failed fix call is tried once more, and a reply whose check was cut off mid-read is no longer marked as
  done. Four Tucker replies had listed words and no fixes at all; these are two ways the code could do that.

## Upstream files touched

Fork-only code lives in `packages/client/src/lib/fork/`, `Fork*` components, `packages/shared/src/features/fork-bond-shapes.ts`, `packages/server/src/services/import/fork/`
and `scripts/regressions/fork/`.
Edits to upstream files are marked with a `Fork:` comment.

| File                                                                                       | Why                                                                                               |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | Edit & resend handler and props                                                                   |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Passes Edit & resend to the right message                                                         |
| `packages/client/src/components/chat/ChatMessage.tsx`                                      | Resend button in the message editor                                                               |
| `packages/client/src/localization/locales/en.json`                                         | Two strings for the resend button                                                                 |
| `packages/client/src/components/agents/AgentEditor.tsx`                                    | Offers the fork tracker result to custom agents                                                   |
| `packages/server/src/services/agents/agent-executor.ts`                                    | Shows the tracker agent what the tracker holds; quote cleanup for every choice agent              |
| `packages/client/src/lib/custom-agent-result-examples.ts`                                  | The JSON example for that result                                                                  |
| `packages/client/src/components/panels/PresetsPanel.tsx`                                   | Regex import waits out the request limit                                                          |
| `packages/client/src/components/characters/CharacterRegexSection.tsx`                      | Regex import waits out the request limit                                                          |
| `packages/client/src/components/chat/CyoaChoices.tsx`                                      | Re-roll reruns the agent that made the choices                                                    |
| `packages/client/src/components/chat/ChatInput.tsx`                                        | Spark button                                                                                      |
| `packages/client/src/hooks/use-generate.ts`                                                | Choice results from any choice agent reach the choice bar                                         |
| `packages/client/src/components/modals/ImportPresetModal.tsx`                              | Update-or-copy prompt on preset import                                                            |
| `packages/server/src/services/import/marinara.importer.ts`                                 | Preset update in place, regex pack install                                                        |
| `packages/server/src/routes/prompts.routes.ts`                                             | Preset export carries its regex pack                                                              |
| `packages/server/src/db/connection.ts`                                                     | Registers the fork's tables (`db/fork-tables.ts`) when storage opens; `registerForkTables` helper |
| `packages/server/src/routes/index.ts`                                                      | Registers the board and Director routes                                                           |
| `packages/server/src/routes/generate.routes.ts`                                            | Sends in-scene pins, their captions and the bonds note with the reply                             |
| `packages/client/src/components/chat/ForkBoardStrip.tsx`                                   | Bonds button too                                                                                  |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Mounts Fix this part and the slop highlighter; passes the date to the weather                     |
| `packages/server/src/routes/index.ts`                                                      | Registers the Fix this part route                                                                 |
| `packages/client/src/components/chat/CyoaChoices.tsx`                                      | Readable controls and choices                                                                     |
| `packages/server/src/services/storage/chats.storage.ts`                                    | Clears a chat's board and bonds when it, or its whole branch group, goes                          |
| `packages/server/src/services/storage/characters.storage.ts`                               | Clears the persona's board when a persona goes                                                    |
| `packages/client/src/lib/weather-renderer.ts`                                              | Batched rain drawing                                                                              |
| `packages/client/src/workers/weather-effects.worker.ts`                                    | Draws the field in one pass, no per-particle allocation                                           |
| `packages/client/src/components/chat/WeatherEffects.tsx`                                   | Same, on the non-worker path; passes the date for seasons                                         |
| `packages/client/src/lib/weather-renderer.ts`                                              | New weather kinds, the weather rules, seasons, shared particle step                               |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | In-scene strip                                                                                    |
| `packages/client/src/components/chat/ChatInput.tsx`                                        | Director button (and the Spark button)                                                            |
| `packages/server/src/routes/generate.routes.ts`                                            | Saves which agent made the choices                                                                |
| `packages/server/src/routes/generate/retry-agents-route.ts`                                | Same, for re-rolled choices                                                                       |
| `packages/shared/src/schemas/lorebook.schema.ts`                                           | Whole-word default                                                                                |
| `packages/server/src/services/storage/lorebooks.storage.ts`                                | Whole-word default                                                                                |
| `packages/server/src/routes/chats.routes.ts`                                               | A branch copies the board and the bonds                                                           |
| `packages/client/src/components/chat/ChatInput.tsx`                                        | The action row is one scrolling row of pills, led by the fork's own buttons                       |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | Hides "Add to lorebook" when it is switched off                                                   |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Hands the board pills to the action row instead of its own strip                                  |
| `packages/client/src/features/tracker-panel/components/sections/CharacterTrackerPanel.tsx` | Option A cards, one per row                                                                       |
| `packages/client/src/features/tracker-panel/components/sections/PersonaInventoryPanel.tsx` | Persona stats always as rings                                                                     |
| `packages/client/src/features/tracker-panel/components/controls/StatGauge.tsx`             | A word under each ring                                                                            |
| `packages/shared/src/index.ts`                                                             | Exports the relationship tracker's shapes                                                         |
| `packages/client/src/components/chat/ChatImageLightbox.tsx`                                | Pin from chat button in the image viewer                                                          |
| `packages/client/src/components/chat/WeatherEffects.tsx`                                   | Weather panel tuning, tint and sounds                                                             |
| `packages/client/src/workers/weather-effects.worker.ts`                                    | Weather panel speed, size and sun position                                                        |
| `packages/client/src/lib/weather-renderer.ts`                                              | Shooting stars, size scaling, sun position override                                               |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Feeds the weather panel's picks to the weather                                                    |
| `packages/server/src/routes/generate.routes.ts`                                            | Lifts a leaked Task plan into thinking; notices a reply cut short by thinking                     |
| `packages/server/src/services/generation/empty-response-reason.ts`                         | Names a blocked reply as blocked                                                                  |
| `packages/client/src/hooks/use-generate.ts`                                                | The cut-short warning; the phone agent after a reply                                              |
| `packages/client/src/hooks/use-apply-regex.ts`                                             | Skips scripts that wait for a reply to finish                                                     |
| `packages/client/src/components/chat/ChatMessage.tsx`                                      | Passes those scripts while a reply streams                                                        |
| `packages/client/src/components/agents/RegexScriptEditor.tsx`                              | The wait-until-finished checkbox                                                                  |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | Passes portraits to the People panel                                                              |
| `packages/client/src/components/chat/ConversationMessage.tsx`                              | Wait-until-finished regex in Conversation mode                                                    |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | The Director's dialog lets the panel fill a phone screen                                          |
| `scripts/regressions/agent-runtime.regression.ts`                                          | Expects the tracker's result type at the end of the list                                          |
| `scripts/regressions/weather-effects-suspended-repaint.regression.ts`                      | Knows the shared field helper                                                                     |
| `packages/client/src/stores/agent.store.ts`                                                | Remembers which choice agent made the choices on screen                                           |
| `packages/server/src/routes/generate/retry-agents-route.ts`                                | Passes the reply to the tracker update, so a re-roll replaces its move                            |
| `packages/client/src/components/chat/RoleplayHUDPanels.tsx`                                | Persona card, Edit stats and Relationships in the Player & Tracker popup                          |
| `packages/client/src/features/tracker-panel/components/TrackerSectionList.tsx`             | Persona card and the Relationships section                                                        |
| `packages/client/src/features/tracker-panel/components/sections/PersonaInventoryPanel.tsx` | Shows the persona card, with Edit stats for the stat editor                                       |
| `packages/client/src/features/tracker-panel/components/sections/WorldForecastTile.tsx`     | Opens the weather panel                                                                           |
| `packages/client/src/components/layout/CustomThemeInjector.tsx`                            | Mounts the theme effect switches                                                                  |
| `packages/client/src/main.tsx`                                                             | Loads `styles/fork.css`                                                                           |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | Opens fork panels from the tracker; passes the persona and cast to the board                      |
| `packages/client/src/components/chat/CyoaChoices.tsx`                                      | Compact choices that open, and a ✕ to put them away                                               |
| `packages/client/src/hooks/use-generate.ts`                                                | Re-reads People after each reply                                                                  |
| `packages/server/src/services/generation/lorebook-image-prompt.ts`                         | Optional heading for the board's pictures                                                         |
| `packages/server/src/routes/generate.routes.ts`                                            | Mentioned pins, names, the persona's today line and the pairs note                                |
| `packages/shared/src/schemas/gm-verb-table.schema.ts`                                      | Reserves the `fork` chat-metadata namespace                                                       |
| `packages/server/src/routes/index.ts`                                                      | Registers the closet routes                                                                       |
| `packages/client/src/components/chat/ChatArea.tsx`                                         | Names for the Director's milestone chips                                                          |
| `packages/server/src/services/llm/providers/openai.provider.ts`                            | Mid-stream gateway errors fail the reply                                                          |
| `packages/server/src/services/agents/agent-executor.ts`                                    | A truncated agent reply is retried, not repaired                                                  |
| `packages/server/src/routes/generate/retry-agents-route.ts`                                | Patches map keys instead of rewriting metadata                                                    |
| `packages/server/src/routes/prompts.routes.ts`                                             | Section reorder keeps unlisted sections                                                           |
| `packages/server/src/services/import/st-chat.importer.ts`                                  | Exported character ids are checked                                                                |
| `packages/server/src/services/import/st-lorebook.importer.ts`                              | V2 character_book extensions                                                                      |
| `packages/server/src/services/storage/characters.storage.ts`                               | Character delete clears bonds and pairs; persona board after the delete                           |
| `packages/server/src/services/storage/chats.storage.ts`                                    | Reply delete takes back its relationship run                                                      |
| `packages/client/src/components/chat/ChatMessage.tsx`                                      | Summary taps, damaged extra data                                                                  |
| `packages/client/src/lib/chat-html.ts`                                                     | Allows `open` on `<details>`                                                                      |
| `packages/client/src/components/chat/ChatInput.tsx`                                        | IME Enter, Send/Stop label                                                                        |
| `packages/client/src/hooks/use-game-state-patcher.ts`                                      | Agent updates keep locks and untouched edits                                                      |
| `packages/client/src/components/agents/RegexScriptEditor.tsx`                              | Saves before leaving                                                                              |
| `packages/client/src/components/presets/PresetEditor.tsx`                                  | Option and section edits are not lost                                                             |
| `packages/client/src/features/tracker-panel/components/controls/SectionControls.tsx`       | Bigger buttons on touch                                                                           |
| `packages/server/src/routes/generate.routes.ts`                                            | Starts the history at the current chapter; recaps in the summary slot (or the fork note)          |
| `packages/server/src/services/storage/chats.storage.ts`                                    | An edit or swipe inside a finished chapter marks its recap out of date                            |
| `packages/server/src/routes/chats.routes.ts`                                               | A branch copies the chapters it fully contains                                                    |
| `packages/server/src/routes/index.ts`                                                      | Registers the chapters routes                                                                     |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Chapter rows, the chapter marker, split mode and the Chapter pill                                 |
| `packages/client/src/components/chat/RoleplayHUDPanels.tsx`                                | Board things the persona holds, in the card's Holding list                                        |
| `packages/client/src/features/tracker-panel/components/TrackerSectionList.tsx`             | Same, for the tracker panel's persona card                                                        |
| `packages/server/src/routes/fork-board.routes.ts`                                          | Name and details on PATCH; the album's add and remove routes                                      |
| `packages/server/src/services/board/fork-board-pins.ts`                                    | Name and details columns, the merge, and what follows the story                                   |
| `packages/server/src/services/generation/fork-board-prompt.ts`                             | Per-category wording for the model                                                                |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Mounts the story light; passes the place's season to the weather                                  |
| `packages/client/src/components/chat/WeatherEffects.tsx`                                   | Takes a season; the story light switch never rebuilds the canvas                                  |
| `packages/client/src/lib/weather-renderer.ts`                                              | A season from the place, after one named in the weather line                                      |
| `packages/server/src/routes/index.ts`                                                      | Registers the season route                                                                        |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | The Phone pill and the text cards after the message they followed                                 |
| `packages/server/src/routes/generate.routes.ts`                                            | The phone block in the fork note                                                                  |
| `packages/client/src/hooks/use-generate.ts`                                                | Runs the phone agent after the saved reply                                                        |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | Only your own phone's texts and calls show in the chat                                            |
| `packages/client/src/components/chat/ChatRoleplaySurface.tsx`                              | The Peek chip under the reply that left a phone within reach                                      |
| `packages/server/src/routes/generate.routes.ts`                                            | What you saw on a character's phone, in the phone block                                           |
| `packages/server/src/routes/generate.routes.ts`                                            | Your phone contacts, in the phone block                                                           |
| `packages/server/src/routes/fork-fix.routes.ts`                                            | Fix this part takes a phone text as its target                                                    |
| `packages/server/src/routes/chats.routes.ts`                                               | A branch writes the phone's memory of its own replies                                             |

## Known upstream issue kept as is

Preset conditions like `{{#if custom_toggles contains "VOICE"}}` match partial text, so `VOICE` also matches
`VOICE2`. Changing `contains` would change every other preset and lorebook condition, and presets shared with
regular Marinara users have to work there too, so the fork keeps upstream behavior. Write conditions with
`not contains` guards, or report it upstream.
