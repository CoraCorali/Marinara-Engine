// Fork feature: Fix this part (see FORK.md).
//
// Rewrites one passage of a reply with the chat's own model and hands back the replacement. It
// saves nothing: the writer sees the rewrite next to the original and keeps it through the normal
// message edit, so an unwanted rewrite never touches the story.
import type { FastifyInstance } from "fastify";
import { createChatsStorage } from "../services/storage/chats.storage.js";
import { createCharactersStorage } from "../services/storage/characters.storage.js";
import { resolveChatUserIdentity } from "../services/chat-user-identity.js";
import { resolveForkChatProvider } from "../services/generation/fork-chat-provider.js";
import {
  FIX_CALL_OPTIONS,
  SCAN_CALL_OPTIONS,
  SLOP_RETRY_HINT,
  buildAutoFixMessages,
  buildFixPartMessages,
  buildSlopScanMessages,
  findAvoidedPhrases,
  isValidFixRange,
  readAutoFixReply,
  readFixPartReply,
  readSlopScanReply,
  recentRepeats,
  validAutoFixPassages,
  voiceLinesFrom,
  withFixLog,
  FIX_LOG_KEY,
  type AutoFixIssue,
  type AutoFixPassage,
} from "../services/generation/fork-fix-part.js";
import { isDebugAgentsEnabled } from "../config/runtime-config.js";
import { logDebugOverride, logger } from "../lib/logger.js";
// Fork: Pocket Phone — a phone text can be fixed too.
import { createPhoneStorage, PHONE_PERSONA } from "../services/phone/fork-phone.js";
import { textItAnswered } from "../services/phone/fork-phone-texts.js";
import { clampPlainText } from "../services/generation/fork-director-context.js";

/** How much of each card a fix reads: enough to know who they are, not the whole card. */
const FIX_CARD_CHARS = 1500;

