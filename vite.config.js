import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'local-api-admin-middleware',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url && (req.url.startsWith('/api/admin') || req.url.startsWith('/api/routes'))) {
            try {
              const modulePath = req.url.startsWith('/api/routes') ? './api/routes.js' : './api/admin.js';
              const { default: handler } = await import(modulePath);
              let body = '';
              req.on('data', chunk => { body += chunk; });
              req.on('end', async () => {
                if (body) {
                  try { req.body = JSON.parse(body); } catch { req.body = {}; }
                } else {
                  req.body = {};
                }
                // Mock json & status helpers on Node res if missing
                if (!res.json) {
                  res.json = (data) => {
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify(data));
                  };
                }
                if (!res.status) {
                  res.status = (code) => {
                    res.statusCode = code;
                    return res;
                  };
                }
                await handler(req, res);
              });
            } catch (err) {
              console.error('Error executing local /api/admin middleware:', err);
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }
          next();
        });
      }
    }
  ],
  resolve: {
    dedupe: ['react', 'react-dom']
  },
  server: {
    port: 5173,
    open: '/admin-dashboard'
  }
})
