import { z } from "zod";
import { appTool, text, id, requestId, checked } from "./new-app-tool-rules.server";
import type { Action, Ctx } from "./assistant-apps.server";
import { saveCloudBlob } from "./assistant-bridge-actions.server";
import { cloudFile, safeFileName } from "./aura-cloud-files.server";
import { blocksToPdf, documentBlocks } from "./aura-file-conversion.server";
import { displayedSheet, sheetToCsv } from "./skytab-data";
import { requireOwned } from "./cross-app-rules.server";
const dossier = text("Dossier Sky Cloud ; absent : dossier par défaut. Créé automatiquement si nécessaire.", 120).optional();
async function named(ctx: Ctx, table: string, value: string, column: string) {
  let q = ctx.db.from(table).select("*").eq("user_id", ctx.userId);
  q = z.string().uuid().safeParse(value).success ? q.eq("id", value) : q.ilike(column, value.replace(/[\\%_]/g, "\\$&"));
  const rows = checked(await q.limit(2), "Lecture impossible.");
  if (!rows?.length) throw new Error("Document introuvable ou inaccessible.");
  if (rows.length > 1) throw new Error("Plusieurs documents portent ce nom : utilisez l’identifiant.");
  return rows[0];
}
export const fileActions: Record<string, Record<string, Action>> = {
  skydoc: {
    exporter_pdf_vers_skycloud: appTool("skydoc", "exporter_pdf_vers_skycloud", "Exporter un document SkyDoc en PDF lisible vers Sky Cloud pour réutiliser son file_id dans d’autres outils.", {
      document: text("Identifiant ou titre exact du document SkyDoc.", 200), dossier, requestId,
    }, true, async (ctx, d) => {
      const doc = await named(ctx, "skydoc_documents", d.document, "title");
      const title = doc.title || "Document";
      const bytes = await blocksToPdf(title, documentBlocks(doc.content ?? ""));
      return saveCloudBlob(ctx, d.dossier ?? "Documents", `${safeFileName(title)}.pdf`, new Blob([Uint8Array.from(bytes).buffer], { type: "application/pdf" }));
    }),
  },
  skytab: {
    exporter_vers_skycloud: appTool("skytab", "exporter_vers_skycloud", "Exporter la version courante d’un tableur SkyTab en PDF ou CSV dans Sky Cloud.", {
      tableur: text("Identifiant ou nom exact du tableur.", 200), format: z.enum(["pdf", "csv"]).describe("Format du fichier exporté."), dossier, requestId,
    }, true, async (ctx, d) => {
      const sheet = await named(ctx, "skytab_sheets", d.tableur, "name");
      const result = displayedSheet(sheet);
      if (!result) throw new Error("Le tableur ne contient aucune donnée exportable.");
      const blob = d.format === "csv" ? new Blob([sheetToCsv(result)], { type: "text/csv;charset=utf-8" }) : new Blob([Uint8Array.from(await blocksToPdf(sheet.name, [{ kind: "table", rows: [result.columns.map((c) => c.label), ...result.rows] }])).buffer], { type: "application/pdf" });
      return { ...await saveCloudBlob(ctx, d.dossier ?? "Documents", `${safeFileName(sheet.name)}.${d.format}`, blob), format: d.format };
    }),
  },
  bizcontacts: {
    joindre_fichier_skycloud: appTool("bizcontacts", "joindre_fichier_skycloud", "Joindre un fichier original de Sky Cloud aux documents d’un contact Biz Contacts appartenant à l’utilisateur.", {
      contact_id: id("Identifiant de votre contact Biz Contacts."), file_id: id("Identifiant du fichier Sky Cloud à joindre."), requestId,
    }, true, async (ctx, d) => {
      await requireOwned(ctx, "biz_contacts", d.contact_id);
      const { file, blob } = await cloudFile(ctx, d.file_id);
      const path = `${ctx.userId}/${d.contact_id}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const storage = ctx.db.storage.from("bizcontacts-documents");
      const mime = file.mime_type || blob.type || "application/octet-stream";
      const upload = await storage.upload(path, blob, { contentType: mime, upsert: false });
      if (upload.error) throw new Error("Téléversement du document impossible.");
      const { data, error } = await ctx.db.from("biz_documents").insert({ user_id: ctx.userId, contact_id: d.contact_id, name: file.name, storage_path: path, size: blob.size, mime }).select("id").single();
      if (error || !data) { await storage.remove([path]); throw new Error("Enregistrement du document impossible."); }
      return { id: data.id, contact_id: d.contact_id, name: file.name, open: `/bizcontacts/contacts/${d.contact_id}` };
    }),
  },
};