export async function forkFixRoutes(app: FastifyInstance) {
  const chats = createChatsStorage(app.db);
  const characters = createCharactersStorage(app.db);

  type ChatRow = NonNullable<Awaited<ReturnType<typeof chats.getById>>>;

  /** What a fix reads besides the reply: the turn it answered, who the writer plays, and the cards. */
  async function fixContext(chat: ChatRow, messageId: string | null) {
    // The writer's turn just before this reply, so the rewrite answers the same thing.
    const recent = messageId ? await chats.listMessagePreviews(chat.id, 30) : [];
    const index = recent.findIndex((row) => row.id === messageId);
    const previousTurn =
      index > 0 ? ([...recent.slice(0, index)].reverse().find((row) => row.role === "user")?.content ?? null) : null;
    const identity = await resolveChatUserIdentity(characters, chat).catch(() => null);
    // The cards in the chat, short, so "more in character" is judged against who they really are.
    const cardIds = (() => {
      try {
        const parsed = typeof chat.characterIds === "string" ? JSON.parse(chat.characterIds) : chat.characterIds;
        return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
      } catch {
        return [];
      }
    })();
    const cardTexts = (await Promise.all(cardIds.slice(0, 4).map((id) => characters.getById(id).catch(() => null))))
      .map((row) => {
        if (!row) return "";
        let card: { name?: unknown; personality?: unknown; description?: unknown } = {};
        try {
          card = typeof row.data === "string" ? JSON.parse(row.data) : ((row.data ?? {}) as typeof card);
        } catch {
          return "";
        }
        const name = clampPlainText(card.name, 120);
        const about =
          clampPlainText(card.personality, FIX_CARD_CHARS) || clampPlainText(card.description, FIX_CARD_CHARS);
        return name && about ? `${name}: ${about}` : "";
      })
      .filter(Boolean);
    // How each speaker talks, from the Notebook's voice lines in the replies up to this one.
    const upTo = index >= 0 ? recent.slice(0, index + 1) : recent;
    const voices = voiceLinesFrom(
      upTo.filter((row) => row.role !== "user").map((row) => String(row.content ?? "")),
      identity?.name ?? null,
    );
    // The replies before this one, for the editor's Each detail once leads.
    const earlierReplies =
      index > 0
        ? recent
            .slice(0, index)
            .filter((row) => row.role === "assistant" || row.role === "narrator")
            .map((row) => String(row.content ?? ""))
        : [];
    return {
      previousTurn: typeof previousTurn === "string" ? previousTurn : null,
      writerName: identity?.name ?? null,
      cardTexts,
      voices,
      earlierReplies,
    };
  }

  app.post("/part", async (req, reply) => {
    const body = (req.body ?? {}) as {
      chatId?: unknown;
      messageId?: unknown;
      start?: unknown;
      end?: unknown;
      expected?: unknown;
      instruction?: unknown;
      avoid?: unknown;
      debugMode?: unknown;
      phoneMessageId?: unknown;
      connectionId?: unknown;
    };
    const chatId = typeof body.chatId === "string" ? body.chatId : "";
    const phoneMessageId = typeof body.phoneMessageId === "string" ? body.phoneMessageId : "";
    const messageId = typeof body.messageId === "string" ? body.messageId : phoneMessageId;
    if (!chatId || !messageId) return reply.status(400).send({ error: "chatId and messageId are required" });

    const chat = await chats.getById(chatId);
    if (!chat) return reply.status(404).send({ error: "Chat not found" });
    // Fork: the second target, a character's text on the phone: the whole text unless a part is picked.
    let content: string;
    let phoneAnswered: string | null = null;
    if (phoneMessageId) {
      const phones = createPhoneStorage(app.db);
      const text = await phones.getMessage(phoneMessageId);
      if (!text || text.chatId !== chatId) return reply.status(404).send({ error: "Text not found" });
      if (text.kind !== "text" || text.sender === PHONE_PERSONA) {
        return reply.status(400).send({ error: "Only their texts can be fixed; yours can be edited" });
      }
      content = text.body;
      const thread = (await phones.listMessages(chatId)).filter((entry) => entry.threadId === text.threadId);
      phoneAnswered = textItAnswered(text, thread);
    } else {
      const message = await chats.getMessage(messageId);
      if (!message || message.chatId !== chatId) return reply.status(404).send({ error: "Message not found" });
      if (message.role !== "assistant" && message.role !== "narrator") {
        return reply.status(400).send({ error: "Only a reply can be fixed this way" });
      }
      content = String(message.content ?? "");
    }
    const start = typeof body.start === "number" ? body.start : phoneMessageId ? 0 : -1;
    const end = typeof body.end === "number" ? body.end : phoneMessageId ? content.length : -1;
    if (!isValidFixRange(content, start, end))
      return reply.status(400).send({ error: "That passage is not in the reply" });
    // The reply may have changed since the passage was picked; never rewrite the wrong words.
    if (typeof body.expected === "string" && content.slice(start, end) !== body.expected) {
      return reply.status(409).send({ error: "The reply changed since you picked that passage" });
    }

    // Fixes can run on their own model (Slop settings); none picked is the chat's own.
    const resolved = await resolveForkChatProvider(app.db, chat, body.connectionId);
    if (!resolved.ok) return reply.status(400).send({ error: resolved.error });

    const {
      previousTurn: chatTurn,
      writerName,
      cardTexts,
      voices,
    } = await fixContext(chat, phoneMessageId ? null : messageId);
    const previousTurn = phoneAnswered ?? chatTurn;

    const messages = buildFixPartMessages({
      reply: content,
      start,
      end,
      instruction: typeof body.instruction === "string" ? body.instruction : null,
      avoid: Array.isArray(body.avoid) ? body.avoid.filter((item): item is string => typeof item === "string") : [],
      previousTurn: typeof previousTurn === "string" ? previousTurn : null,
      writerName,
      characters: cardTexts,
      voices,
    });
    logDebugOverride(
      body.debugMode === true || isDebugAgentsEnabled(),
      "[debug/fork-fix] prompt for message %s:\n%s",
      messageId,
      messages.map((entry) => `[${entry.role}]\n${entry.content}`).join("\n\n"),
    );

    let raw = "";
    try {
      const result = await resolved.provider.chatComplete(messages, { model: resolved.model, ...FIX_CALL_OPTIONS });
      raw = result.content ?? "";
    } catch (error) {
      logger.error(error, "[fork-fix] The model could not rewrite the passage");
      return reply
        .status(502)
        .send({ error: error instanceof Error ? error.message : "The model could not rewrite that" });
    }
    let replacement = readFixPartReply(raw, content.slice(start, end));
    // The slop list is a hard rule: one more try, naming exactly what slipped through.
    const avoidList = Array.isArray(body.avoid)
      ? body.avoid.filter((item): item is string => typeof item === "string")
      : [];
    const slipped = findAvoidedPhrases(replacement, avoidList);
    if (replacement.trim() && slipped.length > 0) {
      try {
        const retry = await resolved.provider.chatComplete(
          [
            ...messages,
            { role: "assistant", content: replacement.trim() },
            {
              role: "user",
              content: `That still uses ${slipped.map((p) => `"${p}"`).join(", ")} from the slop list. Rewrite it again without those phrases, ${SLOP_RETRY_HINT}. Return only the passage.`,
            },
          ],
          { model: resolved.model, ...FIX_CALL_OPTIONS },
        );
        const second = readFixPartReply(retry.content ?? "", content.slice(start, end));
        if (second.trim() && findAvoidedPhrases(second, avoidList).length < slipped.length) replacement = second;
      } catch (error) {
        logger.warn(error, "[fork-fix] Slop retry failed; keeping the first rewrite");
      }
    }
    if (!replacement.trim()) return reply.status(502).send({ error: "The model returned an empty rewrite" });
    return { replacement };
  });

  // Fork: the automatic slop pass. Every sentence of a finished reply that holds a slop-list phrase
  // is fixed in one call and handed back by number; like /part it leaves the reply alone, the client
  // splices through the normal message edit so a reply that changed meanwhile is never overwritten.
  // It only notes in the chat which rules the reply needed, for the next reply's prompt.
  app.post("/auto", async (req, reply) => {
    const body = (req.body ?? {}) as {
      chatId?: unknown;
      messageId?: unknown;
      passages?: unknown;
      avoid?: unknown;
      connectionId?: unknown;
      debugMode?: unknown;
      /** A second try at sentences already counted in the fix log. */
      again?: unknown;
    };
    const chatId = typeof body.chatId === "string" ? body.chatId : "";
    const messageId = typeof body.messageId === "string" ? body.messageId : "";
    if (!chatId || !messageId) return reply.status(400).send({ error: "chatId and messageId are required" });
    const chat = await chats.getById(chatId);
    if (!chat) return reply.status(404).send({ error: "Chat not found" });
    const message = await chats.getMessage(messageId);
    if (!message || message.chatId !== chatId) return reply.status(404).send({ error: "Message not found" });
    if (message.role !== "assistant" && message.role !== "narrator") {
      return reply.status(400).send({ error: "Only a reply can be fixed this way" });
    }
    const content = String(message.content ?? "");
    const rawPassages = Array.isArray(body.passages) ? body.passages.slice(0, 12) : [];
    const passages: Array<AutoFixPassage & { expected: string }> = rawPassages.map((entry) => {
      const item = (entry ?? {}) as {
        start?: unknown;
        end?: unknown;
        expected?: unknown;
        phrases?: unknown;
        issues?: unknown;
      };
      const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
      const issues: AutoFixIssue[] = Array.isArray(item.issues)
        ? item.issues.slice(0, 8).flatMap((raw) => {
            const issue = (raw ?? {}) as { kind?: unknown; text?: unknown; rule?: unknown; note?: unknown };
            const kind = text(issue.kind, 40);
            if (!kind) return [];
            return [
              {
                kind,
                text: text(issue.text, 600),
                rule: text(issue.rule, 60) || undefined,
                note: text(issue.note, 200) || undefined,
              },
            ];
          })
        : [];
      return {
        issues,
        start: typeof item.start === "number" ? item.start : -1,
        end: typeof item.end === "number" ? item.end : -1,
        expected: typeof item.expected === "string" ? item.expected : "",
        phrases: Array.isArray(item.phrases)
          ? item.phrases.filter((phrase): phrase is string => typeof phrase === "string").slice(0, 8)
          : [],
      };
    });
    if (!validAutoFixPassages(content, passages)) {
      return reply.status(400).send({ error: "Those passages are not in the reply" });
    }
    if (passages.some((passage) => content.slice(passage.start, passage.end) !== passage.expected)) {
      return reply.status(409).send({ error: "The reply changed since it was checked" });
    }

    const resolved = await resolveForkChatProvider(app.db, chat, body.connectionId);
    if (!resolved.ok) return reply.status(400).send({ error: resolved.error });
    const { previousTurn, writerName, cardTexts, voices } = await fixContext(chat, messageId);
    const avoid = Array.isArray(body.avoid)
      ? body.avoid.filter((item): item is string => typeof item === "string")
      : [];
    const originals = passages.map((passage) => passage.expected);
    const messages = buildAutoFixMessages({
      reply: content,
      passages,
      avoid,
      previousTurn,
      writerName,
      characters: cardTexts,
      voices,
    });
    logDebugOverride(
      body.debugMode === true || isDebugAgentsEnabled(),
      "[debug/fork-fix] automatic prompt for message %s:\n%s",
      messageId,
      messages.map((entry) => `[${entry.role}]\n${entry.content}`).join("\n\n"),
    );

    let replacements: Array<string | null>;
    try {
      const result = await resolved.provider.chatComplete(messages, { model: resolved.model, ...FIX_CALL_OPTIONS });
      replacements = readAutoFixReply(result.content ?? "", originals);
      if (result.finishReason === "length") {
        logger.warn("[fork-fix] The automatic pass was cut off at the output limit for message %s", messageId);
      }
    } catch (error) {
      logger.error(error, "[fork-fix] The model could not run the automatic pass");
      return reply.status(502).send({ error: error instanceof Error ? error.message : "The automatic fix failed" });
    }
    // Sentences that came back with no answer (a cut-off or skipped <fix>) get one call of their own,
    // so a long reply is not left half fixed.
    const unanswered = replacements.flatMap((text, index) => (text === null ? [index] : []));
    if (unanswered.length > 0) {
      try {
        const again = await resolved.provider.chatComplete(
          buildAutoFixMessages({
            reply: content,
            passages: unanswered.map((index) => passages[index]!),
            avoid,
            previousTurn,
            writerName,
            characters: cardTexts,
            voices,
          }),
          { model: resolved.model, ...FIX_CALL_OPTIONS },
        );
        const filled = readAutoFixReply(
          again.content ?? "",
          unanswered.map((index) => originals[index]!),
        );
        unanswered.forEach((index, at) => {
          replacements[index] = filled[at] ?? null;
        });
      } catch (error) {
        logger.warn(error, "[fork-fix] The follow-up for unanswered sentences failed; they stay as written");
      }
    }
    // One more try for sentences that still carry a listed phrase, naming exactly what slipped through.
    const slipped = replacements.map((text) => (text ? findAvoidedPhrases(text, avoid) : []));
    if (slipped.some((hits) => hits.length > 0)) {
      try {
        const notes = slipped
          .map((hits, index) => (hits.length > 0 ? `${index + 1}: ${hits.map((p) => `"${p}"`).join(", ")}` : ""))
          .filter(Boolean);
        const retry = await resolved.provider.chatComplete(
          [
            ...messages,
            {
              role: "assistant",
              content: replacements
                .map((text, index) => `<fix n="${index + 1}">${(text ?? originals[index]!).trim()}</fix>`)
                .join("\n"),
            },
            {
              role: "user",
              content: `Some of those still use phrases from the slop list:\n${notes.join("\n")}\nReturn only those numbered <fix> tags again, rewritten without the phrases, ${SLOP_RETRY_HINT}.`,
            },
          ],
          { model: resolved.model, ...FIX_CALL_OPTIONS },
        );
        const second = readAutoFixReply(retry.content ?? "", originals);
        replacements = replacements.map((first, index) => {
          const again = second[index];
          if (!again || slipped[index]!.length === 0) return first;
          return findAvoidedPhrases(again, avoid).length < slipped[index]!.length ? again : first;
        });
      } catch (error) {
        logger.warn(error, "[fork-fix] Automatic slop retry failed; keeping the first rewrites");
      }
    }
    // Which rules this reply needed, by name, so the next reply's prompt can say so (see recentFixesNote).
    const fixedIssues = passages.flatMap((passage, index) => (replacements[index] ? (passage.issues ?? []) : []));
    if (body.again !== true) {
      await chats
        .patchMetadata(chatId, (meta) => ({ [FIX_LOG_KEY]: withFixLog(meta[FIX_LOG_KEY], messageId, fixedIssues) }))
        .catch((error: unknown) => logger.warn(error, "[fork-fix] Could not save which rules the fix needed"));
    }
    return {
      replacements: passages.map((passage, index) => ({
        start: passage.start,
        end: passage.end,
        replacement: replacements[index] ?? null,
      })),
    };
  });

  // Fork: the editor's read. A model reads the finished reply for the slop no list or pattern can
  // catch (a narrator explaining a gesture, therapy talk in new words, a line built to be quoted)
  // and quotes each sentence it flags. It changes nothing: the client places the quotes and hands
  // them to /auto with everything else it found.
  app.post("/scan", async (req, reply) => {
    const body = (req.body ?? {}) as {
      chatId?: unknown;
      messageId?: unknown;
      connectionId?: unknown;
      debugMode?: unknown;
    };
    const chatId = typeof body.chatId === "string" ? body.chatId : "";
    const messageId = typeof body.messageId === "string" ? body.messageId : "";
    if (!chatId || !messageId) return reply.status(400).send({ error: "chatId and messageId are required" });
    const chat = await chats.getById(chatId);
    if (!chat) return reply.status(404).send({ error: "Chat not found" });
    const message = await chats.getMessage(messageId);
    if (!message || message.chatId !== chatId) return reply.status(404).send({ error: "Message not found" });
    if (message.role !== "assistant" && message.role !== "narrator") {
      return reply.status(400).send({ error: "Only a reply can be read this way" });
    }
    const resolved = await resolveForkChatProvider(app.db, chat, body.connectionId);
    if (!resolved.ok) return reply.status(400).send({ error: resolved.error });
    const { previousTurn, writerName, cardTexts, voices, earlierReplies } = await fixContext(chat, messageId);
    const messages = buildSlopScanMessages({
      reply: String(message.content ?? ""),
      previousTurn,
      writerName,
      characters: cardTexts,
      voices,
      repeats: recentRepeats(String(message.content ?? ""), earlierReplies),
    });
    logDebugOverride(
      body.debugMode === true || isDebugAgentsEnabled(),
      "[debug/fork-fix] editor's read prompt for message %s:\n%s",
      messageId,
      messages.map((entry) => `[${entry.role}]\n${entry.content}`).join("\n\n"),
    );
    try {
      const result = await resolved.provider.chatComplete(messages, { model: resolved.model, ...SCAN_CALL_OPTIONS });
      return { flags: readSlopScanReply(result.content ?? "") };
    } catch (error) {
      logger.error(error, "[fork-fix] The editor's read failed");
      return reply.status(502).send({ error: error instanceof Error ? error.message : "The editor's read failed" });
    }
  });
}
