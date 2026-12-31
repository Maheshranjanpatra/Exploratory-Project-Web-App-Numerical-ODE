import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateAddress, validateMetadata } from "../../api/gemini.js";
import { createLatestRequestGuard } from "./gemini.js";

test("blocks private, loopback and link-local addresses", () => {
  assert.equal(isPrivateAddress("127.0.0.1"), true);
  assert.equal(isPrivateAddress("10.0.0.8"), true);
  assert.equal(isPrivateAddress("192.168.1.1"), true);
  assert.equal(isPrivateAddress("169.254.1.1"), true);
  assert.equal(isPrivateAddress("::1"), true);
  assert.equal(isPrivateAddress("8.8.8.8"), false);
});

test("validates Gemini metadata and normalizes missing values", () => {
  const result = validateMetadata({
    metadata: {
      title: "A Numerical Study",
      authors: ["Ada Example", ""],
      author: null,
      description: null,
      abstract: null,
      publicationYear: 2026,
      publicationDate: null,
      publisher: null,
      journalName: null,
      doi: null,
      isbn: null,
      type: "Research paper",
      subject: null,
      keywords: ["numerics", "ODE"],
      sourceName: "Journal",
      language: "English",
      url: "https://example.org/paper"
    },
    verification: {
      confidence: "medium",
      verifiedFields: ["title"],
      unavailableFields: ["doi"],
      notes: null
    }
  });
  assert.equal(result.metadata.title, "A Numerical Study");
  assert.equal(result.metadata.author, "Ada Example");
  assert.equal(result.metadata.publicationYear, 2026);
  assert.equal(result.metadata.doi, null);
  assert.deepEqual(result.metadata.authors, ["Ada Example"]);
  assert.equal(result.verification.confidence, "medium");
});

test("falls back to unsupported resource metadata type", () => {
  const result = validateMetadata({
    metadata: { title: null, authors: [], description: null, type: "Unknown", keywords: [], url: null },
    verification: { confidence: "unavailable", verifiedFields: [], unavailableFields: [] }
  });

  test("latest-request guard prevents stale Gemini status responses", async () => {
    const guard = createLatestRequestGuard();
    const first = guard.begin();
    const second = guard.begin();
    assert.equal(guard.isLatest(first), false);
    assert.equal(guard.isLatest(second), true);
  });
  assert.equal(result.metadata.type, "Other");
  assert.equal(result.metadata.title, null);
  assert.equal(result.verification.confidence, "unavailable");
});
