// ──────────────────────────────────────────────
// Fork: Fix this part, and the slop highlighter
// ──────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Plus, RotateCcw, WandSparkles, X } from "lucide-react";
import { useTranslation as useUiTranslation } from "react-i18next";
import { HelpTooltip } from "../ui/HelpTooltip";
import { toast } from "sonner";
import { api } from "../../lib/api-client";
import { showConfirmDialog } from "../../lib/app-dialogs";
import { Modal } from "../ui/Modal";
import { cn } from "../../lib/utils";
import { useUIStore } from "../../stores/ui.store";
import { useForkSlopStore } from "../../stores/fork-slop.store";
import {
  autoFixPassages,
  findSlopMatches,
  issuesAdded,
  issuesLeft,
  locateEditorFlags,
  locatePassage,
  passageOccurrence,
  replacePassage,
  applyKeptFixes,
  replacePassages,
  rewriteProblem,
  sentenceAround,
  settleRestatedNeighbors,
  withoutTags,
  type RewriteProblem,
} from "../../lib/fork/slop";
import { SLOP_CHECKS, findShapeMatches, type SlopCheck, type SlopIssue } from "../../lib/fork/slop-shapes";
import { isChatProvider } from "@marinara-engine/shared";
import { useConnections } from "../../hooks/use-connections";
import { FORK_JOBS, useForkJobModels, useSetForkJobModels } from "../../hooks/use-fork-job-models";
import { isSingleWordSelection } from "../../lib/fork/sentence-range";
import { useBackDismiss } from "../../hooks/use-back-dismiss";
import { FORK_SWITCH_CLASS } from "../../lib/fork/switch";
import { isModalOverlayOpen } from "../../lib/layer-stack";

type MessageLike = { id: string; role: string; content: string };

interface Props {
  chatId: string;
  messages: readonly MessageLike[] | undefined;
  onEdit: (messageId: string, content: string) => void | Promise<void>;
  /** A reply is being written; nothing is fixed until it is done. */
  busy: boolean;
}

/** A passage picked on screen, before it is matched to the stored reply. */
interface Picked {
  messageId: string;
  text: string;
  rect: { top: number; bottom: number; left: number; width: number };
  /** Where it sits on screen, so it can glow while the sheet is open. */
  range: Range;
}

/** A passage matched to the stored reply, ready to rewrite. */
interface FixTarget {
  messageId: string;
  start: number;
  end: number;
  original: string;
  /** The passage as drawn on screen, lit up while the sheet is open. */
  glow: Range | null;
}

/** A slop mark on screen, kept so a tap on it can be traced back to its sentence. */
interface SlopMark {
  range: Range;
  content: Element;
  messageId: string;
  text: string;
  start: number;
  end: number;
}

/** The last automatic fix, kept so it can be looked over and each change undone on its own. */
interface AutoFixReview {
  messageId: string;
  original: string;
  swaps: Array<{
    start: number;
    end: number;
    replacement: string;
    phrases: string[];
    issues: SlopIssue[];
    stillHas: SlopIssue[];
  }>;
  /** Which fixes are in the reply right now. */
  kept: boolean[];
  /** Sentences that were flagged but left as they were, and why. */
  missed: Array<{
    start: number;
    end: number;
    phrases: string[];
    issues: SlopIssue[];
    reason: RewriteProblem;
  }>;
}

/** The pattern checks that are on: every one the writer hasn't turned off. */
function checksOn(checksOff: readonly SlopCheck[]): SlopCheck[] {
  return SLOP_CHECKS.filter((check) => !checksOff.includes(check));
}

/** What a sentence was flagged for, as one short label for the review. */
function issueLabel(issue: SlopIssue, localizeUi: (key: string, options?: Record<string, unknown>) => string): string {
  const quoted = issue.text.length > 48 ? `${issue.text.slice(0, 46).trim()}…` : issue.text;
  if (issue.kind === "phrase") return `“${quoted}”`;
  if (issue.kind === "editor") {
    return localizeUi("ui.chat.forkfix.issueEditor", {
      rule: issue.rule || localizeUi("ui.chat.forkfix.issueEditorNoRule"),
      note: issue.note || quoted,
    });
  }
  return localizeUi("ui.chat.forkfix.issueCheck", {
    check: localizeUi(`ui.chat.forkfix.check.${issue.kind}`),
    text: quoted,
  });
}

/** What a rewrite added, worded for the fix model as a note on its second try. */
function asSecondTry(issue: SlopIssue): SlopIssue {
  return {
    kind: "editor",
    text: issue.text,
    note: `a first rewrite of this sentence brought in "${issue.text.slice(0, 80)}"; fix it in plainer words, without that or anything like it`,
  };
}

/** The same for a rewrite that broke something other than style. */
const SECOND_TRY_NOTES: Record<Exclude<RewriteProblem, "noAnswer" | "newSlop">, string> = {
  tag: "a first rewrite changed the HTML around this sentence; return the sentence with no tags added",
  notes: "a first rewrite broke this thought's shape; keep it one line inside its own pair of quotation marks",
  marks:
    "a first rewrite lost or added a quotation mark or asterisk; keep each one exactly where it is, and a spoken line stays a spoken line",
  repeats: "a first rewrite also retold the lines around this sentence; return this one sentence and nothing else",
};

/** What a reply is remembered by once it has been through the pass. */
const checkedKey = (id: string, content: string) => `${id}:${content.length}:${content.slice(-40)}`;

const HIGHLIGHT_NAME = "fork-slop";
const TARGET_HIGHLIGHT_NAME = "fork-fix-target";
const ROLEPLAY_ROOT = '[data-chat-mode="roleplay"]';

const QUICK_FIX_KEYS = [
  "ui.chat.forkfix.quickLessCliche",
  "ui.chat.forkfix.quickInCharacter",
  "ui.chat.forkfix.quickShorter",
  "ui.chat.forkfix.quickShowDontTell",
] as const;

type HighlightRegistry = { set: (name: string, value: unknown) => void; delete: (name: string) => void };

function highlightRegistry(): HighlightRegistry | null {
  const registry = (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)?.highlights;
  return registry && typeof (globalThis as { Highlight?: unknown }).Highlight === "function" ? registry : null;
}

function elementOf(node: Node | null): Element | null {
  return node instanceof Element ? node : (node?.parentElement ?? null);
}

