import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import axios from "axios";
import cors from "cors";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // API Route to extract the streaming URL
  app.post("/api/extract", async (req, res) => {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }

    try {
      // Spoof mobile User-Agent
      const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
      
      const fetchPage = async (targetUrl: string, ua: string) => {
        return await axios.get(targetUrl, {
          headers: {
            "User-Agent": ua,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": targetUrl,
          },
          timeout: 15000,
          maxRedirects: 5,
        });
      };

      let response = await fetchPage(url, mobileUA);
      let html = response.data;
      
      // If mobile UA fails to give us something useful, try desktop UA as fallback
      if (html.length < 500) {
        response = await fetchPage(url, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
        html = response.data;
      }

      const extractFromHtml = (content: string): string | null => {
        // 1. Direct Regex for common stream extensions
        const m3u8Regex = /https?:\/\/[^"']+\.m3u8[^"']*/gi;
        const mp4Regex = /https?:\/\/[^"']+\.mp4[^"']*/gi;
        
        let matches = [...(content.match(m3u8Regex) || []), ...(content.match(mp4Regex) || [])];
        let streamUrl = matches.find(m => !m.includes("thumb") && !m.includes("poster") && !m.includes("image") && !m.includes("logo"));
        if (streamUrl) return streamUrl;

        // 2. Look for JSON patterns in scripts
        const jsonPatterns = [
          /"url"\s*:\s*"([^"]+)"/i,
          /"file"\s*:\s*"([^"]+)"/i,
          /"src"\s*:\s*"([^"]+)"/i,
          /"source"\s*:\s*"([^"]+)"/i,
          /source\s*:\s*['"]([^'"]+)['"]/i,
          /file\s*:\s*['"]([^'"]+)['"]/i,
          /videoUrl\s*:\s*['"]([^'"]+)['"]/i,
          /playUrl\s*:\s*['"]([^'"]+)['"]/i,
        ];

        for (const pattern of jsonPatterns) {
          const match = content.match(pattern);
          if (match) {
            let potentialUrl = match[1].replace(/\\/g, ""); // Remove escaped slashes
            if (potentialUrl.startsWith("//")) potentialUrl = "https:" + potentialUrl;
            if (potentialUrl.startsWith("http")) return potentialUrl;
          }
        }

        // 3. Check for Base64 encoded strings
        const base64Regex = /["']([A-Za-z0-9+/]{60,})={0,2}["']/g;
        let b64Match;
        while ((b64Match = base64Regex.exec(content)) !== null) {
          try {
            const decoded = Buffer.from(b64Match[1], 'base64').toString('utf-8');
            if (decoded.includes("http") && (decoded.includes(".m3u8") || decoded.includes(".mp4"))) {
              return decoded;
            }
          } catch (e) {}
        }

        return null;
      };

      let streamUrl = extractFromHtml(html);

      // 4. If not found, check for iframes and fetch them
      if (!streamUrl) {
        const iframeRegex = /<iframe[^>]+src=["']([^"']+)["']/gi;
        let iframeMatch;
        while ((iframeMatch = iframeRegex.exec(html)) !== null) {
          let iframeUrl = iframeMatch[1];
          if (iframeUrl.startsWith("//")) iframeUrl = "https:" + iframeUrl;
          if (!iframeUrl.startsWith("http")) continue;
          
          try {
            const iframeRes = await fetchPage(iframeUrl, mobileUA);
            const iframeHtml = iframeRes.data;
            streamUrl = extractFromHtml(iframeHtml);
            if (streamUrl) break;
          } catch (e) {}
        }
      }

      // 5. Specific MovieBox pattern: look for a specific API call or data structure
      if (!streamUrl) {
        // MovieBox sometimes uses a specific pattern in their share pages
        const movieBoxPattern = /var\s+data\s*=\s*({.*?});/s;
        const mbMatch = html.match(movieBoxPattern);
        if (mbMatch) {
          try {
            const data = JSON.parse(mbMatch[1]);
            if (data.video_url || data.url || data.play_url) {
              streamUrl = data.video_url || data.url || data.play_url;
            }
          } catch (e) {}
        }
      }

      if (!streamUrl) {
        return res.status(404).json({ 
          error: "Could not extract stream URL.",
          details: "The link might be protected or requires a dynamic session. Try a different share link."
        });
      }

      res.json({ streamUrl });
    } catch (error: any) {
      console.error("Extraction error:", error.message);
      res.status(500).json({ error: "Failed to fetch or parse the provided URL." });
    }
  });

  // Proxy route to bypass CORS
  app.get("/api/proxy", async (req, res) => {
    const streamUrl = req.query.url as string;
    if (!streamUrl) {
      return res.status(400).send("URL parameter is required");
    }

    try {
      const response = await axios({
        method: "get",
        url: streamUrl,
        responseType: "stream",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });

      // Forward headers
      res.set(response.headers);
      response.data.pipe(res);
    } catch (error: any) {
      console.error("Proxy error:", error.message);
      res.status(500).send("Error proxying the stream");
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
