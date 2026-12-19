// Vercel serverless function: every /api/... request is sent here by vercel.json.
// The API itself lives in apps/api; `npm run build` compiles it to apps/api/dist first.
export { default } from '../apps/api/dist/vercel.js';