/** The text node and offset under a point, in whichever form this browser offers it. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const position = doc.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** One message's rendered text, and a way back from an offset in it to a point in the page. */
function renderedText(content: Element) {
  const nodes: Array<{ node: Text; from: number }> = [];
  let text = "";
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push({ node: node as Text, from: text.length });
    text += (node as Text).data;
  }
  const locate = (offset: number, isEnd: boolean) => {
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const entry = nodes[index]!;
      if (offset > entry.from || (!isEnd && offset === entry.from)) {
        return { node: entry.node, offset: Math.min(offset - entry.from, entry.node.data.length) };
      }
    }
    return nodes[0] ? { node: nodes[0].node, offset: 0 } : null;
  };
  const rangeFor = (start: number, end: number): Range | null => {
    const from = locate(start, false);
    const to = locate(end, true);
    if (!from || !to) return null;
    const range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    return range;
  };
  return { text, rangeFor, nodes };
}

/**
 * Rendered notes, ledger and planning panels (the regex pack draws them as <details> and data-uw
 * blocks). Their text isn't story: the automatic pass never touches it, so it gets no marks either.
 */
const NOT_STORY_ON_SCREEN = "details, [data-uw]";

/** Which copy of the passage the reader picked, counted in the reply as shown. */
function occurrenceOf(glow: Range | null, passage: string): number {
  const content = glow ? elementOf(glow.startContainer)?.closest(".mari-message-content") : null;
  if (!glow || !content) return 0;
  const before = document.createRange();
  before.setStart(content, 0);
  before.setEnd(glow.startContainer, glow.startOffset);
  return passageOccurrence(renderedText(content).text, before.toString().length, passage);
}

/** Ranges for every listed phrase, and every enabled pattern check, in one message's rendered text. */
function marksIn(
  content: Element,
  messageId: string,
  phrases: readonly string[],
  checks: readonly SlopCheck[],
): SlopMark[] {
  const { text, rangeFor, nodes } = renderedText(content);
  const marks: SlopMark[] = [];
  // Italics on screen are a character's thoughts, which the checks read as their own voice.
  const voiced = new Uint8Array(text.length);
  const notStory = new Uint8Array(text.length);
  for (const { node, from } of nodes) {
    const parent = node.parentElement;
    const inItalics = parent?.closest("em, i");
    const inNotes = parent?.closest(NOT_STORY_ON_SCREEN);
    if (inItalics && content.contains(inItalics)) voiced.fill(1, from, from + node.data.length);
    if (inNotes && content.contains(inNotes)) notStory.fill(1, from, from + node.data.length);
  }
  const found = [
    ...findSlopMatches(text, phrases),
    // An echo needs the writer's turn, which the highlighter doesn't read; the automatic pass checks it.
    ...findShapeMatches(
      text,
      checks.filter((check) => check !== "noEcho"),
      voiced,
    ),
  ];
  for (const match of found) {
    if (notStory[match.start]) continue;
    const range = rangeFor(match.start, match.end);
    if (range) marks.push({ range, content, messageId, text, start: match.start, end: match.end });
  }
  return marks;
}

