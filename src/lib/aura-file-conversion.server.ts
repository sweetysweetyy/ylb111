/** DOM-free export: no HTML renderer, browser or filesystem is used. */
export type PdfBlock = { kind: "heading" | "paragraph" | "item"; text: string; level?: number } | { kind: "table"; rows: string[][] };
const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|nbsp|amp|lt|gt|quot|apos|#39);/gi, (all, key: string) => {
  const entities: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  if (!key.startsWith("#")) return entities[key.toLowerCase()] ?? all;
  const n = key.toLowerCase().startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
const plain = (s: string) => decode(s.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")).replace(/[ \t]+/g, " ").trim();
export function documentBlocks(html: string): PdfBlock[] {
  if (html.length > 1_000_000) throw new Error("Document trop volumineux pour cet export.");
  const source = html.replace(/<!--[^]*?-->/g, "").replace(/<(script|style|iframe|svg)\b[^>]*>[^]*?<\/\1>/gi, "");
  const blocks: PdfBlock[] = [];
  const pattern = /<table\b[^>]*>[^]*?<\/table>|<(h[1-6]|p|li)\b[^>]*>([^]*?)<\/\1>/gi;
  let end = 0;
  const append = (s: string) => { const text = plain(s); if (text) blocks.push({ kind: "paragraph", text }); };
  for (const match of source.matchAll(pattern)) {
    append(source.slice(end, match.index));
    end = match.index + match[0].length;
    if (/^<table/i.test(match[0])) {
      const rows = [...match[0].matchAll(/<tr\b[^>]*>([^]*?)<\/tr>/gi)].map((r) =>
        [...(r[1] ?? "").matchAll(/<t[dh]\b[^>]*>([^]*?)<\/t[dh]>/gi)].map((c) => plain(c[1] ?? "")));
      if (rows.length) blocks.push({ kind: "table", rows });
    } else {
      const tag = match[1] ?? "p", text = plain(match[2] ?? "");
      if (text) blocks.push(tag.startsWith("h") ? { kind: "heading", text, level: Number(tag[1]) } : { kind: tag === "li" ? "item" : "paragraph", text });
    }
  }
  append(source.slice(end));
  return blocks;
}
export async function blocksToPdf(title: string, blocks: PdfBlock[]): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  let y = 20;
  const text = (value: string, size: number, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(value, 170) as string[];
    for (const line of lines) {
      if (y > 275) { pdf.addPage(); y = 20; }
      pdf.text(line, 20, y); y += size * 0.45;
    }
    y += 4;
  };
  text(title, 20, true);
  for (const block of blocks) {
    if (block.kind === "table") {
      autoTable(pdf, { startY: y, body: block.rows, margin: { left: 20, right: 20, top: 20, bottom: 20 }, styles: { font: "helvetica", fontSize: 10, overflow: "linebreak" } });
      y = ((pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
    } else text(block.kind === "item" ? `- ${block.text}` : block.text, block.kind === "heading" ? Math.max(12, 19 - (block.level ?? 1)) : 11, block.kind === "heading");
  }
  return new Uint8Array(pdf.output("arraybuffer"));
}