import express from "express";
import path from "path";
import { Readable } from "stream";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

function isAllowedArchiveUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "archive.org" || host.endsWith(".archive.org");
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "10mb" }));

  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
    });
  });

  // Archive.org BIOS Search Endpoint
  app.get("/api/bios/archive/search", async (req, res) => {
    try {
      const query = String(req.query.query || "").trim();
      const filename = String(req.query.filename || "").trim();

      if (!query && !filename) {
        return res.status(400).json({ error: "Query or filename is required." });
      }

      const searchTerm = filename || query;
      const cleanTerm = searchTerm.replace(/[^a-zA-Z0-9._ -]/g, "");

      const archiveUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
        cleanTerm
      )}+AND+(mediatype:software+OR+mediatype:data)&fl[]=identifier,title,description,downloads&sort[]=downloads+desc&rows=15&output=json`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const resp = await fetch(archiveUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ROM-Collection-Manager/1.0",
        },
      });
      clearTimeout(timeoutId);

      if (!resp.ok) {
        return res.json({ results: [] });
      }

      const data: any = await resp.json();
      const docs = data?.response?.docs || [];

      const results = docs.map((doc: any) => ({
        identifier: doc.identifier,
        title: doc.title || doc.identifier,
        downloads: doc.downloads || 0,
        description: doc.description || "",
        archiveUrl: `https://archive.org/details/${doc.identifier}`,
        downloadUrl: `https://archive.org/download/${doc.identifier}`,
      }));

      res.json({ results });
    } catch (err: any) {
      console.error("Archive.org search error:", err?.message || err);
      res.json({ results: [], error: err?.message });
    }
  });

  // Archive.org BIOS Download Proxy (avoids CORS restrictions and validates strict Archive.org host)
  app.get("/api/bios/archive/download-proxy", async (req, res) => {
    try {
      const targetUrl = String(req.query.url || "").trim();
      const rawFilename = String(req.query.filename || "bios.bin").trim();
      const downloadFilename = path.basename(rawFilename).replace(/[\r\n"]/g, "_") || "bios.bin";

      if (!targetUrl || !isAllowedArchiveUrl(targetUrl)) {
        return res.status(400).json({ error: "Invalid Archive.org URL." });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);

      const fetchResp = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      clearTimeout(timeoutId);

      if (!fetchResp.ok || !fetchResp.body) {
        return res.status(fetchResp.status || 502).json({
          error: `Archive.org responded with status ${fetchResp.status}`,
        });
      }

      res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(downloadFilename)}"`);
      res.setHeader("Content-Type", fetchResp.headers.get("content-type") || "application/octet-stream");
      const contentLength = fetchResp.headers.get("content-length");
      if (contentLength) {
        res.setHeader("Content-Length", contentLength);
      }

      const nodeStream = Readable.fromWeb(fetchResp.body as any);
      nodeStream.on("error", (streamErr) => {
        console.error("Archive.org stream error:", streamErr);
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err: any) {
      console.error("Archive.org download proxy error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Archive.org download failed: " + (err.message || String(err)) });
      }
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    // Prevent Vite's client script from opening a failing HMR WebSocket when HMR is disabled
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) return next();
        const patched = result.code
          .replace(
            /transport\.connect\(createHMRHandler\(handleMessage\)\);?/,
            "/* HMR WebSocket disabled */"
          )
          .replace(/wsTransport\.send\(data\);?/, "/* HMR disabled */")
          .replace(
            /throw new Error\("send was called before connect"\);?/,
            "return;"
          )
          .replace(
            /throw new Error\("invoke was called before connect"\);?/,
            "return;"
          );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === "index.html" ||
            base === "sw.js" ||
            base === "manifest.webmanifest" ||
            base.startsWith("workbox-")
          ) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ROM Collection Manager server running on http://localhost:${PORT}`);
  });
}

startServer();
