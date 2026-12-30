import type { Ctx } from "./assistant-apps.server";
import type { MailAttachment } from "@/sendy/lib/sendy.server";
import { owned } from "./new-app-tool-rules.server";
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").slice(0, 150) || "Document";
export async function cloudFile(ctx: Ctx, fileId: string, max = MAX_ATTACHMENT_BYTES, pdfOnly = false) {
  const file = await owned(ctx, "skycloud_files", fileId);
  if (file.encrypted) throw new Error("Déchiffrez le fichier dans Sky Cloud avant de le transférer.");
  if (pdfOnly && file.mime_type !== "application/pdf" && !/\.pdf$/i.test(file.name)) throw new Error("Un fichier PDF est requis.");
  if (file.size > max) throw new Error("Fichier trop volumineux.");
  if (typeof file.storage_path !== "string" || !file.storage_path.startsWith(`${ctx.userId}/`) || file.storage_path.split("/").some((part: string) => !part || part === "." || part === "..")) throw new Error("Fichier inaccessible.");
  const { data: blob, error } = await ctx.db.storage.from("skycloud-files").download(file.storage_path);
  if (error || !blob) throw new Error("Téléchargement du fichier impossible.");
  if (blob.size > max) throw new Error("Fichier trop volumineux.");
  return { file, blob: blob as Blob };
}
export async function cloudMailAttachments(ctx: Ctx, ids: string[]): Promise<MailAttachment[]> {
  const attachments: MailAttachment[] = [];
  let total = 0;
  for (const id of [...new Set(ids)]) {
    const { file, blob } = await cloudFile(ctx, id, MAX_ATTACHMENT_BYTES - total);
    total += blob.size;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    attachments.push({ filename: file.name, contentType: file.mime_type || blob.type || "application/octet-stream", base64: btoa(binary) });
  }
  return attachments;
}