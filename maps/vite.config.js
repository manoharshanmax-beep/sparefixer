import { loadEnv } from "vite";
import worker from "./worker.js";
export default {
  plugins: [
    {
      name: "maps-api",
      configureServer(server) {
        let env = loadEnv("development", process.cwd(), "");
        server.middlewares.use(async (req, res, next) => {
          if (
            !/^\/(api\/|shops\/|mechanics\/|bike-repair\/|spare-parts\/|sitemap.xml)/.test(
              req.url,
            )
          )
            return next();
          let body = "";
          for await (let c of req) body += c;
          let result = await worker.fetch(
            new Request("http://localhost" + req.url, {
              headers: req.headers,
              method: req.method,
              body: body || undefined,
            }),
            env,
          );
          res.writeHead(result.status, Object.fromEntries(result.headers));
          res.end(await result.text());
        });
      },
    },
  ],
};
