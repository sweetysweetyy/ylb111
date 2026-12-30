import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
vi.mock("@/lib/tool-execution.server", () => ({
  executeToolOnce: vi.fn(async (_user, _action, _input, run) => run()),
}));
import { executeToolOnce } from "@/lib/tool-execution.server";
import { attachBizDocument } from "@/lib/assistant-biz-documents.server";
import type { Ctx } from "@/lib/assistant-apps.server";

const userId = "11111111-1111-4111-8111-111111111111";
const contactId = "22222222-2222-4222-8222-222222222222";
const input = { contact_id: contactId, attachment_index: 0 };
function fixture(owned = true, insertError = false, uploadError = false) {
  const upload = vi.fn(async (_path: string, _bytes: Uint8Array, _options: unknown) => ({
    error: uploadError ? new Error("storage") : null,
  }));
  const remove = vi.fn(async () => ({ error: null }));
  const insert = vi.fn(() => ({
    select: () => ({
      single: async () => ({
        data: insertError ? null : { id: "document-id" },
        error: insertError ? new Error("insert") : null,
      }),
    }),
  }));
  const eq = vi.fn().mockReturnThis();
  const query = {
    eq,
    maybeSingle: async () => ({ data: owned ? { id: contactId } : null, error: null }),
  };
  const from = vi.fn((table) => (table === "biz_contacts" ? { select: () => query } : { insert }));
  const bucket = vi.fn(() => ({ upload, remove }));
  const ctx = {
    userId,
    attachments: [{ name: "carte.jpeg", mime: "image/jpeg", data: btoa("\xff\xd8\xff original") }],
    db: { from, storage: { from: bucket } },
  } as unknown as Ctx;
  return { ctx, upload, remove, insert, eq, bucket };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("crypto", webcrypto);
});
describe("Aura attaches originals to Biz Contacts", () => {
  it("stores the original bytes privately and links the document to the owned contact", async () => {
    const f = fixture();
    const result = await attachBizDocument.run(f.ctx, input);
    expect(f.eq).toHaveBeenCalledWith("user_id", userId);
    expect(f.eq).toHaveBeenCalledWith("id", contactId);
    expect(f.bucket).toHaveBeenCalledWith("bizcontacts-documents");
    const [path, bytes, options] = f.upload.mock.calls[0] as unknown as [
      string,
      Uint8Array,
      unknown,
    ];
    expect(path).toMatch(new RegExp(`^${userId}/${contactId}/.+-carte.jpeg$`));
    expect(Array.from(bytes)).toEqual(
      Array.from(atob(f.ctx.attachments![0].data), (c) => c.charCodeAt(0)),
    );
    expect(options).toEqual({ contentType: "image/jpeg", upsert: false });
    expect(f.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: userId,
        contact_id: contactId,
        name: "carte.jpeg",
        mime: "image/jpeg",
        storage_path: path,
        size: bytes.byteLength,
      }),
    );
    expect(result).toEqual(expect.objectContaining({ id: "document-id", contact_id: contactId }));
    expect(executeToolOnce).toHaveBeenCalledWith(
      userId,
      "bizcontacts__joindre_fichier",
      expect.objectContaining({ file: f.ctx.attachments![0] }),
      expect.any(Function),
    );
  });
  it("rejects a contact not owned by the caller before uploading", async () => {
    const f = fixture(false);
    await expect(attachBizDocument.run(f.ctx, input)).rejects.toThrow("inaccessible");
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("rejects a missing attachment", async () => {
    const f = fixture();
    f.ctx.attachments = [];
    await expect(attachBizDocument.run(f.ctx, input)).rejects.toThrow("Pièce jointe introuvable");
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("rejects forged image bytes before uploading", async () => {
    const f = fixture();
    f.ctx.attachments![0].data = btoa("not a JPEG");
    await expect(attachBizDocument.run(f.ctx, input)).rejects.toThrow("ne correspond pas");
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("rejects an invalid attachment index before querying the contact", async () => {
    const f = fixture();
    await expect(
      attachBizDocument.run(f.ctx, { ...input, attachment_index: -1 }),
    ).rejects.toThrow();
    expect(f.eq).not.toHaveBeenCalled();
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("removes the uploaded file when saving the document fails", async () => {
    const f = fixture(true, true);
    await expect(attachBizDocument.run(f.ctx, input)).rejects.toThrow("Enregistrement");
    expect(f.remove).toHaveBeenCalledWith([f.upload.mock.calls[0]?.[0]]);
  });
  it("does not insert a document when upload fails", async () => {
    const f = fixture(true, false, true);
    await expect(attachBizDocument.run(f.ctx, input)).rejects.toThrow("Téléversement");
    expect(f.insert).not.toHaveBeenCalled();
  });
});
