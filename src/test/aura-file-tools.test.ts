// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { PDFDocument } from "pdf-lib";
const mocks = vi.hoisted(() => ({ register: vi.fn(), signed: vi.fn(), mail: vi.fn(), share: vi.fn(), getUserById: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { auth: { admin: { getUserById: mocks.getUserById } } } }));
vi.mock("@/lib/tool-execution.server", () => ({ executeToolOnce: vi.fn(async (_user, _name, _data, run) => run()), readOnlyTool: () => false }));
vi.mock("@/skysygn/lib/document-tools.server", () => ({ registerDocumentForOwner: mocks.register, shareDocumentForOwner: mocks.share }));
vi.mock("@/skysygn/lib/signed-pdf.server", () => ({ buildSignedPdf: mocks.signed }));
vi.mock("@/sendy/lib/sendy.server", () => ({ sendSendyMail: mocks.mail }));
import { documentBlocks, blocksToPdf } from "@/lib/aura-file-conversion.server";
import { cloudMailAttachments, MAX_ATTACHMENT_BYTES } from "@/lib/aura-cloud-files.server";
import { fileActions } from "@/lib/assistant-file-actions.server";
import { skysygnActions, owner } from "@/lib/assistant-skysygn-actions.server";
import { skyActions } from "@/lib/assistant-sky-actions.server";
import { executeToolOnce } from "@/lib/tool-execution.server";
import { parseSheetCsv, sheetFromCsv } from "@/lib/skytab-data";
import type { Ctx } from "@/lib/assistant-apps.server";
const userId = "11111111-1111-4111-8111-111111111111";
const fileId = "22222222-2222-4222-8222-222222222222";
const contactId = "33333333-3333-4333-8333-333333333333";
type Row = Record<string, unknown>;
function fixture(overrides: Record<string, Row[] > = {}) {
  const tables: Record<string, Row[]> = {
    skycloud_files: [{ id: fileId, user_id: userId, name: "Contrat.pdf", storage_path: `${userId}/original.pdf`, mime_type: "application/pdf", size: 4, encrypted: false }],
    skycloud_folders: [{ id: "folder", user_id: userId, name: "Documents" }],
    skydoc_documents: [{ id: fileId, user_id: userId, title: "Devis", content: "<h1>Offre</h1><p>Bonjour été</p><ul><li>Service</li></ul><table><tr><td>Prix</td><td>20</td></tr></table>" }],
    skytab_sheets: [{ id: fileId, user_id: userId, name: "Ventes", data_text: "Produit,Total\nA,20", history: [], current_index: 0 }],
    biz_contacts: [{ id: contactId, user_id: userId }],
    sygn_documents: [{ id: fileId, owner_id: userId, title: "Contrat", status: "signed" }], sygn_clients: [], ...overrides,
  };
  const filters: unknown[][] = [], inserts: unknown[][] = [];
  const failInsert = new Set<string>();
  const upload = vi.fn(async (_path: string, _blob: Blob, _options: unknown) => ({ error: null as unknown }));
  const remove = vi.fn(async (_paths: string[]) => ({ error: null }));
  const download = vi.fn(async (_path: string) => ({ data: new Blob(["%PDF"], { type: "application/pdf" }), error: null }));
  const bucket = vi.fn((_name: string) => ({ upload, remove, download }));
  const db = { from: (table: string) => {
    let rows = [...(tables[table] ?? [])], inserted: Row | undefined;
    const result = () => ({ data: inserted ? { ...inserted, id: "created" } : rows, error: failInsert.has(table) ? new Error("insert") : null });
    const q = {
      select: (_cols?: string) => q,
      eq: (column: string, value: unknown) => { filters.push([table, column, value]); rows = rows.filter((r) => r[column] === value); return q; },
      ilike: (column: string, value: string) => { rows = rows.filter((r) => String(r[column]).toLowerCase() === value.toLowerCase()); return q; },
      limit: (_n: number) => q,
      insert: (row: Row) => { inserted = row; inserts.push([table, row]); return q; },
      single: async () => ({ ...result(), data: inserted ? { ...inserted, id: "created" } : rows[0] ?? null }),
      maybeSingle: async () => ({ ...result(), data: rows[0] ?? null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }; return q;
  }, storage: { from: bucket }, auth: { getUser: vi.fn(async () => ({ data: { user: { id: userId, email: "Owner@Example.com" } }, error: null })) } };
  return { ctx: { userId, db } as unknown as Ctx, tables, filters, inserts, upload, download, remove, bucket, failInsert, getUser: db.auth.getUser };
}
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("crypto", webcrypto);
  mocks.register.mockResolvedValue({ id: "draft", title: "Contrat", status: "draft", page_count: 1 });
  mocks.signed.mockResolvedValue({ bytes: new Uint8Array([37, 80, 68, 70]), title: "Contrat-signe.pdf", hash: "sha256" });
  mocks.mail.mockResolvedValue({ ok: true }); mocks.share.mockResolvedValue([]);
});
describe("Conversions sans DOM", () => {
  it("preserves headings, paragraphs, list items and table cells, excluding scripts", () => {
    expect(documentBlocks('<h2>Été &amp; tarifs</h2><p>Bonjour<br>suite</p><li>Option</li><table><tr><th>Prix</th><td>20 €</td></tr></table><script>secret()</script>')).toEqual([
      { kind: "heading", text: "Été & tarifs", level: 2 }, { kind: "paragraph", text: "Bonjour\nsuite" }, { kind: "item", text: "Option" }, { kind: "table", rows: [["Prix", "20 €"]] },
    ]);
  });
  it("generates a valid multi-page PDF from long paragraphs and tables", async () => {
    const bytes = await blocksToPdf("Contrat été", [{ kind: "paragraph", text: "Une ligne de contrat.\n".repeat(130) }, { kind: "table", rows: Array.from({ length: 80 }, (_, n) => [String(n), "Service"]) }]);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("%PDF");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(2);
  });
});
describe("Exports et transferts", () => {
  it("exports SkyDoc by title to an owned folder and returns a reusable file id", async () => {
    const f = fixture();
    expect(await fileActions['skydoc']!['exporter_pdf_vers_skycloud']!.run(f.ctx, { document: "Devis" })).toMatchObject({ file_id: "created", name: "Devis.pdf", dossier: "Documents", open: "/sky/cloud" });
    expect(f.filters).toContainEqual(["skydoc_documents", "user_id", userId]);
    expect((await PDFDocument.load(await f.upload.mock.calls[0]![1].arrayBuffer())).getPageCount()).toBe(1);
    expect(executeToolOnce).toHaveBeenCalledWith(userId, "skydoc__exporter_pdf_vers_skycloud", expect.anything(), expect.any(Function), undefined);
  });
  it("creates a missing destination folder with caller ownership", async () => {
    const f = fixture({ skycloud_folders: [] });
    await fileActions['skydoc']!['exporter_pdf_vers_skycloud']!.run(f.ctx, { document: fileId, dossier: "Offres" });
    expect(f.inserts).toContainEqual(["skycloud_folders", { user_id: userId, name: "Offres" }]);
  });
  it("exports the selected history version, not stale raw CSV", async () => {
    const f = fixture({ skytab_sheets: [{ id: fileId, user_id: userId, name: "Ventes", data_text: "Ancien\n0", current_index: 1, history: [{ result: sheetFromCsv("Ventes", "Avant\n1") }, { result: sheetFromCsv("Ventes", 'Nom,Note\nA,"texte, et suite"') }] }] });
    const result = await fileActions['skytab']!['exporter_vers_skycloud']!.run(f.ctx, { tableur: fileId, format: "csv" });
    expect(result).toMatchObject({ format: "csv", name: "Ventes.csv" });
    expect(parseSheetCsv(await f.upload.mock.calls[0]![1].text())[0]).toEqual(["Nom", "Note"]);
  });
  it("exports legacy raw CSV including quotes and multiline cells losslessly", async () => {
    const csv = 'Nom,Note\nA,"Bonjour, ""monde""\nSuite"';
    const f = fixture({ skytab_sheets: [{ id: fileId, user_id: userId, name: "Ventes", history: [], data_text: csv }] });
    await fileActions['skytab']!['exporter_vers_skycloud']!.run(f.ctx, { tableur: "Ventes", format: "csv" });
    expect(parseSheetCsv(await f.upload.mock.calls[0]![1].text())).toEqual(parseSheetCsv(csv));
  });
  it("exports a legacy sheet as valid PDF", async () => {
    const f = fixture(); await fileActions['skytab']!['exporter_vers_skycloud']!.run(f.ctx, { tableur: fileId, format: "pdf" });
    expect((await PDFDocument.load(await f.upload.mock.calls[0]![1].arrayBuffer())).getPageCount()).toBe(1);
  });
  it("rejects another user's document before upload", async () => {
    const f = fixture({ skydoc_documents: [{ id: fileId, user_id: "other", title: "Devis" }] });
    await expect(fileActions['skydoc']!['exporter_pdf_vers_skycloud']!.run(f.ctx, { document: fileId })).rejects.toThrow("inaccessible"); expect(f.upload).not.toHaveBeenCalled();
  });
  it("cleans an uploaded Sky Cloud file if its row cannot be saved", async () => {
    const f = fixture(); f.failInsert.add("skycloud_files");
    await expect(fileActions['skydoc']!['exporter_pdf_vers_skycloud']!.run(f.ctx, { document: fileId })).rejects.toThrow();
    expect(f.remove).toHaveBeenCalledWith([f.upload.mock.calls[0]![0]]);
  });
  it("imports a PDF into a private SkySygn draft with verified owner email", async () => {
    const f = fixture(); expect(await skysygnActions.skysygn.importer_depuis_skycloud.run(f.ctx, { file_id: fileId })).toMatchObject({ id: "draft", status: "draft", pages: 1 });
    expect(f.bucket).toHaveBeenCalledWith("skysygn-documents");
    expect(mocks.register).toHaveBeenCalledWith(expect.objectContaining({ title: "Contrat", path: expect.stringMatching(new RegExp(`^${userId}/.*\\.pdf$`)) }), expect.objectContaining({ claims: { email: "Owner@Example.com" } }));
  });
  it.each([['type', { mime_type: "text/plain", name: "note.txt" }], ['size', { size: MAX_ATTACHMENT_BYTES + 1 }], ['owner', { user_id: "other" }], ['encrypted', { encrypted: true }], ['path', { storage_path: "other/original.pdf" }]])("rejects unsafe import: %s", async (_name, changes) => {
    const f = fixture(); Object.assign(f.tables['skycloud_files']![0]!, changes);
    await expect(skysygnActions.skysygn.importer_depuis_skycloud.run(f.ctx, { file_id: fileId })).rejects.toThrow(); expect(f.upload).not.toHaveBeenCalled();
  });
  it("archives the sealed PDF with hash and owner_id authorization", async () => {
    const f = fixture(); expect(await skysygnActions.skysygn.sauvegarder_pdf_signe_dans_skycloud.run(f.ctx, { id: fileId })).toMatchObject({ hash: "sha256", name: "Contrat-signe.pdf" });
    expect(f.filters).toContainEqual(["sygn_documents", "owner_id", userId]); expect(mocks.signed).toHaveBeenCalledWith(fileId);
  });
  it("cannot seal someone else's document", async () => {
    const f = fixture({ sygn_documents: [{ id: fileId, owner_id: "other" }] });
    await expect(skysygnActions.skysygn.sauvegarder_pdf_signe_dans_skycloud.run(f.ctx, { id: fileId })).rejects.toThrow(); expect(mocks.signed).not.toHaveBeenCalled();
  });
  it("attaches original Sky Cloud bytes to an owned Biz contact", async () => {
    const f = fixture(); expect(await fileActions['bizcontacts']!['joindre_fichier_skycloud']!.run(f.ctx, { file_id: fileId, contact_id: contactId })).toMatchObject({ id: "created", contact_id: contactId });
    expect(f.filters).toContainEqual(["biz_contacts", "user_id", userId]); expect(f.filters).toContainEqual(["skycloud_files", "user_id", userId]);
    expect(await f.upload.mock.calls[0]![1].text()).toBe("%PDF");
    expect(f.inserts).toContainEqual(["biz_documents", expect.objectContaining({ user_id: userId, contact_id: contactId, size: 4 })]);
  });
  it("removes the copied Biz file on insertion failure", async () => {
    const f = fixture(); f.failInsert.add("biz_documents");
    await expect(fileActions['bizcontacts']!['joindre_fichier_skycloud']!.run(f.ctx, { file_id: fileId, contact_id: contactId })).rejects.toThrow(); expect(f.remove).toHaveBeenCalledWith([f.upload.mock.calls[0]![0]]);
  });
  it("rejects an inaccessible contact before even downloading", async () => {
    const f = fixture({ biz_contacts: [] }); await expect(fileActions['bizcontacts']!['joindre_fichier_skycloud']!.run(f.ctx, { file_id: fileId, contact_id: contactId })).rejects.toThrow(); expect(f.download).not.toHaveBeenCalled();
  });
});
describe("Clients, propriétaire et Sendy", () => {
  it("normalizes a new client and uses owner_id", async () => {
    const f = fixture(); expect(await skysygnActions.skysygn.ajouter_client.run(f.ctx, { name: "Client", email: "Client@Example.com" })).toMatchObject({ email: "client@example.com" });
    expect(f.inserts).toContainEqual(["sygn_clients", { name: "Client", email: "client@example.com", owner_id: userId }]);
  });
  it("returns the existing client instead of creating a duplicate", async () => {
    const f = fixture({ sygn_clients: [{ id: "existing", name: "Client", email: "Client@Example.com", owner_id: userId }] });
    expect(await skysygnActions.skysygn.ajouter_client.run(f.ctx, { name: "Client", email: "client@example.com" })).toMatchObject({ id: "existing" }); expect(f.inserts).toHaveLength(0);
  });
  it("rejects malformed client inputs", async () => {
    const f = fixture(); await expect(skysygnActions.skysygn.ajouter_client.run(f.ctx, { name: "X", email: "bad" })).rejects.toThrow(); expect(f.inserts).toHaveLength(0);
  });
  it("resolves the real authenticated owner email", async () => {
    const f = fixture(); expect(await owner(f.ctx)).toMatchObject({ userId, claims: { email: "Owner@Example.com" } });
  });
  it("rejects a session belonging to a different user", async () => {
    const f = fixture(); f.getUser.mockResolvedValue({ data: { user: { id: "other", email: "other@example.com" } }, error: null }); await expect(owner(f.ctx)).rejects.toThrow("non vérifié");
  });
  it("resolves server clients without a local session by authenticated user id", async () => {
    const f = fixture();
    f.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    mocks.getUserById.mockResolvedValue({ data: { user: { id: userId, email: "server@example.com" } }, error: null });
    expect(await owner(f.ctx)).toMatchObject({ claims: { email: "server@example.com" } });
    expect(mocks.getUserById).toHaveBeenCalledWith(userId);
  });
  it("passes the verified email into sharing without requiring a self-client entry", async () => {
    const f = fixture();
    await skysygnActions.skysygn.envoyer_demande_signature.run(f.ctx, { id: fileId, fields: [{ id: contactId, kind: "signature", page: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.05, signer: 0 }], recipients: [{ name: "Owner", email: "Owner@Example.com" }] });
    expect(mocks.share).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ claims: { email: "Owner@Example.com" } }));
  });
  it("keeps Sendy's existing arguments unchanged when attachments are absent", async () => {
    const f = fixture(), mail = { to: "client@example.com", subject: "Bonjour", text: "Texte" };
    expect(await skyActions['sendy']!['envoyer_email_sendy']!.run(f.ctx, mail)).toMatchObject({ envoye: true, pieces_jointes_envoyees: 0 }); expect(mocks.mail).toHaveBeenCalledWith(f.ctx.db, userId, mail); expect(f.download).not.toHaveBeenCalled();
  });
  it("passes original bytes as base64 attachments and deduplicates file ids", async () => {
    const f = fixture(); expect(await skyActions['sendy']!['envoyer_email_sendy']!.run(f.ctx, { to: "client@example.com", subject: "Contrat", text: "Texte", skycloud_file_ids: [fileId, fileId] })).toMatchObject({ envoye: true, pieces_jointes_envoyees: 1 });
    expect(mocks.mail).toHaveBeenCalledWith(f.ctx.db, userId, expect.objectContaining({ attachments: [{ filename: "Contrat.pdf", contentType: "application/pdf", base64: btoa("%PDF") }] })); expect(f.download).toHaveBeenCalledTimes(1);
  });
  it("does not send a message if an attachment is inaccessible", async () => {
    const f = fixture({ skycloud_files: [] }); await expect(skyActions['sendy']!['envoyer_email_sendy']!.run(f.ctx, { to: "client@example.com", subject: "Contrat", text: "Texte", skycloud_file_ids: [fileId] })).rejects.toThrow(); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it("does not confirm an attachment count when the provider rejects the mail", async () => {
    const f = fixture(); mocks.mail.mockResolvedValue({ ok: false, error: "Envoi refusé" });
    expect(await skyActions['sendy']!['envoyer_email_sendy']!.run(f.ctx, { to: "client@example.com", subject: "Contrat", text: "Texte", skycloud_file_ids: [fileId] })).toEqual({ error: "Envoi refusé", open: "/sendy" });
  });
  it("enforces a maximum of five file ids at validation", () => {
    expect(skyActions['sendy']!['envoyer_email_sendy']!.input.safeParse({ to: "a@b.fr", subject: "S", text: "T", skycloud_file_ids: Array(6).fill(fileId) }).success).toBe(false);
  });
  it("rejects an attachment larger than the memory-safe allowance", async () => {
    const f = fixture(); Object.assign(f.tables['skycloud_files']![0]!, { size: MAX_ATTACHMENT_BYTES + 1 }); await expect(cloudMailAttachments(f.ctx, [fileId])).rejects.toThrow("volumineux"); expect(f.download).not.toHaveBeenCalled();
  });
});