export function ForkFixPart({ chatId, messages, onEdit, busy }: Props) {
  const { t: localizeUi } = useUiTranslation();
  const debugMode = useUIStore((s) => s.debugMode);
  const highlight = useForkSlopStore((s) => s.highlight);
  const lorebookButtonOn = useForkSlopStore((s) => s.lorebookButton);
  const phrases = useForkSlopStore((s) => s.phrases);
  const listOpen = useForkSlopStore((s) => s.listOpen);
  const setListOpen = useForkSlopStore((s) => s.setListOpen);
  const autoFix = useForkSlopStore((s) => s.autoFix);
  const fixConnectionId = useForkSlopStore((s) => s.fixConnectionId);
  const checksOff = useForkSlopStore((s) => s.checksOff);
  const scan = useForkSlopStore((s) => s.scan);
  const scanConnectionId = useForkSlopStore((s) => s.scanConnectionId);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [target, setTarget] = useState<FixTarget | null>(null);
  const [instruction, setInstruction] = useState("");
  const [replacement, setReplacement] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const holdTargetRef = useRef(false);
  holdTargetRef.current = replacement !== null || rewriting;
  const [saving, setSaving] = useState(false);
  const [showBefore, setShowBefore] = useState(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const marksRef = useRef<SlopMark[]>([]);

  const replyById = useCallback(
    (messageId: string) => messagesRef.current?.find((message) => message.id === messageId && message.role !== "user"),
    [],
  );

  // Open the editor on a passage of the stored reply. A passage the stored text does not contain
  // (a display-only regex rewrote it) cannot be fixed safely, so it says so instead.
  const openFix = useCallback(
    (messageId: string, passage: string, glow: Range | null) => {
      const reply = replyById(messageId);
      const found = reply ? locatePassage(reply.content, passage, occurrenceOf(glow, passage)) : null;
      if (!reply || !found) {
        toast.error(localizeUi("ui.chat.forkfix.couldNotFindPassage"));
        return;
      }
      setTarget({ messageId, ...found, original: reply.content.slice(found.start, found.end), glow });
      setReplacement(null);
      setInstruction("");
      setPicked(null);
      document.getSelection()?.removeAllRanges();
    },
    [localizeUi, replyById],
  );

  // ── The automatic pass: when a reply finishes, the sentences holding listed phrases are fixed ──
  // One call rewrites them all; the reply is spliced through the normal message edit, and a toast
  // offers a review of every change (before and after, each one undoable). A rewrite that changed a tag is dropped, and nothing is spliced into a reply that
  // changed while the fix ran. Each finished reply (id and text) is checked once.
  const [review, setReview] = useState<AutoFixReview | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);
  const wasBusyRef = useRef(busy);
  const autoCheckedRef = useRef(new Set<string>());
  // The latest settings, read when the pass runs: a re-render must not cancel a pass under way.
  const autoSettings = {
    autoFix,
    phrases,
    fixConnectionId,
    checksOff,
    scan,
    scanConnectionId,
    chatId,
    debugMode,
    onEdit,
    localizeUi,
  };
  const autoRef = useRef(autoSettings);
  autoRef.current = autoSettings;
  useEffect(() => {
    const finished = wasBusyRef.current && !busy;
    wasBusyRef.current = busy;
    const {
      autoFix,
      phrases,
      fixConnectionId,
      checksOff,
      scan,
      scanConnectionId,
      chatId,
      debugMode,
      onEdit,
      localizeUi,
    } = autoRef.current;
    const checks = checksOn(checksOff);
    if (!finished || !autoFix || (phrases.length === 0 && checks.length === 0 && !scan)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // The saved reply reaches the message list a moment after streaming stops, so wait until the
    // newest reply has its real id and has held still for one check.
    let lastSeen = "";
    let waits = 0;
    const settled = () => {
      const list = messagesRef.current ?? [];
      const newest = list[list.length - 1];
      if (!newest || newest.role === "user" || newest.id.startsWith("__")) return null;
      const seen = `${newest.id}:${newest.content}`;
      const still = seen === lastSeen;
      lastSeen = seen;
      return still ? newest : null;
    };
    const run = async () => {
      if (cancelled) return;
      const reply = settled();
      if (!reply) {
        waits += 1;
        if (waits < 12) timer = setTimeout(() => void run(), 700);
        return;
      }
      const key = checkedKey(reply.id, reply.content);
      if (autoCheckedRef.current.has(key)) return;
      autoCheckedRef.current.add(key);
      const original = reply.content;
      // The writer's turn this reply answered, for the echo check.
      const list = messagesRef.current ?? [];
      const at = list.findIndex((message) => message.id === reply.id);
      const previousTurn =
        [...list.slice(0, at < 0 ? list.length : at)].reverse().find((message) => message.role === "user")?.content ??
        null;
      const options = { checks, previousTurn };
      let toastId: string | number | undefined;
      // The editor's read goes first, so everything it flags is fixed in the same pass. If it fails,
      // the pass goes on with what the list and the patterns found.
      let editor: ReturnType<typeof locateEditorFlags> = [];
      let read = false;
      if (scan) {
        toastId = toast.loading(localizeUi("ui.chat.forkfix.scanning"));
        try {
          const result = await api.post<{ flags: Array<{ rule: string; note: string; quote: string }> }>(
            "/fork-fix/scan",
            { chatId, messageId: reply.id, connectionId: scanConnectionId ?? fixConnectionId, debugMode },
          );
          editor = locateEditorFlags(original, result.flags ?? []);
          read = true;
        } catch (error) {
          console.warn("[fork-fix] The editor's read failed; fixing what the checks found", error);
          // The failure takes over the loading toast, so the fixing toast after it starts fresh.
          toast.warning(localizeUi("ui.chat.forkfix.scanFailed"), { id: toastId, duration: 6000 });
          toastId = undefined;
        }
        if (cancelled) {
          // Not checked after all, so the pass that follows this one still gets to it.
          autoCheckedRef.current.delete(key);
          // dismiss() with no id would clear every toast on screen.
          if (toastId !== undefined) toast.dismiss(toastId);
          return;
        }
      }
      const passages = autoFixPassages(original, phrases, { ...options, editor });
      if (passages.length === 0) {
        // "Clean" only when the editor actually read it; a failed read already said so.
        if (read && toastId !== undefined) {
          toast.success(localizeUi("ui.chat.forkfix.scanClean"), { id: toastId, duration: 4000 });
        }
        return;
      }
      const count = passages.length;
      toastId = toast.loading(
        localizeUi("ui.chat.forkfix.autoFixing", { count }),
        toastId === undefined ? {} : { id: toastId },
      );
      try {
        const ask = async (wanted: typeof passages, again = false) => {
          const data = await api.post<{
            replacements: Array<{ start: number; end: number; replacement: string | null }>;
          }>("/fork-fix/auto", {
            chatId,
            messageId: reply.id,
            passages: wanted.map((passage) => ({
              ...passage,
              expected: original.slice(passage.start, passage.end),
            })),
            avoid: phrases,
            connectionId: fixConnectionId,
            debugMode,
            again,
          });
          return new Map(data.replacements.map((swap) => [swap.start, swap.replacement]));
        };
        // One failed call (a provider hiccup) used to leave the whole reply as it was.
        const answers = await ask(passages).catch(() => ask(passages));
        // A rewrite can lose one cliché and bring in another, retell the line next to it or drop a quote
        // mark. Those sentences get a second try that is told what went wrong, and one that still does
        // it is not used.
        const problemOf = (passage: (typeof passages)[number]) =>
          rewriteProblem(original, { ...passage, replacement: answers.get(passage.start) ?? "" }, phrases, checks);
        const spoiled = passages.flatMap((passage) => {
          const problem = problemOf(passage);
          if (problem === null || problem === "noAnswer") return [];
          const notes =
            problem === "newSlop"
              ? issuesAdded(
                  original,
                  { ...passage, replacement: answers.get(passage.start) ?? "" },
                  phrases,
                  checks,
                ).map(asSecondTry)
              : [{ kind: "editor" as const, text: "", note: SECOND_TRY_NOTES[problem] }];
          // First in line, since the server reads only so many.
          return [{ ...passage, issues: [...notes, ...passage.issues] }];
        });
        if (spoiled.length > 0) {
          const second = await ask(spoiled, true).catch(() => new Map<number, string | null>());
          for (const [start, replacement] of second) if (replacement?.trim()) answers.set(start, replacement);
        }
        const rewrites: Array<(typeof passages)[number] & { replacement: string }> = [];
        const missed: AutoFixReview["missed"] = [];
        for (const passage of passages) {
          const problem = problemOf(passage);
          if (problem === null) rewrites.push({ ...passage, replacement: answers.get(passage.start) ?? "" });
          else missed.push({ ...passage, reason: problem });
        }
        // A rewrite that took in the sentence next to it replaces that one too, so it isn't told twice.
        // One that can't take its place isn't used.
        const settled = settleRestatedNeighbors(original, rewrites);
        const swaps: AutoFixReview["swaps"] = settled.swaps.map((swap) => ({
          ...swap,
          stillHas: issuesLeft(original, swap, phrases, swap.issues),
        }));
        missed.push(...settled.repeats.map((passage) => ({ ...passage, reason: "repeats" as const })));
        missed.sort((left, right) => left.start - right.start);
        const now = replyById(reply.id);
        if (!now || now.content !== original) {
          toast.dismiss(toastId);
          return;
        }
        if (swaps.length > 0) {
          const fixed = replacePassages(original, swaps);
          // The fixed reply counts as checked, or the next thing to finish in this chat would fix it again.
          autoCheckedRef.current.add(checkedKey(reply.id, fixed));
          await onEdit(reply.id, fixed);
        }
        setReview({ messageId: reply.id, original, swaps, kept: swaps.map(() => true), missed });
        const reviewAction = { label: localizeUi("ui.chat.forkfix.review"), onClick: () => setReviewOpen(true) };
        if (swaps.length === 0) {
          toast.error(localizeUi("ui.chat.forkfix.autoFixNone", { count: missed.length }), {
            id: toastId,
            duration: 10_000,
            action: reviewAction,
          });
        } else if (missed.length > 0 || swaps.some((swap) => swap.stillHas.length > 0)) {
          toast.warning(
            localizeUi("ui.chat.forkfix.autoFixedPartly", { fixed: swaps.length, total: passages.length }),
            { id: toastId, duration: 10_000, action: reviewAction },
          );
        } else {
          toast.success(localizeUi("ui.chat.forkfix.autoFixed", { count: swaps.length }), {
            id: toastId,
            duration: 10_000,
            action: reviewAction,
          });
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : localizeUi("ui.chat.forkfix.autoFixFailed"), {
          id: toastId,
        });
      }
    };
    timer = setTimeout(() => void run(), 700);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [busy, replyById]);

  // A review change is only made onto the reply as the review last left it; anything written since stays.
  const applyReview = async (kept: boolean[]) => {
    if (!review || reviewSaving) return;
    const current = replyById(review.messageId)?.content;
    if (current !== applyKeptFixes(review.original, review.swaps, review.kept)) {
      toast.error(localizeUi("ui.chat.forkfix.replyChanged"));
      return;
    }
    setReviewSaving(true);
    try {
      const next = applyKeptFixes(review.original, review.swaps, kept);
      autoCheckedRef.current.add(checkedKey(review.messageId, next));
      await onEdit(review.messageId, next);
      setReview({ ...review, kept });
    } catch {
      toast.error(localizeUi("ui.chat.forkfix.couldNotSave"));
    } finally {
      setReviewSaving(false);
    }
  };
  useBackDismiss(reviewOpen, () => setReviewOpen(false));

  // ── Picking a passage: a selection inside one reply shows the button ──
  useEffect(() => {
    let frame = 0;
    const read = () => {
      const selection = document.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return setPicked(null);
      const range = selection.getRangeAt(0);
      const content = elementOf(range.startContainer)?.closest(".mari-message-content");
      if (!content || content !== elementOf(range.endContainer)?.closest(".mari-message-content")) {
        return setPicked(null);
      }
      if (!content.closest(ROLEPLAY_ROOT)) return setPicked(null);
      const messageId = content.closest("[data-message-id]")?.getAttribute("data-message-id") ?? "";
      const text = selection.toString();
      if (!messageId || !replyById(messageId) || text.trim().length < 2) return setPicked(null);
      const box = range.getBoundingClientRect();
      if (box.bottom < 0 || box.top > window.innerHeight) return setPicked(null);
      setPicked({
        messageId,
        text,
        rect: { top: box.top, bottom: box.bottom, left: box.left, width: box.width },
        range: range.cloneRange(),
      });
    };
    const onChange = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    document.addEventListener("selectionchange", onChange);
    window.addEventListener("scroll", onChange, true);
    window.addEventListener("resize", onChange);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", onChange);
      window.removeEventListener("scroll", onChange, true);
      window.removeEventListener("resize", onChange);
    };
  }, [replyById]);

  // ── On a phone, a long-pressed word grows to its sentence, so Fix this part opens on the sentence ──
  useEffect(() => {
    if (!matchMedia("(pointer: coarse)").matches) return;
    let pressedAt = 0;
    let grown = false;
    const onTouch = () => {
      pressedAt = Date.now();
      grown = false;
    };
    const onChange = () => {
      // Once per press, and only right after one: dragging the handles afterwards is left alone.
      if (grown || Date.now() - pressedAt > 1500) return;
      const selection = document.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const node = range.startContainer;
      if (node !== range.endContainer || node.nodeType !== Node.TEXT_NODE) return;
      if (!elementOf(node)?.closest(".mari-message-content")?.closest(ROLEPLAY_ROOT)) return;
      if (!isSingleWordSelection(selection.toString())) return;
      const bounds = sentenceAround(node.textContent ?? "", range.startOffset, range.endOffset);
      grown = true;
      const sentence = document.createRange();
      sentence.setStart(node, bounds.start);
      sentence.setEnd(node, bounds.end);
      selection.removeAllRanges();
      selection.addRange(sentence);
    };
    document.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("selectionchange", onChange);
    return () => {
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("selectionchange", onChange);
    };
  }, []);

  // ── The highlighter: marks drawn by the browser over the text, so the message is never changed ──
  useEffect(() => {
    const registry = highlightRegistry();
    if (!registry) return;
    const checks = checksOn(checksOff);
    if (!highlight || (phrases.length === 0 && checks.length === 0)) {
      registry.delete(HIGHLIGHT_NAME);
      marksRef.current = [];
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scan = () => {
      const marks: SlopMark[] = [];
      for (const row of document.querySelectorAll(`${ROLEPLAY_ROOT} [data-message-id]`)) {
        const messageId = row.getAttribute("data-message-id") ?? "";
        if (!replyById(messageId)) continue;
        for (const content of row.querySelectorAll(".mari-message-content")) {
          marks.push(...marksIn(content, messageId, phrases, checks));
        }
      }
      marksRef.current = marks;
      const HighlightCtor = (globalThis as unknown as { Highlight: new (...ranges: Range[]) => unknown }).Highlight;
      registry.set(HIGHLIGHT_NAME, new HighlightCtor(...marks.map((mark) => mark.range)));
    };
    scan();
    // A reply streams in a token at a time, so wait for the page to settle before scanning again.
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 300);
    });
    const root = document.querySelector(ROLEPLAY_ROOT);
    if (root) observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
      registry.delete(HIGHLIGHT_NAME);
      marksRef.current = [];
    };
  }, [highlight, phrases, checksOff, replyById]);

  // ── Tapping a mark opens the fixer on its sentence ──
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // A rewrite waiting to be used is not thrown away by tapping another mark.
      if (busy || holdTargetRef.current || marksRef.current.length === 0) return;
      const selection = document.getSelection();
      if (selection && !selection.isCollapsed) return;
      const caret = caretAt(event.clientX, event.clientY);
      if (!caret) return;
      const hit = marksRef.current.find((mark) => {
        try {
          return mark.range.isPointInRange(caret.node, caret.offset);
        } catch {
          return false;
        }
      });
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      const sentence = sentenceAround(hit.text, hit.start, hit.end);
      openFix(
        hit.messageId,
        hit.text.slice(sentence.start, sentence.end),
        renderedText(hit.content).rangeFor(sentence.start, sentence.end),
      );
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [busy, openFix]);

  // ── While the sheet is open, the passage glows in the reply, which is scrolled up above the sheet ──
  const glow = target?.glow ?? null;
  useEffect(() => {
    const registry = highlightRegistry();
    if (!glow) return;
    const HighlightCtor = (globalThis as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (registry && HighlightCtor) registry.set(TARGET_HIGHLIGHT_NAME, new HighlightCtor(glow));
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    elementOf(glow.startContainer)?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
    return () => registry?.delete(TARGET_HIGHLIGHT_NAME);
  }, [glow]);

  const closeSheet = useCallback(() => {
    if (!saving) setTarget(null);
  }, [saving]);
  // The phone's back button closes the sheet, the way it closes Marinara's own dialogs.
  useBackDismiss(Boolean(target), closeSheet);
  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      // Escape that cancels typing in an IME, or closes a dialog opened over the sheet, is not for us.
      if (event.key !== "Escape" || event.isComposing || isModalOverlayOpen()) return;
      closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, closeSheet]);

  const rewrite = async () => {
    if (!target || rewriting) return;
    setRewriting(true);
    try {
      const data = await api.post<{ replacement: string }>("/fork-fix/part", {
        chatId,
        messageId: target.messageId,
        start: target.start,
        end: target.end,
        expected: target.original,
        instruction,
        avoid: phrases,
        connectionId: fixConnectionId,
        debugMode,
      });
      setReplacement(data.replacement);
      setShowBefore(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : localizeUi("ui.chat.forkfix.couldNotRewrite"));
    } finally {
      setRewriting(false);
    }
  };

  const accept = async () => {
    if (!target || replacement === null || saving) return;
    const reply = replyById(target.messageId);
    // Never splice into a reply that changed underneath the fixer.
    if (!reply || reply.content.slice(target.start, target.end) !== target.original) {
      toast.error(localizeUi("ui.chat.forkfix.replyChanged"));
      return;
    }
    setSaving(true);
    try {
      await onEdit(target.messageId, replacePassage(reply.content, target.start, target.end, replacement));
      setTarget(null);
      toast.success(localizeUi("ui.chat.forkfix.fixed"));
    } catch {
      toast.error(localizeUi("ui.chat.forkfix.couldNotSave"));
    } finally {
      setSaving(false);
    }
  };

  // Marinara's own "Add to lorebook" button sits just under a selection of up to 200 characters,
  // centred the same way; this one stacks under it, or takes its place when it is not shown.
  const lorebookButtonShown =
    lorebookButtonOn && picked ? picked.text.replace(/\s+/g, " ").trim().length <= 200 : false;
  const buttonTop = picked ? Math.min(picked.rect.bottom + (lorebookButtonShown ? 52 : 8), window.innerHeight - 52) : 0;
  const buttonLeft = picked
    ? Math.min(Math.max(picked.rect.left + picked.rect.width / 2, 80), window.innerWidth - 80)
    : 0;

  return (
    <>
      <style>{`::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(255, 170, 40, 0.22); text-decoration: underline wavy rgba(255, 150, 30, 0.9); text-underline-offset: 3px; }
::highlight(${TARGET_HIGHLIGHT_NAME}) { background-color: color-mix(in srgb, var(--primary) 38%, transparent); color: var(--foreground); }`}</style>

      {picked &&
        !busy &&
        !target &&
        createPortal(
          <button
            type="button"
            // Keep the selection: a press that cleared it would lose what was picked.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => openFix(picked.messageId, picked.text, picked.range)}
            style={{ top: buttonTop, left: buttonLeft }}
            className="fixed z-[9998] flex min-h-8 -translate-x-1/2 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--primary)] px-3.5 text-[0.8125rem] font-bold text-[var(--primary-foreground)] shadow-lg shadow-black/30"
          >
            <WandSparkles size="0.875rem" />
            {localizeUi("ui.chat.forkfix.fixThisPart")}
          </button>,
          document.body,
        )}

      {target &&
        createPortal(
          <section
            role="dialog"
            aria-modal="false"
            aria-label={localizeUi("ui.chat.forkfix.title")}
            // A theme's card colour can be see-through; laid over the page background it never is.
            style={{ background: "linear-gradient(var(--card), var(--card)), var(--background)" }}
            className="fork-ui fixed inset-x-0 bottom-0 z-[9990] mx-auto flex max-h-[62vh] w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-[color-mix(in_srgb,var(--primary)_40%,var(--border))] shadow-[0_-12px_40px_rgba(0,0,0,0.45)]"
          >
            <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-foreground/20" />
            <div className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-2">
              <WandSparkles size="1rem" className="text-[var(--primary)]" />
              <h2 className="flex-1 text-[0.8125rem] font-bold text-foreground">
                {localizeUi("ui.chat.forkfix.title")}
              </h2>
              <button
                type="button"
                onClick={closeSheet}
                aria-label={localizeUi("ui.chat.forkfix.close")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-foreground/10"
              >
                <X size="1rem" />
              </button>
            </div>

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-[max(1rem,var(--mari-safe-area-inset-bottom,env(safe-area-inset-bottom)))]">
              {replacement !== null && (
                <div
                  role="group"
                  aria-label={localizeUi("ui.chat.forkfix.compare")}
                  className="flex self-start rounded-full bg-[var(--secondary)] p-1 text-xs font-bold"
                >
                  {[false, true].map((before) => (
                    <button
                      key={String(before)}
                      type="button"
                      onClick={() => setShowBefore(before)}
                      aria-pressed={showBefore === before}
                      className={cn(
                        "min-h-9 rounded-full px-4 transition-colors",
                        showBefore === before
                          ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                          : "text-foreground/70",
                      )}
                    >
                      {localizeUi(before ? "ui.chat.forkfix.before" : "ui.chat.forkfix.after")}
                    </button>
                  ))}
                </div>
              )}
              <p
                className={cn(
                  "whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-foreground",
                  replacement !== null && !showBefore
                    ? "border-2 border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_10%,transparent)] shadow-[0_0_16px_color-mix(in_srgb,var(--primary)_25%,transparent)]"
                    : "border border-[var(--border)] bg-[var(--secondary)]/60 text-foreground/85",
                )}
              >
                {replacement !== null && !showBefore ? replacement : target.original}
              </p>

              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
                {QUICK_FIX_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setInstruction(localizeUi(key))}
                    aria-pressed={instruction === localizeUi(key)}
                    className={cn(
                      "min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors",
                      instruction === localizeUi(key)
                        ? "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_18%,transparent)] text-foreground"
                        : "border-[var(--border)] text-foreground/80",
                    )}
                  >
                    {localizeUi(key)}
                  </button>
                ))}
              </div>
              <label className="sr-only" htmlFor="fork-fix-instruction">
                {localizeUi("ui.chat.forkfix.whatToChange")}
              </label>
              <textarea
                id="fork-fix-instruction"
                value={instruction}
                rows={2}
                onChange={(event) => setInstruction(event.target.value)}
                placeholder={localizeUi("ui.chat.forkfix.whatToChange")}
                className="w-full resize-none rounded-2xl bg-[var(--secondary)] px-3.5 py-2.5 text-[0.8125rem] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              />

              <div className="flex gap-2">
                {replacement === null ? (
                  <button
                    type="button"
                    onClick={() => void rewrite()}
                    disabled={rewriting || busy}
                    className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] text-[0.8125rem] font-bold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    {rewriting ? (
                      <Loader2 size="0.875rem" className="animate-spin" />
                    ) : (
                      <WandSparkles size="0.875rem" />
                    )}
                    {localizeUi("ui.chat.forkfix.rewrite")}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void accept()}
                      disabled={saving || rewriting || busy}
                      className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] text-[0.8125rem] font-bold text-[var(--primary-foreground)] disabled:opacity-50"
                    >
                      {saving && <Loader2 size="0.875rem" className="animate-spin" />}
                      {localizeUi("ui.chat.forkfix.useIt")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void rewrite()}
                      disabled={saving || rewriting || busy}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-[var(--border)] px-4 text-[0.8125rem] font-bold text-foreground disabled:opacity-50"
                    >
                      {rewriting ? <Loader2 size="0.875rem" className="animate-spin" /> : <RotateCcw size="0.875rem" />}
                      {localizeUi("ui.chat.forkfix.tryAgain")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>,
          document.body,
        )}

      {review &&
        reviewOpen &&
        createPortal(
          <section
            role="dialog"
            aria-modal="false"
            aria-label={localizeUi("ui.chat.forkfix.reviewTitle")}
            style={{ background: "linear-gradient(var(--card), var(--card)), var(--background)" }}
            className="fork-ui fixed inset-x-0 bottom-0 z-[9990] mx-auto flex max-h-[70vh] w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-[color-mix(in_srgb,var(--primary)_40%,var(--border))] shadow-[0_-12px_40px_rgba(0,0,0,0.45)]"
          >
            <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-foreground/20" />
            <div className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-2">
              <WandSparkles size="1rem" className="text-[var(--primary)]" />
              <h2 className="flex-1 text-[0.8125rem] font-bold text-foreground">
                {localizeUi("ui.chat.forkfix.reviewTitle")}
              </h2>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                aria-label={localizeUi("ui.chat.forkfix.close")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-foreground/10"
              >
                <X size="1rem" />
              </button>
            </div>
            <ol className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-3">
              {review.swaps.map((swap, index) => {
                const kept = review.kept[index] ?? false;
                return (
                  <li key={swap.start} className="flex flex-col gap-1.5">
                    {swap.issues.length > 0 && (
                      <span className="text-[0.6875rem] font-semibold text-[var(--muted-foreground)]">
                        {localizeUi("ui.chat.forkfix.reviewFlagged", {
                          phrases: swap.issues.map((issue) => issueLabel(issue, localizeUi)).join(" · "),
                        })}
                      </span>
                    )}
                    {kept && swap.stillHas.length > 0 && (
                      <span className="text-[0.6875rem] font-semibold text-[rgb(255,170,60)]">
                        {localizeUi("ui.chat.forkfix.reviewStillHas", {
                          phrases: swap.stillHas.map((issue) => issueLabel(issue, localizeUi)).join(" · "),
                        })}
                      </span>
                    )}
                    {[false, true].map((after) => (
                      <p
                        key={String(after)}
                        className={cn(
                          "whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[0.8125rem] leading-relaxed",
                          after === kept
                            ? "border-2 border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_10%,transparent)] text-foreground"
                            : "border border-[var(--border)] bg-[var(--secondary)]/60 text-foreground/60",
                        )}
                      >
                        <span className="mb-0.5 block text-[0.6875rem] font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
                          {localizeUi(after ? "ui.chat.forkfix.after" : "ui.chat.forkfix.before")}
                        </span>
                        {withoutTags(after ? swap.replacement : review.original.slice(swap.start, swap.end)).trim()}
                      </p>
                    ))}
                    <button
                      type="button"
                      disabled={reviewSaving || busy}
                      onClick={() => void applyReview(review.kept.map((value, i) => (i === index ? !value : value)))}
                      className="flex min-h-9 items-center justify-center gap-2 self-start rounded-xl border-2 border-[var(--border)] px-3 text-xs font-bold text-foreground disabled:opacity-50"
                    >
                      <RotateCcw size="0.75rem" />
                      {localizeUi(kept ? "ui.chat.forkfix.useOriginal" : "ui.chat.forkfix.useFix")}
                    </button>
                  </li>
                );
              })}
              {review.missed.length > 0 && (
                <li className="text-[0.75rem] font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
                  {localizeUi("ui.chat.forkfix.reviewNotFixed")}
                </li>
              )}
              {review.missed.map((miss) => {
                const passage = review.original.slice(miss.start, miss.end);
                return (
                  <li key={`missed-${miss.start}`} className="flex flex-col gap-1.5">
                    <span className="text-[0.6875rem] font-semibold text-[var(--muted-foreground)]">
                      {localizeUi("ui.chat.forkfix.reviewFlagged", {
                        phrases: miss.issues.map((issue) => issueLabel(issue, localizeUi)).join(" · "),
                      })}
                      {" · "}
                      {localizeUi(
                        miss.reason === "tag"
                          ? "ui.chat.forkfix.reviewReasonTag"
                          : miss.reason === "notes"
                            ? "ui.chat.forkfix.reviewReasonNotes"
                            : miss.reason === "marks"
                              ? "ui.chat.forkfix.reviewReasonMarks"
                              : miss.reason === "repeats"
                                ? "ui.chat.forkfix.reviewReasonRepeats"
                                : miss.reason === "newSlop"
                                  ? "ui.chat.forkfix.reviewReasonNewSlop"
                                  : "ui.chat.forkfix.reviewReasonNoAnswer",
                      )}
                    </span>
                    <p className="whitespace-pre-wrap rounded-2xl border border-[rgba(255,150,30,0.6)] bg-[rgba(255,160,40,0.1)] px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-foreground">
                      {withoutTags(passage).trim()}
                    </p>
                    {/* A hand fix has no row-shape check, so a notes thought isn't offered one. */}
                    {miss.reason !== "notes" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setReviewOpen(false);
                          openFix(review.messageId, passage, null);
                        }}
                        className="flex min-h-9 items-center justify-center gap-2 self-start rounded-xl border-2 border-[var(--primary)] px-3 text-xs font-bold text-foreground disabled:opacity-50"
                      >
                        <WandSparkles size="0.75rem" />
                        {localizeUi("ui.chat.forkfix.fixThisPart")}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex shrink-0 gap-2 px-4 pb-[max(1rem,var(--mari-safe-area-inset-bottom,env(safe-area-inset-bottom)))]">
              <button
                type="button"
                disabled={reviewSaving || busy || review.kept.every((value) => !value)}
                onClick={() => void applyReview(review.kept.map(() => false))}
                className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-[var(--border)] px-4 text-[0.8125rem] font-bold text-foreground disabled:opacity-50"
              >
                {reviewSaving ? <Loader2 size="0.875rem" className="animate-spin" /> : <RotateCcw size="0.875rem" />}
                {localizeUi("ui.chat.forkfix.undoAll")}
              </button>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-[var(--primary)] text-[0.8125rem] font-bold text-[var(--primary-foreground)]"
              >
                {localizeUi("ui.chat.forkfix.done")}
              </button>
            </div>
          </section>,
          document.body,
        )}

      <Modal
        open={listOpen}
        onClose={() => setListOpen(false)}
        title={localizeUi("ui.chat.forkfix.slopListTitle")}
        width="max-w-md"
        mobileFullscreen
      >
        <SlopListEditor
          latestReply={[...(messages ?? [])].reverse().find((message) => message.role !== "user")?.content ?? ""}
          onReview={
            review
              ? () => {
                  setListOpen(false);
                  setReviewOpen(true);
                }
              : undefined
          }
        />
      </Modal>
    </>
  );
}

/**
 * The phrase list as chips you can remove, an add box, the two switches, and how much of the
 * newest reply is on the list, so the list can be tuned against what the model is actually writing.
 */
function SlopListEditor({ latestReply, onReview }: { latestReply: string; onReview?: () => void }) {
  const { t: localizeUi } = useUiTranslation();
  const highlight = useForkSlopStore((s) => s.highlight);
  const lorebookButton = useForkSlopStore((s) => s.lorebookButton);
  const setLorebookButton = useForkSlopStore((s) => s.setLorebookButton);
  const setHighlight = useForkSlopStore((s) => s.setHighlight);
  const phrases = useForkSlopStore((s) => s.phrases);
  const setPhrases = useForkSlopStore((s) => s.setPhrases);
  const resetPhrases = useForkSlopStore((s) => s.resetPhrases);
  const autoFix = useForkSlopStore((s) => s.autoFix);
  const setAutoFix = useForkSlopStore((s) => s.setAutoFix);
  const fixConnectionId = useForkSlopStore((s) => s.fixConnectionId);
  const setFixConnectionId = useForkSlopStore((s) => s.setFixConnectionId);
  const checksOff = useForkSlopStore((s) => s.checksOff);
  const setCheckOn = useForkSlopStore((s) => s.setCheckOn);
  const scan = useForkSlopStore((s) => s.scan);
  const setScan = useForkSlopStore((s) => s.setScan);
  const scanConnectionId = useForkSlopStore((s) => s.scanConnectionId);
  const setScanConnectionId = useForkSlopStore((s) => s.setScanConnectionId);
  const { data: connectionRows } = useConnections();
  const connections = (
    (connectionRows as Array<{ id: string; name?: string; model?: string; provider?: string }> | undefined) ?? []
  ).filter((connection) => isChatProvider(connection.provider));
  const [adding, setAdding] = useState("");
  // The fork's other helpers, each on a model of its own: saved on the server, since the phone and
  // chapter recaps can run with no screen open.
  const { data: jobModels } = useForkJobModels();
  const setJobModels = useSetForkJobModels();
  const jobLabels = {
    director: localizeUi("ui.chat.forkjobs.director"),
    chapters: localizeUi("ui.chat.forkjobs.chapters"),
    phone: localizeUi("ui.chat.forkjobs.phone"),
    season: localizeUi("ui.chat.forkjobs.season"),
    describe: localizeUi("ui.chat.forkjobs.describe"),
  };
  const connectionOptions = connections.map((connection) => (
    <option key={connection.id} value={connection.id}>
      {connection.model
        ? localizeUi("ui.chat.forkfix.fixModelOption", {
            name: connection.name ?? connection.id,
            model: connection.model,
          })
        : (connection.name ?? connection.id)}
    </option>
  ));

  const matches = latestReply ? findSlopMatches(latestReply, phrases) : [];
  // Curly and straight apostrophes match each other, so compare them as one.
  const key = (text: string) => text.replace(/’/g, "'").toLocaleLowerCase();
  const found = new Set(matches.map((match) => key(latestReply.slice(match.start, match.end))));
  const inLatest = (phrase: string) => found.has(key(phrase.trim()));

  const add = () => {
    const phrase = adding.trim();
    if (!phrase) return;
    if (!phrases.some((existing) => key(existing.trim()) === key(phrase))) {
      setPhrases([phrase, ...phrases]);
    }
    setAdding("");
  };

  return (
    <div className="fork-ui flex flex-col gap-3">
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl px-3 py-2 text-[0.8125rem] font-semibold",
          matches.length > 0
            ? "bg-[rgba(255,160,40,0.14)] text-foreground"
            : "bg-[color-mix(in_srgb,var(--primary)_12%,transparent)] text-foreground",
        )}
      >
        <span className="flex-1">
          {latestReply
            ? localizeUi("ui.chat.forkfix.slopCount", { count: matches.length })
            : localizeUi("ui.chat.forkfix.slopCountNoReply")}
        </span>
        <HelpTooltip
          buttonClassName="-m-2 p-2"
          text={localizeUi("ui.chat.forkfix.slopListHelp")}
          side="bottom"
          wide
          size="0.875rem"
        />
      </div>
      <label className="flex min-h-9 items-center justify-between gap-3 rounded-xl bg-[var(--secondary)] px-3 text-[0.8125rem] font-semibold text-foreground">
        {localizeUi("ui.chat.forkfix.highlightInReplies")}
        <input
          type="checkbox"
          role="switch"
          checked={highlight}
          onChange={(event) => setHighlight(event.target.checked)}
          className={FORK_SWITCH_CLASS}
        />
      </label>
      {onReview && (
        <button
          type="button"
          onClick={onReview}
          className="flex min-h-9 items-center justify-center gap-2 rounded-xl border-2 border-[var(--primary)] text-[0.8125rem] font-semibold text-foreground"
        >
          <WandSparkles size="0.875rem" />
          {localizeUi("ui.chat.forkfix.reviewLast")}
        </button>
      )}
      <label className="flex min-h-9 items-center justify-between gap-3 rounded-xl bg-[var(--secondary)] px-3 text-[0.8125rem] font-semibold text-foreground">
        {localizeUi("ui.chat.forkfix.autoFixSwitch")}
        <input
          type="checkbox"
          role="switch"
          checked={autoFix}
          onChange={(event) => setAutoFix(event.target.checked)}
          className={FORK_SWITCH_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1 rounded-xl bg-[var(--secondary)] px-3 py-2 text-[0.8125rem] font-semibold text-foreground">
        {localizeUi("ui.chat.forkfix.fixModel")}
        <select
          value={fixConnectionId && connections.some((c) => c.id === fixConnectionId) ? fixConnectionId : ""}
          onChange={(event) => setFixConnectionId(event.target.value || null)}
          className="min-h-9 w-full rounded-lg bg-[var(--background)] px-2 text-[0.8125rem] font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <option value="">{localizeUi("ui.chat.forkfix.fixModelSameAsChat")}</option>
          {connectionOptions}
        </select>
      </label>
      <div className="flex flex-col gap-2 rounded-xl bg-[var(--secondary)] px-3 py-2 text-[0.8125rem] text-foreground">
        <p className="font-semibold">{localizeUi("ui.chat.forkfix.checksTitle")}</p>
        <p className="text-[0.75rem] text-[var(--muted-foreground)]">{localizeUi("ui.chat.forkfix.checksHint")}</p>
        <ul className="flex flex-wrap gap-1.5" aria-label={localizeUi("ui.chat.forkfix.checksTitle")}>
          {SLOP_CHECKS.map((check) => {
            const on = !checksOff.includes(check);
            return (
              <li key={check}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCheckOn(check, !on)}
                  className={cn(
                    "flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold",
                    on
                      ? "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] text-foreground"
                      : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] line-through",
                  )}
                >
                  {localizeUi(`ui.chat.forkfix.check.${check}`)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <label className="flex min-h-9 items-center justify-between gap-3 rounded-xl bg-[var(--secondary)] px-3 text-[0.8125rem] font-semibold text-foreground">
        {localizeUi("ui.chat.forkfix.scanSwitch")}
        <input
          type="checkbox"
          role="switch"
          checked={scan}
          onChange={(event) => setScan(event.target.checked)}
          className={FORK_SWITCH_CLASS}
        />
      </label>
      {scan && (
        <label className="flex flex-col gap-1 rounded-xl bg-[var(--secondary)] px-3 py-2 text-[0.8125rem] font-semibold text-foreground">
          {localizeUi("ui.chat.forkfix.scanModel")}
          <select
            value={scanConnectionId && connections.some((c) => c.id === scanConnectionId) ? scanConnectionId : ""}
            onChange={(event) => setScanConnectionId(event.target.value || null)}
            className="min-h-9 w-full rounded-lg bg-[var(--background)] px-2 text-[0.8125rem] font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <option value="">{localizeUi("ui.chat.forkfix.scanModelSameAsFixes")}</option>
            {connectionOptions}
          </select>
          <span className="text-[0.75rem] font-normal text-[var(--muted-foreground)]">
            {localizeUi("ui.chat.forkfix.scanModelHint")}
          </span>
        </label>
      )}
      {jobModels && (
        <div className="flex flex-col gap-2 rounded-xl bg-[var(--secondary)] px-3 py-2 text-[0.8125rem] text-foreground">
          <p className="font-semibold">{localizeUi("ui.chat.forkjobs.title")}</p>
          <p className="text-[0.75rem] text-[var(--muted-foreground)]">{localizeUi("ui.chat.forkjobs.hint")}</p>
          {FORK_JOBS.map((job) => (
            <label key={job} className="flex flex-col gap-1 font-semibold">
              {jobLabels[job]}
              <select
                value={jobModels[job] && connections.some((c) => c.id === jobModels[job]) ? jobModels[job] : ""}
                disabled={setJobModels.isPending}
                onChange={(event) => setJobModels.mutate({ ...jobModels, [job]: event.target.value })}
                className="min-h-9 w-full rounded-lg bg-[var(--background)] px-2 text-[0.8125rem] font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <option value="">{localizeUi("ui.chat.forkjobs.usual")}</option>
                {connectionOptions}
              </select>
            </label>
          ))}
        </div>
      )}
      <label className="flex min-h-9 items-center justify-between gap-3 rounded-xl bg-[var(--secondary)] px-3 text-[0.8125rem] font-semibold text-foreground">
        {localizeUi("ui.chat.forkfix.showAddToLorebook")}
        <input
          type="checkbox"
          role="switch"
          checked={lorebookButton}
          onChange={(event) => setLorebookButton(event.target.checked)}
          className={FORK_SWITCH_CLASS}
        />
      </label>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <label className="sr-only" htmlFor="fork-slop-add">
          {localizeUi("ui.chat.forkfix.addPhrase")}
        </label>
        <input
          id="fork-slop-add"
          value={adding}
          onChange={(event) => setAdding(event.target.value)}
          placeholder={localizeUi("ui.chat.forkfix.addPhrasePlaceholder")}
          className="min-h-9 min-w-0 flex-1 rounded-xl bg-[var(--secondary)] px-3 text-[0.8125rem] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        />
        <button
          type="submit"
          disabled={!adding.trim()}
          aria-label={localizeUi("ui.chat.forkfix.addPhrase")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] disabled:opacity-50"
        >
          <Plus size="1rem" />
        </button>
      </form>

      <ul className="flex flex-wrap gap-1.5" aria-label={localizeUi("ui.chat.forkfix.slopListTitle")}>
        {phrases.map((phrase, index) => (
          <li
            key={`${index}-${phrase}`}
            className={cn(
              "flex min-h-8 items-center gap-0.5 rounded-full border pl-3 pr-0.5 text-xs font-semibold",
              inLatest(phrase)
                ? "border-[rgba(255,150,30,0.7)] bg-[rgba(255,160,40,0.16)] text-foreground"
                : "border-[var(--border)] bg-[var(--secondary)] text-foreground/85",
            )}
          >
            <span>{phrase}</span>
            <button
              type="button"
              onClick={() => setPhrases(phrases.filter((entry) => entry !== phrase))}
              aria-label={localizeUi("ui.chat.forkfix.removePhrase", { phrase })}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-foreground/10"
            >
              <X size="0.75rem" />
            </button>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={async () => {
          // One tap would otherwise throw away every phrase you added.
          const ok = await showConfirmDialog({
            title: localizeUi("ui.chat.forkfix.resetList"),
            message: localizeUi("ui.chat.forkfix.resetListBody"),
            confirmLabel: localizeUi("ui.chat.forkfix.resetListConfirm"),
            chatStyle: true,
          });
          if (ok) resetPhrases();
        }}
        className="flex min-h-9 items-center justify-center gap-2 rounded-xl border-2 border-[var(--border)] text-[0.8125rem] font-semibold text-foreground"
      >
        <RotateCcw size="0.875rem" />
        {localizeUi("ui.chat.forkfix.resetList")}
      </button>
    </div>
  );
}
