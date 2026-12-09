// Supabase Edge Function 입구. 주소: https://<프로젝트>.supabase.co/functions/v1/app-api/v1/...
// 앱 코드는 src/app.ts (플랫폼 무관). 여기서는 주소 앞부분만 맞춘다.
import { Hono } from 'hono';
import { appFromEnv } from './src/env.ts';

const api = appFromEnv((k) => Deno.env.get(k));
const root = new Hono();
root.route('/app-api', api); // Supabase는 함수 이름을 경로에 붙여서 넘긴다
root.route('/', api);

Deno.serve(root.fetch);
