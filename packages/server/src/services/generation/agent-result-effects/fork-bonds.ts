// Fork: a relationship agent's reading of the scene → the tracker (see FORK.md). What it is allowed
// to move, and how far in one reply, is decided in planBondUpdates. One handler for normal
// generation and re-rolls, like the upstream tracker effects.
import { normalizeTextForMatch, type AgentResult } from "@marinara-engine/shared";
import { logger } from "../../../lib/logger.js";
import { applyBondsAgentResult } from "../../bonds/fork-bond-updates.js";
import type { AgentResultEffectDeps } from "./types.js";

export async function applyForkBondsResult(result: AgentResult, deps: AgentResultEffectDeps): Promise<void> {
  if (!deps.trackers.canEditTrackers(result)) return;
  try {
    deps.signal?.throwIfAborted();
    const moved = await applyBondsAgentResult(
      deps.trackers.db,
      deps.chatId,
      result.data,
      (name) => {
        const wanted = normalizeTextForMatch(name);
        return deps.trackers.characters.cards.find((card) => normalizeTextForMatch(card.name) === wanted)?.id ?? null;
      },
      // A second run for the same reply (a swipe, a re-roll) replaces the first.
      deps.messageId || undefined,
      deps.personaName ?? "",
    );
    deps.signal?.throwIfAborted();
    if (moved.changed > 0 || moved.added > 0) {
      logger.debug("[fork_bonds] origin=%s %d bonds changed, %d added", deps.origin, moved.changed, moved.added);
    }
  } catch (err) {
    deps.signal?.throwIfAborted();
    logger.error(err, "[agent-effects] Failed to apply the fork relationship tracker update origin=%s", deps.origin);
  }
}
