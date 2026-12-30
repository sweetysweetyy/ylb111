import { z } from "zod";
import type { Action } from "./assistant-apps.server";
import { validateAttachments } from "./aura-attachments";
import { requireOwned } from "./cross-app-rules.server";
import { executeToolOnce } from "./tool-execution.server";

const attachInput = z
  .object({
    contact_id: z
      .string()
      .uuid()
      .describe("Identifiant de votre fiche Biz Contacts, existante ou tout juste créée."),
    attachment_index: z
      .number()
      .int()
      .min(0)
      .max(2)
      .describe("Index du fichier joint au message actuel : 0, 1 ou 2."),
  })
  .strict();

export const attachBizDocument: Action = {
  description:
    "Joindre le fichier original envoyé à Aura aux documents d’une fiche Biz Contacts. Pour une nouvelle fiche, appeler creer_contact d’abord puis utiliser son id. contact_id est requis ; attachment_index est l’index de la pièce jointe (0 pour la première). Ne pas inventer le contenu du fichier.",
  input: attachInput,
  run: async (ctx, raw) => {
    const input = attachInput.parse(raw);
    await requireOwned(ctx, "biz_contacts", input.contact_id);
    const original = ctx.attachments?.[input.attachment_index];
    if (!original) throw new Error("Pièce jointe introuvable dans ce message.");
    const [file] = validateAttachments([original]);
    if (!file) throw new Error("Pièce jointe introuvable dans ce message.");
    return executeToolOnce(
      ctx.userId,
      "bizcontacts__joindre_fichier",
      { ...input, file },
      async () => {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_") || "piece-jointe";
        const path = `${ctx.userId}/${input.contact_id}/${crypto.randomUUID()}-${safeName}`;
        const storage = ctx.db.storage.from("bizcontacts-documents");
        const upload = await storage.upload(path, bytes, { contentType: file.mime, upsert: false });
        if (upload.error) throw new Error("Téléversement du document impossible.");
        const { data, error } = await ctx.db
          .from("biz_documents")
          .insert({
            user_id: ctx.userId,
            contact_id: input.contact_id,
            name: file.name,
            storage_path: path,
            size: bytes.byteLength,
            mime: file.mime,
          })
          .select("id")
          .single();
        if (error || !data) {
          await storage.remove([path]);
          throw new Error("Enregistrement du document impossible.");
        }
        return {
          id: data.id,
          contact_id: input.contact_id,
          name: file.name,
          open: `/bizcontacts/contacts/${input.contact_id}`,
        };
      },
    );
  },
};
