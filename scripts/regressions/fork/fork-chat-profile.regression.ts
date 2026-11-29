// Fork: a settings profile ("Saved Settings") neither saves a story's fork state nor replaces it when applied.
// The phone, its waiting texts and calls, the earliest chapters' recap, the persona's look today and the
// weather picked belong to one story. Saving a profile from that story must leave them out, and applying a
// profile to another story must keep that story's own.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "marinara-fork-chat-profile-"));
process.env.DATA_DIR = dataDir;
process.env.FILE_STORAGE_DIR = join(dataDir, "storage");
process.env.NODE_ENV = "test";
process.env.MARINARA_LITE = "true";
process.env.LOG_LEVEL = "silent";

const { default: Fastify } = await import("../../../packages/server/node_modules/fastify/fastify.js");
const { getDB, closeDB } = await import("../../../packages/server/src/db/connection.js");
const { chatsRoutes } = await import("../../../packages/server/src/routes/chats.routes.js");
const { chatPresetsRoutes } = await import("../../../packages/server/src/routes/chat-presets.routes.js");
const { chats } = await import("../../../packages/server/src/db/schema/chats.js");
const { eq } = await import("../../../packages/server/src/db/file-query.js");
const { captureChatWizardDefaults } = await import("../../../packages/client/src/lib/chat-wizard-defaults.js");

const db = await getDB();
const app = Fastify();
app.decorate("db", db);
await app.register(chatsRoutes, { prefix: "/api/chats" });
await app.register(chatPresetsRoutes, { prefix: "/api/chat-presets" });

const readMeta = async (id: string) =>
  JSON.parse(((await db.select().from(chats).where(eq(chats.id, id))) as Array<{ metadata: string }>)[0]!.metadata);
const inject = async (method: "GET" | "POST" | "PUT", url: string, payload?: unknown) => {
  const response = await app.inject({ method, url, payload: payload as never });
  assert.ok(response.statusCode < 300, `${method} ${url} -> ${response.statusCode} ${response.body}`);
  return response.json();
};
const createChat = async (name: string, metadata: Record<string, unknown>) => {
  const id = (await inject("POST", "/api/chats", { name, mode: "roleplay", characterIds: [] })).id as string;
  await db
    .update(chats)
    .set({ metadata: JSON.stringify({ ...(await readMeta(id)), ...metadata }) })
    .where(eq(chats.id, id));
  return id;
};
const storyState = (tag: string) => ({
  forkPhone: { on: true, contacts: [{ name: `${tag} contact` }], characterLooks: {} },
  forkPhoneQueue: [{ id: `${tag}-queued` }],
  forkPhoneCall: { id: `${tag}-call` },
  forkPhoneLog: [`${tag} log`],
  forkPhoneWritten: { [`${tag}-character`]: { photos: [] } },
  forkChaptersEarlier: { through: 3, text: `${tag}'s story so far` },
  forkPersonaToday: `${tag}: hair up`,
  forkWeather: { weather: `${tag} rain` },
  forkSeason: { key: `${tag}-place`, season: "autumn" },
});

try {
  const source = await createChat("Source story", { contextMessageLimit: 30, ...storyState("Source") });
  const sourceMeta = await readMeta(source);
  const profile = await inject("POST", "/api/chat-presets", {
    name: "From the source story",
    mode: "roleplay",
    settings: { connectionId: null, promptPresetId: null, metadata: sourceMeta },
  });
  assert.equal(profile.settings.metadata.contextMessageLimit, 30, "the profile still saves chat settings");
  for (const key of Object.keys(storyState("x"))) {
    assert.equal(key in profile.settings.metadata, false, `the profile leaves out ${key}`);
  }

  const target = await createChat("Another story", storyState("Target"));
  await inject("POST", `/api/chat-presets/${profile.id}/apply/${target}`);
  const after = await readMeta(target);
  assert.equal(after.contextMessageLimit, 30, "applying the profile sets its settings");
  assert.deepEqual(
    Object.fromEntries(Object.keys(storyState("x")).map((key) => [key, after[key]])),
    storyState("Target"),
    "applying a profile keeps the story's own phone, recap, look and weather",
  );

  // New-chat wizard defaults are captured from a chat the same way, and must not carry one story into the next.
  const defaults = captureChatWizardDefaults({ id: source, metadata: JSON.stringify(sourceMeta) } as never);
  for (const key of Object.keys(storyState("x"))) {
    assert.equal(key in defaults.metadata, false, `new-chat defaults leave out ${key}`);
  }
} finally {
  await app.close();
  await closeDB();
  rmSync(dataDir, { recursive: true, force: true });
}
console.log("fork chat profile: ok");
