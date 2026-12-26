import { test } from "node:test";
import assert from "node:assert/strict";
import { documentContext, validAttachments } from "../src/lib/attachment-validation.ts";
const owned = { name: "notes.txt", type: "text/plain", path: "user-a/notes.txt", text: "hello" };
const tempImage = { name: "a.png", type: "image/png", path: "temporary/test", data: "data:image/png;base64,AAAA" };
test("document prompts preserve each extracted source before the question without storage paths", () => {
  const content = "Which code is in the PDF?";
  const pdf = { ...owned, name: "test.pdf", type: "application/pdf", text: "The code is KITE-42." };
  const context = documentContext({ content, attachments: [owned, pdf, tempImage] });
  assert.ok(context.includes(owned.text) && context.includes(pdf.text));
  assert.ok(context.endsWith(content));
  assert.ok(!context.includes(owned.path) && !context.includes(tempImage.data));
  assert.equal(documentContext({ content, attachments: [tempImage] }), content);
});
test("accepts own document and rejects another user", () => { assert.equal(validAttachments([owned], "user-a", false), true); assert.equal(validAttachments([owned], "user-b", false), false); });
test("rejects traversal and unsupported file type", () => { assert.equal(validAttachments([{...owned, path:"user-a/.."}], "user-a", false), false); assert.equal(validAttachments([{...owned, type:"application/exe"}], "user-a", false), false); });
test("temporary image data is required and cannot enter saved chat", () => { assert.equal(validAttachments([tempImage], "user-a", true), true); assert.equal(validAttachments([{...tempImage, data:undefined}], "user-a", true), false); assert.equal(validAttachments([{...tempImage, path:"user-a/a.png"}], "user-a", false), false); });
test("rejects more than eight attachments and oversized document text", () => { assert.equal(validAttachments(Array(9).fill(owned), "user-a", false), false); assert.equal(validAttachments([{...owned, text:"x".repeat(100001)}], "user-a", false), false); });
test("rejects non-array and malformed attachment data", () => { assert.equal(validAttachments(null, "user-a", false), false); assert.equal(validAttachments([null], "user-a", false), false); });
