import { attachErrorHandler, createApiApp } from '../server.ts';

const app = createApiApp();
attachErrorHandler(app);

export default app;
