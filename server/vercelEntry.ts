import type { IncomingMessage, ServerResponse } from 'http';
import { attachErrorHandler, createApiApp } from '../server.ts';

const app = createApiApp();
attachErrorHandler(app);

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || '/';

  if (rawUrl.includes('__path=')) {
    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      const rawPath = parsed.searchParams.get('__path');
      if (rawPath) {
        const cleanPath = rawPath.startsWith('/api/')
          ? rawPath
          : `/api/${rawPath.replace(/^\/+/, '')}`;
        parsed.searchParams.delete('__path');
        const query = parsed.searchParams.toString();
        req.url = query ? `${cleanPath}?${query}` : cleanPath;
      }
    } catch {
      // Leave req.url unchanged if parsing fails
    }
  } else if (rawUrl === '/api/index' || rawUrl.startsWith('/api/index?')) {
    const matched = (req.headers['x-forwarded-uri'] || req.headers['x-original-url'] || '') as string;
    if (matched.startsWith('/api/')) {
      req.url = matched;
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
