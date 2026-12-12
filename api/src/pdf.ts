import { spawn } from "node:child_process";
export type Page = { page: number; text: string };
export type Passage = Page;
export async function extractPdf(bytes: Buffer): Promise<Page[]> {
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
    throw new Error("Only valid PDF files are accepted.");
  return new Promise((resolve, reject) => {
    const child = spawn("pdftotext", ["-layout", "-enc", "UTF-8", "-", "-"], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("PDF extraction timed out."));
    }, 30_000);
    child.stdout.on("data", (b: Buffer) => {
      size += b.length;
      if (size > 3_000_000) {
        child.kill("SIGKILL");
        reject(new Error("PDF text exceeds the processing limit."));
      } else chunks.push(b);
    });
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.on("error", () => {
      clearTimeout(timer);
      reject(new Error("PDF extraction is unavailable."));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        return reject(
          new Error("Could not read this PDF. It may be encrypted or damaged."),
        );
      const parts = Buffer.concat(chunks).toString("utf8").split("\f");
      if (!parts.at(-1)?.trim()) parts.pop();
      if (parts.length > 200)
        return reject(new Error("PDFs are limited to 200 pages."));
      const pages = parts.map((text, i) => ({
        page: i + 1,
        text: text.trim(),
      }));
      if (!pages.some((p) => p.text.length >= 10))
        return reject(
          new Error(
            "No selectable text found. Scanned PDFs need OCR, which is not supported.",
          ),
        );
      resolve(pages);
    });
    child.stdin.end(bytes);
  });
}
export function chunkPages(pages: Page[]): Passage[] {
  const result: Passage[] = [];
  for (const p of pages) {
    const lines = p.text
      .replace(/\r/g, "")
      .split("\n")
      .flatMap((l) => (l.length > 1100 ? l.match(/.{1,1000}/g) || [] : [l]));
    let current: string[] = [];
    let size = 0;
    for (const line of lines) {
      if (current.length && size + line.length > 1450) {
        const previous = current.join("\n").trim();
        if (previous) result.push({ page: p.page, text: previous });
        current = current.slice(-2);
        size = current.join("\n").length;
        if (size + line.length > 1450) {
          current = [];
          size = 0;
        }
      }
      current.push(line);
      size += line.length + 1;
    }
    if (current.join("\n").trim())
      result.push({ page: p.page, text: current.join("\n").trim() });
  }
  return result;
}
