import zlib from 'node:zlib';
import { extractText } from 'unpdf';

/**
 * Extracts plain text from a base64-encoded DOCX buffer without external ZIP deps
 * by scanning local file headers for `word/document.xml`.
 */
export function extractDocxText(buffer: Buffer): string {
  let offset = 0;
  while (offset + 30 < buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) {
      // Advance to next potential PK signature
      const next = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset + 1);
      if (next === -1) break;
      offset = next;
      continue;
    }

    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    const fileName = buffer.toString('utf8', nameStart, nameStart + fileNameLen);

    if (fileName === 'word/document.xml' && compressedSize > 0 && dataStart + compressedSize <= buffer.length) {
      const raw = buffer.subarray(dataStart, dataStart + compressedSize);
      const xmlBuf =
        compression === 8 ? zlib.inflateRawSync(raw) : compression === 0 ? raw : Buffer.alloc(0);
      const xml = xmlBuf.toString('utf8');
      return xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    offset = dataStart + Math.max(1, compressedSize);
  }
  return '';
}

export async function extractResumeFileText(params: {
  fileName: string;
  base64Content: string;
}): Promise<string> {
  const cleanB64 = params.base64Content.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleanB64, 'base64');
  const lower = params.fileName.toLowerCase();

  if (lower.endsWith('.pdf')) {
    const result = await extractText(new Uint8Array(buf), { mergePages: true });
    const text = Array.isArray(result.text)
      ? result.text.join('\n')
      : String(result.text || '');
    return text.trim();
  }

  if (lower.endsWith('.docx')) {
    const text = extractDocxText(buf);
    if (!text) {
      throw new Error('Could not extract text from DOCX file.');
    }
    return text;
  }

  return buf.toString('utf8').trim();
}
