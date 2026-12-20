/**
 * Viscan Wall Integration Test: Events, Sticky Notes, Anonymity Stripping & Text Moderation
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_BOARD,
  EVENT_THEMES,
  getEventThemeTokens,
  isValidPostContent,
  sanitizeNoteRecipient,
  slugifyEventName,
  toPublicPost,
} from "../../src/lib/events.ts";
import { moderatePostContent } from "../../src/lib/moderation.ts";

export async function runEventsAndNotesTest() {
  console.log("▶ [Test Suite] Viscan Wall Events, Notes & Anonymity");

  // 1. Default board & theme preset fallback
  assert.equal(DEFAULT_BOARD.name, "Viscan Wall");
  assert.equal(getEventThemeTokens(undefined).accent, EVENT_THEMES.vsu.accent);
  assert.equal(getEventThemeTokens("unknown-theme").accent, EVENT_THEMES.vsu.accent);
  assert.equal(getEventThemeTokens("rose").accent, EVENT_THEMES.rose.accent);
  console.log("  ✔ Default Viscan Wall config & theme fallback verified");

  // 2. Slugification & To: recipient sanitization
  assert.equal(slugifyEventName("VSU Valentine's 2027!"), "vsu-valentine-s-2027");
  assert.equal(sanitizeNoteRecipient("  To:   Crush at Lib 2F  "), "Crush at Lib 2F");
  assert.equal(sanitizeNoteRecipient("   "), null);
  assert.equal(sanitizeNoteRecipient("a".repeat(90))?.length, 60);
  console.log("  ✔ Slugification & sticky note recipient sanitization verified");

  // 3. Content validity predicate for photo vs note posts
  assert.equal(isValidPostContent({ postType: "photo", imageUrl: "https://example.com/a.webp", caption: "" }), true);
  assert.equal(isValidPostContent({ postType: "photo", imageUrl: "   ", caption: "hi" }), false);
  assert.equal(isValidPostContent({ postType: "note", imageUrl: null, caption: "Happy exams week!" }), true);
  assert.equal(isValidPostContent({ postType: "note", imageUrl: null, caption: "   " }), false);
  console.log("  ✔ Photo vs sticky note content predicate verified");

  // 4. DevTools anonymity hardening (toPublicPost strips userId on anon posts & computes isOwner)
  const anonOwned = toPublicPost(
    {
      id: "note-1",
      userId: "user-secret-uuid",
      isAnonymous: true,
      displayName: "Anonymous Viscan",
      postType: "note",
      noteColor: "invalid-color",
      noteRecipient: "To: Engineering Building",
      caption: "Good luck sa defense!",
      createdAt: "2026-12-20T00:00:00.000Z",
    },
    "user-secret-uuid"
  );
  assert.equal(anonOwned.userId, null, "Anonymous posts must never expose raw userId");
  assert.equal(anonOwned.isOwner, true, "Server must still flag ownership for post author");
  assert.equal(anonOwned.noteColor, "butter", "Invalid note color must fall back to butter");
  assert.equal(anonOwned.noteRecipient, "Engineering Building");

  const anonOtherViewer = toPublicPost(
    {
      id: "note-2",
      userId: "user-secret-uuid",
      isAnonymous: true,
      postType: "note",
      caption: "Secret thought",
      createdAt: "2026-12-20T00:00:00.000Z",
    },
    "another-user-uuid"
  );
  assert.equal(anonOtherViewer.userId, null);
  assert.equal(anonOtherViewer.isOwner, false);
  assert.equal(anonOtherViewer.displayName, "Anonymous Viscan");

  const namedPost = toPublicPost(
    {
      id: "photo-1",
      userId: "user-named-uuid",
      isAnonymous: false,
      displayName: "Juan",
      postType: "photo",
      imageUrl: "https://example.com/p.webp",
      createdAt: "2026-12-20T00:00:00.000Z",
    },
    "viewer-uuid"
  );
  assert.equal(namedPost.userId, "user-named-uuid");
  assert.equal(namedPost.isOwner, false);
  console.log("  ✔ Server-side anonymity stripping & isOwner computation verified");

  // 5. Text-only moderation path (imageBuffer = null)
  const approvedText = await moderatePostContent(
    null,
    "",
    "To: Lib 2F\nHope you pass your finals!",
    5000,
    "sk-test",
    async () =>
      new Response(JSON.stringify({ results: [{ flagged: false, categories: {} }] }), {
        status: 200,
      })
  );
  assert.equal(approvedText.status, "approved");

  const rejectedText = await moderatePostContent(
    null,
    "",
    "Unsafe text",
    5000,
    "sk-test",
    async () =>
      new Response(
        JSON.stringify({ results: [{ flagged: true, categories: { harassment: true } }] }),
        { status: 200 }
      )
  );
  assert.equal(rejectedText.status, "rejected");
  assert.ok(rejectedText.flaggedCategories?.includes("harassment"));

  const outageText = await moderatePostContent(
    null,
    "",
    "Text during outage",
    5000,
    "sk-test",
    async () => new Response("error", { status: 503 })
  );
  assert.equal(outageText.status, "outage_fallback");
  console.log("  ✔ Text-only OpenAI moderation (approve/reject/outage) verified");

  // 6. Scroll container & ref-counted body scroll lock regression checks
  const { lockBodyScroll } = await import("../../src/lib/polaroid.ts");
  const mockStyle = { overflow: "" };
  const unlockA = lockBodyScroll(mockStyle);
  assert.equal(mockStyle.overflow, "hidden");
  const unlockB = lockBodyScroll(mockStyle);
  assert.equal(mockStyle.overflow, "hidden");
  // Out-of-order release (Modal A closes while layered Modal B is still closing)
  unlockA();
  assert.equal(mockStyle.overflow, "hidden", "Body must remain locked while second modal is active");
  unlockB();
  assert.equal(mockStyle.overflow, "", "Body overflow must reset cleanly after all modals close");

  for (const relPath of ["src/app/layout.tsx", "src/app/page.tsx", "src/app/gallery/page.tsx"]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
    assert.ok(
      !src.includes("overflow-x-hidden"),
      `${relPath} must use overflow-x-clip instead of overflow-x-hidden to avoid nested scroll containers`
    );
  }
  const layoutSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
  assert.ok(!layoutSrc.includes("h-full antialiased"), "Root <html> must not set h-full alongside min-h-[100dvh] body");

  // 7. Regression guards for live eviction, filter race, and paused-event tagging
  const boardSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/landing/memory-board.tsx"), "utf8");
  assert.ok(boardSrc.includes("filterRequestIdRef"), "memory-board.tsx must guard filter pill switches against stale responses");
  assert.ok(boardSrc.includes("prevTs > oldestLiveTs"), "memory-board.tsx must ignore LIMIT 20 tail evictions during live updates");
  const postsActionSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/actions/posts.ts"), "utf8");
  assert.ok(postsActionSrc.includes("const effectiveEventId"), "posts.ts must not tag new posts with a paused event_id");
  console.log("  ✔ Single-scroller, live-eviction, filter-race & paused-event guards verified\n");
}

if (process.argv[1]?.endsWith("test-events-and-notes.ts")) {
  runEventsAndNotesTest().catch((err) => {
    console.error("❌ Events & notes test failed:", err);
    process.exit(1);
  });
}
