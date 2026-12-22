import type { IncomingMessage, ServerResponse } from 'http';
import { attachErrorHandler, createApiApp } from '../server.ts';

const app = createApiApp();
attachErrorHandler(app);

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url && req.url.includes('__path=')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const originalPath = parsed.searchParams.get('__path');
      if (originalPath && originalPath.startsWith('/api/')) {
        parsed.searchParams.delete('__path');
        const query = parsed.searchParams.toString();
        req.url = query ? `${originalPath}?${query}` : originalPath;
      }
    } catch {
      // Leave req.url unchanged if parsing fails
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
