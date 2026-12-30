import { z } from "zod";
import { appTool, checked, id, limit, owned, requestId, text } from "./new-app-tool-rules.server";
import { fieldsSchema, recipientSchema } from "@/skysygn/lib/signing-schema";
import type { Ctx } from "./assistant-apps.server";
import { clientSchema, normalizeEmail } from "@/skysygn/lib/client-access";
import { MAX_FILE_SIZE } from "@/skysygn/lib/signing-schema";
import { cloudFile, safeFileName } from "./aura-cloud-files.server";
import { saveCloudBlob } from "./assistant-bridge-actions.server";
const app = "skysygn", open = "/skysygn/dashboard";
const documentId = id("Identifiant du document SkySygn appartenant à l’utilisateur.");
export const owner = async (ctx: Ctx) => {
  const { data } = await ctx.db.auth.getUser();
  let user = data.user;
  // Middleware/automation clients have no local session; userId was authenticated by the caller.
  if (!user) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const resolved = await supabaseAdmin.auth.admin.getUserById(ctx.userId);
    if (resolved.error) throw new Error("Utilisateur connecté non vérifié.");
    user = resolved.data.user;
  }
  if (!user || user.id !== ctx.userId) throw new Error("Utilisateur connecté non vérifié.");
  return { supabase: ctx.db, userId: ctx.userId, claims: { email: user.email ?? "" } };
};
const signLink = (token: string) => `/skysygn-sign/${token}`;
export const skysygnActions = { [app]: {
  importer_depuis_skycloud: appTool(app, "importer_depuis_skycloud", "Copier votre PDF Sky Cloud vers un brouillon SkySygn prêt à préparer pour la signature.", {
    file_id: id("Identifiant du PDF dans Sky Cloud."), title: text("Titre du brouillon ; absent : nom du fichier.", 200).optional(), requestId,
  }, true, async (ctx, d) => {
    const context = await owner(ctx);
    const { file, blob } = await cloudFile(ctx, d.file_id, MAX_FILE_SIZE, true);
    const path = `${ctx.userId}/${crypto.randomUUID()}-${safeFileName(file.name.replace(/\.pdf$/i, ""))}.pdf`;
    const storage = ctx.db.storage.from("skysygn-documents");
    const upload = await storage.upload(path, blob, { contentType: "application/pdf", upsert: false });
    if (upload.error) throw new Error("Import du PDF impossible.");
    const { registerDocumentForOwner } = await import("@/skysygn/lib/document-tools.server");
    // Keep uploaded evidence if registration might have succeeded before a later audit error.
    const doc = await registerDocumentForOwner({ title: d.title ?? file.name.replace(/\.pdf$/i, ""), path }, context);
    return { id: doc.id, title: doc.title, status: doc.status, pages: doc.page_count, open };
  }),
  ajouter_client: appTool(app, "ajouter_client", "Ajouter un client SkySygn ; renvoyer le client existant si son e-mail est déjà autorisé.", {
    name: clientSchema.shape.name.describe("Nom du client SkySygn."), email: clientSchema.shape.email.describe("E-mail du client ; normalisé sans espaces et en minuscules."), requestId,
  }, true, async (ctx, d) => {
    const input = clientSchema.parse(d);
    const clients = checked(await ctx.db.from("sygn_clients").select("id,name,email").eq("owner_id", ctx.userId).limit(1000), "Impossible de vérifier les clients.");
    const existing = (clients ?? []).find((c) => normalizeEmail(c.email) === input.email);
    const client = existing ?? checked(await ctx.db.from("sygn_clients").insert({ ...input, owner_id: ctx.userId }).select("id,name,email").single(), "Impossible d’ajouter le client.");
    return { ...client, open };
  }),
  sauvegarder_pdf_signe_dans_skycloud: appTool(app, "sauvegarder_pdf_signe_dans_skycloud", "Archiver votre document entièrement signé, scellé et avec son empreinte dans Sky Cloud.", {
    id: documentId, dossier: text("Dossier Sky Cloud ; absent : Contrats signés. Créé si nécessaire.", 120).optional(), requestId,
  }, true, async (ctx, d) => {
    await owned(ctx, "sygn_documents", d.id, "owner_id");
    const { buildSignedPdf } = await import("@/skysygn/lib/signed-pdf.server");
    const pdf = await buildSignedPdf(d.id);
    return { ...await saveCloudBlob(ctx, d.dossier ?? "Contrats signés", safeFileName(pdf.title), new Blob([Uint8Array.from(pdf.bytes).buffer], { type: "application/pdf" })), hash: pdf.hash };
  }),
  creer_document: appTool(app, "creer_document", "Enregistrer un PDF déjà déposé dans le stockage SkySygn de l’utilisateur pour le préparer à la signature.", {
    title: text("Titre du document.", 200), fileName: text("Nom du fichier PDF, pour information.", 255).optional(),
    path: text("Chemin de stockage du PDF, commençant par l’identifiant de l’utilisateur.", 500), requestId,
  }, true, async (ctx, d) => {
    const { registerDocumentForOwner } = await import("@/skysygn/lib/document-tools.server");
    const doc = await registerDocumentForOwner({ title: d.title, path: d.path }, await owner(ctx));
    return { id: doc.id, title: doc.title, status: doc.status, pages: doc.page_count, open };
  }),
  envoyer_demande_signature: appTool(app, "envoyer_demande_signature", "Partager un document brouillon avec ses signataires (déjà présents dans Mes clients) et renvoyer leurs liens personnels de signature, sans envoyer d’e-mail.", {
    id: documentId, fields: fieldsSchema.min(1).describe("Champs à placer ; chaque signataire doit avoir au moins un champ signature."),
    recipients: z.array(recipientSchema).min(1).max(20).describe("Signataires dans l’ordre de leur index."), requestId,
  }, true, async (ctx, d) => {
    const { shareDocumentForOwner } = await import("@/skysygn/lib/document-tools.server");
    const shares = await shareDocumentForOwner({ id: d.id, fields: d.fields, recipients: d.recipients }, await owner(ctx));
    return { signers: shares.map((s) => ({ name: s.name, email: s.email, link: signLink(s.token) })), open };
  }),
  verifier_statut_signature: appTool(app, "verifier_statut_signature", "Consulter l’état d’un document et de chacun de ses signataires, ou lister les documents récents.", {
    id: documentId.optional().describe("Document ; absent : liste des documents récents."), limit,
  }, false, async (ctx, d) => {
    if (!d.id) return { documents: checked(await ctx.db.from("sygn_documents").select("id,title,status,page_count,created_at").eq("owner_id", ctx.userId).order("created_at", { ascending: false }).limit(d.limit)), open };
    const doc = await owned(ctx, "sygn_documents", d.id, "owner_id");
    const signers = checked(await ctx.db.from("sygn_recipients").select("id,name,email,signer_index,signed_at,expires_at").eq("document_id", d.id).eq("owner_id", ctx.userId).order("signer_index"));
    const now = Date.now();
    return { id: doc.id, title: doc.title, status: doc.status, signers: (signers as { expires_at: string; signed_at: string | null }[]).map((s) => ({ ...s, state: s.signed_at ? "signé" : new Date(s.expires_at).getTime() < now ? "expiré" : "en attente" })), open };
  }),
  relancer_signataire: appTool(app, "relancer_signataire", "Renouveler le lien de signature d’un signataire en attente (30 jours) et renvoyer le nouveau lien, sans envoyer d’e-mail.", {
    recipientId: id("Identifiant du signataire en attente."), requestId,
  }, true, async (ctx, d) => {
    const { renewLinkForOwner } = await import("@/skysygn/lib/document-tools.server");
    const { token } = await renewLinkForOwner({ id: d.recipientId }, await owner(ctx));
    return { link: signLink(token), open };
  }),
  telecharger_pdf_signe: appTool(app, "telecharger_pdf_signe", "Produire le PDF final scellé d’un document entièrement signé et renvoyer une URL sécurisée valable 10 minutes.", {
    id: documentId, requestId,
  }, true, async (ctx, d) => {
    await owned(ctx, "sygn_documents", d.id, "owner_id");
    const { buildSignedPdf } = await import("@/skysygn/lib/signed-pdf.server");
    const pdf = await buildSignedPdf(d.id);
    const path = `${ctx.userId}/signed/${d.id}.pdf`;
    const up = await ctx.db.storage.from("skysygn-documents").upload(path, pdf.bytes, { contentType: "application/pdf", upsert: true });
    if (up.error) throw new Error("Le PDF signé n’a pas pu être préparé.");
    const url = checked(await ctx.db.storage.from("skysygn-documents").createSignedUrl(path, 600), "Lien de téléchargement indisponible.");
    return { title: pdf.title, hash: pdf.hash, url: url!.signedUrl, open };
  }),
  analyser_contrat_ia: appTool(app, "analyser_contrat_ia", "Analyser le contrat avec l’IA : résumé, parties, dates, obligations et clauses à vérifier (pas une validation juridique).", {
    id: documentId, requestId,
  }, true, async (ctx, d) => {
    const { analyzeDocumentForOwner } = await import("@/skysygn/lib/document-tools.server");
    return { ...await analyzeDocumentForOwner({ id: d.id }, await owner(ctx)), open };
  }),
} };
