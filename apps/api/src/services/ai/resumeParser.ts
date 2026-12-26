import zlib from 'node:zlib';
import { extractText } from 'unpdf';

const MAX_DECODED_FILE_BYTES = 6 * 1024 * 1024; // 6 MB
const MAX_DOCX_XML_BYTES = 4 * 1024 * 1024; // 4 MB ZIP-bomb cap
const PDF_PARSE_TIMEOUT_MS = 12_000;
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'] as const;

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br\s*\/?>/g, '\n')
    .replace(/<w:tab\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts plain text from a DOCX buffer without external ZIP deps
 * by scanning local file headers for `word/document.xml` with strict bounds & ZIP-bomb limits.
 */
export function extractDocxText(buffer: Buffer): string {
  if (buffer.length < 30 || buffer.length > MAX_DECODED_FILE_BYTES) {
    throw new Error('DOCX file size is invalid or exceeds 6 MB limit.');
  }
  if (buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new Error('Invalid DOCX archive header.');
  }

  let offset = 0;
  let entriesScanned = 0;
  while (offset + 30 <= buffer.length && entriesScanned < 500) {
    entriesScanned++;
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) {
      const next = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset + 1);
      if (next === -1) break;
      offset = next;
      continue;
    }

    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;

    if (dataStart > buffer.length) break;

    const fileName = buffer.toString('utf8', nameStart, nameStart + fileNameLen);

    if (uncompressedSize > MAX_DOCX_XML_BYTES || compressedSize > MAX_DECODED_FILE_BYTES) {
      throw new Error('DOCX entry exceeds safe decompression size limit.');
    }

    if (fileName === 'word/document.xml') {
      const endOffset = dataStart + compressedSize;
      if (compressedSize === 0 || endOffset > buffer.length) {
        throw new Error('Malformed or truncated DOCX document.xml entry.');
      }
      const raw = buffer.subarray(dataStart, endOffset);
      let xmlBuf: Buffer;
      if (compression === 8) {
        xmlBuf = zlib.inflateRawSync(raw, { maxOutputLength: MAX_DOCX_XML_BYTES });
      } else if (compression === 0) {
        xmlBuf = raw;
      } else {
        throw new Error('Unsupported DOCX compression method.');
      }
      return decodeXmlEntities(xmlBuf.toString('utf8'));
    }

    offset = dataStart + Math.max(1, compressedSize);
  }
  return '';
}

export async function extractResumeFileText(params: {
  fileName: string;
  base64Content: string;
}): Promise<string> {
  const lower = params.fileName.trim().toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Unsupported resume format. Please upload PDF, DOCX, TXT, or MD.');
  }

  const cleanB64 = params.base64Content.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleanB64, 'base64');

  if (buf.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buf.length > MAX_DECODED_FILE_BYTES) {
    throw new Error('Resume file exceeds the 6 MB decoded size limit.');
  }

  if (lower.endsWith('.pdf')) {
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('Invalid PDF file header.');
    }
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        extractText(new Uint8Array(buf), { mergePages: true }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('PDF parsing timed out.')), PDF_PARSE_TIMEOUT_MS);
        }),
      ]);
      const text = (
        Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '')
      ).trim();
      if (!text) {
        throw new Error(
          'No selectable text found in PDF. If this is a scanned/image-only PDF, paste your resume text directly.'
        );
      }
      return text;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF parsing failed';
      if (/password|encrypted/i.test(msg)) {
        throw new Error('Password-protected PDFs are not supported. Please upload an unlocked PDF.');
      }
      throw new Error(msg);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (lower.endsWith('.docx')) {
    const text = extractDocxText(buf);
    if (!text) {
      throw new Error('Could not extract text from DOCX file.');
    }
    return text;
  }

  // .txt / .md — reject binary content containing NUL bytes
  if (buf.includes(0)) {
    throw new Error('Binary content detected in text resume file.');
  }
  const text = buf.toString('utf8').trim();
  if (!text) {
    throw new Error('Uploaded text resume is empty.');
  }
  return text;
}
