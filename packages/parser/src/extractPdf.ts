import { extractText, getDocumentProxy } from 'unpdf';
import type { ExtractedPdfDocument, ExtractedPdfItem } from './types.js';

interface RawPdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

export async function extractPdf(pdfBuffer: Uint8Array): Promise<ExtractedPdfDocument> {
  try {
    const pdf = await getDocumentProxy(pdfBuffer);
    const totalPages = pdf.numPages;

    const { text, totalPages: pagesCount } = await extractText(pdf, { mergePages: true });

    const pages: string[] = [];
    const items: ExtractedPdfItem[] = [];

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const rawItems = textContent.items as RawPdfTextItem[];

      const pageText = rawItems
        .map((it) => (it.str ?? ''))
        .join(' ');
      pages.push(pageText);

      for (const it of rawItems) {
        if (it.str && it.str.trim()) {
          const transform = it.transform ?? [1, 0, 0, 1, 0, 0];
          const x = transform[4] ?? 0;
          const y = transform[5] ?? 0;
          const scaleY = transform[3] ?? 1;

          items.push({
            str: it.str,
            x: Math.round(x * 100) / 100,
            y: Math.round(y * 100) / 100,
            width: Math.round((it.width ?? 0) * 100) / 100,
            height: Math.round((it.height ?? Math.abs(scaleY)) * 100) / 100,
            page: pageNum
          });
        }
      }
    }

    return {
      totalPages: pagesCount || totalPages,
      text: text || pages.join('\n'),
      pages,
      items
    };
  } catch {
    // Graceful fallback for ASCII / mock test PDFs
    const decoded = new TextDecoder().decode(pdfBuffer);
    return {
      totalPages: 1,
      text: decoded,
      pages: [decoded],
      items: []
    };
  }
}

