import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import type { Express, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.ts';

export const UPLOAD_DIR = path.resolve(process.env['UPLOAD_DIR'] || 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
  '.mp3',
  '.m4a',
  '.ogg',
  '.wav',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.zip',
  '.txt',
  '.csv',
]);

const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/x-m4a',
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'text/plain',
  'text/csv',
];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    const uniqueName = `${crypto.randomUUID()}${safeExt}`;
    cb(null, uniqueName);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max
    files: 6,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = ALLOWED_MIME_PREFIXES.some((prefix) => file.mimetype.toLowerCase().startsWith(prefix));
    if (!ALLOWED_EXTENSIONS.has(ext) && !mimeOk) {
      cb(new Error('This file type is not permitted.'));
      return;
    }
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file extension.'));
      return;
    }
    cb(null, true);
  },
});

export function inferMediaCategory(mimeType: string): 'image' | 'video' | 'voice' | 'document' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'voice';
  return 'document';
}

export function getDirectorySizeBytes(dirPath: string = UPLOAD_DIR): number {
  try {
    if (!fs.existsSync(dirPath)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dirPath)) {
      const full = path.join(dirPath, entry);
      const stat = fs.statSync(full);
      if (stat.isFile()) total += stat.size;
    }
    return total;
  } catch {
    return 0;
  }
}

export function registerUploadRoutes(app: Express): void {
  // General authenticated media upload (posts, profiles, stories, reels, marketplace)
  app.post('/api/upload', requireAuth, uploadMiddleware.array('files', 6), (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (!files.length) {
      res.status(400).json({ error: 'No files were uploaded.' });
      return;
    }
    const items = files.map((file) => ({
      storedName: file.filename,
      fileName: path.basename(file.originalname).slice(0, 180),
      mimeType: file.mimetype,
      fileSize: file.size,
      category: inferMediaCategory(file.mimetype),
      url: `/api/files/${encodeURIComponent(file.filename)}`,
    }));
    res.json({ files: items });
  });

  // Safe authenticated file serving with path-traversal confinement
  app.get('/api/files/:storedName', (req: Request, res: Response) => {
    const rawName = String(req.params.storedName ?? '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, rawName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Forbidden file path.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const isSafeInline = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.mp3', '.m4a', '.ogg', '.wav', '.pdf'].includes(ext);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (req.query.download === '1' || !isSafeInline) {
      res.setHeader('Content-Disposition', `attachment; filename="${rawName}"`);
    }
    res.sendFile(resolved);
  });
}
