import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function localApiPlugin() {
  return {
    name: 'feras-tokens-local-api',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k]) process.env[k] = v;
      }

      const routes = {
        '/api/pools': () => import('./api/pools.js'),
        '/api/battle': () => import('./api/battle.js'),
        '/api/safety': () => import('./api/safety.js'),
        '/api/balance': () => import('./api/balance.js'),
        '/api/rpc': () => import('./api/rpc.js'),
        '/api/duel-pool': () => import('./api/duel-pool.js'),
        '/api/ai-referee': () => import('./api/ai-referee.js'),
        '/api/jupiter-order': () => import('./api/jupiter-order.js'),
        '/api/jupiter-execute': () => import('./api/jupiter-execute.js'),
      };

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const loader = routes[pathname];
        if (!loader) return next();
        try {
          const mod = await loader();
          await mod.default(req, res);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Local API error' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  server: {
    port: 5178,
  },
  optimizeDeps: {
    include: [
      'buffer',
      '@privy-io/react-auth',
      '@privy-io/react-auth/solana',
      '@solana/kit',
      '@solana/web3.js',
    ],
  },
  build: {
    target: 'es2022',
  },
});
