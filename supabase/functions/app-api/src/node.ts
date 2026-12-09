// Node 서버로 실행 (로컬 개발, 또는 국내 클라우드로 옮긴 뒤).
// 사용: APP_DB_URL=postgres://… PUBLIC_BASE_URL=http://localhost:8787 npm start
import { serve } from '@hono/node-server';
import { appFromEnv } from './env.ts';

const app = appFromEnv((k) => process.env[k]);
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`App API: http://localhost:${port}/v1/config`));
