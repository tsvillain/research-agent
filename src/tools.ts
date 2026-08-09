import axios from "axios";
import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import net from "node:net";
import { logger } from "./logger";

export interface SearchResult {
  title: string;
  url: string;
  content: string;
  isMock?: boolean;
}

const DEFAULT_MAX_RESULTS = Number(process.env.TAVILY_MAX_RESULTS) || 5;

export async function webSearch(
  query: string,
  maxResults = DEFAULT_MAX_RESULTS,
): Promise<SearchResult[]> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    const res = await axios.post("https://api.tavily.com/search", {
      api_key: tavilyKey,
      query,
      max_results: maxResults,
    });
    return res.data.results || [];
  }

  logger.warn("search", "TAVILY_API_KEY not set — using mock search result", {
    query,
  });
  return [
    {
      title: query,
      url: "https://example.com",
      content: `Mock result for ${query} (no TAVILY_API_KEY set — set one for real web search)`,
      isMock: true,
    },
  ];
}

export type ScrapeResult =
  | { ok: true; url: string; content: string; source: "direct" | "tavily-fallback" }
  | { ok: false; url: string; error: string };

function isPrivateIp(ip: string): boolean {
  const type = net.isIP(ip);
  if (type === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // link-local incl. cloud metadata endpoint
    return false;
  }
  if (type === 6) {
    const lower = ip.toLowerCase();
    const mappedDotted = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedDotted && net.isIP(mappedDotted[1]) === 4) {
      return isPrivateIp(mappedDotted[1]);
    }
    const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const v4 = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
      return isPrivateIp(v4);
    }
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // unique local
    if (lower.startsWith("fe80")) return true; // link-local
    return false;
  }
  return false;
}

/**
 * Basic SSRF guard: only http(s) URLs pointing at a public IP may be
 * scraped. Resolves the hostname so a public DNS name that points at a
 * private IP (DNS rebinding, internal service registered under a public
 * name) is still blocked, not just literal IP addresses. When resolution
 * happens here, the resolved address is returned as `pinnedAddress` so the
 * caller can force the actual HTTP connection to use that exact address
 * instead of letting the HTTP client re-resolve the hostname independently
 * (which would reopen the DNS-rebinding gap this check exists to close).
 */
export async function isUrlSafeToFetch(
  rawUrl: string,
): Promise<
  | { safe: true; pinnedAddress?: string }
  | { safe: false; reason: string }
> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: "invalid URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: `blocked scheme: ${parsed.protocol}` };
  }

  const hostname = parsed.hostname;
  if (hostname.toLowerCase() === "localhost") {
    return { safe: false, reason: "blocked host: localhost" };
  }

  const literalAddress =
    hostname.startsWith("[") && hostname.endsWith("]")
      ? hostname.slice(1, -1)
      : hostname;

  if (net.isIP(literalAddress)) {
    if (isPrivateIp(literalAddress)) {
      return { safe: false, reason: `blocked private IP: ${literalAddress}` };
    }
    return { safe: true, pinnedAddress: literalAddress };
  }

  try {
    const { address } = await dns.lookup(hostname);
    if (isPrivateIp(address)) {
      return {
        safe: false,
        reason: `blocked host resolves to private IP: ${hostname} -> ${address}`,
      };
    }
    return { safe: true, pinnedAddress: address };
  } catch {
    return { safe: false, reason: `DNS lookup failed for ${hostname}` };
  }
}

/**
 * Builds a custom `lookup` for axios that pins the given hostname to the
 * already-validated address instead of letting Node re-resolve it at
 * connect time. Any other hostname (e.g. a redirect target, which was never
 * itself validated) is refused rather than silently resolved, so a redirect
 * can't smuggle an unvalidated destination through the pinned connection.
 */
function pinnedLookup(
  pinnedHostname: string,
  address: string,
): (
  hostname: string,
  options: object,
  callback: (err: NodeJS.ErrnoException | null, address: any, family?: 4 | 6) => void,
) => void {
  const family = net.isIP(address) as 4 | 6;
  const stripBrackets = (h: string) =>
    h.startsWith("[") && h.endsWith("]") ? h.slice(1, -1) : h;
  const normalizedPinned = stripBrackets(pinnedHostname).toLowerCase();
  return (hostname, options, callback) => {
    if (stripBrackets(hostname).toLowerCase() !== normalizedPinned) {
      callback(
        Object.assign(new Error(`refusing to resolve unexpected host: ${hostname}`), {
          code: "EUNEXPECTEDHOST",
        }),
        null,
      );
      return;
    }
    if ((options as { all?: boolean })?.all) {
      callback(null, [{ address, family }]);
    } else {
      callback(null, address, family);
    }
  };
}

export async function scrapePage(url: string): Promise<ScrapeResult> {
  const safety = await isUrlSafeToFetch(url);
  if (!safety.safe) {
    logger.warn("scrape", "Blocked unsafe URL", { url, reason: safety.reason });
    return { ok: false, url, error: `blocked: ${safety.reason}` };
  }

  try {
    const { data } = await axios.get(url, {
      timeout: 10000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ResearchBot/1.0)" },
      lookup: safety.pinnedAddress
        ? pinnedLookup(new URL(url).hostname, safety.pinnedAddress)
        : undefined,
    });
    const $ = cheerio.load(data);
    $("script, style, nav, footer").remove();
    const content = $("body").text().replace(/\s+/g, " ").trim().slice(0, 8000);
    if (!content) {
      return { ok: false, url, error: "scraped page had no extractable text" };
    }
    return { ok: true, url, content, source: "direct" };
  } catch (error: any) {
    const status = error.response?.status;
    logger.warn("scrape", "Scrape failed", {
      url,
      status: status ?? null,
      message: error.message,
    });
    if (status >= 500) {
      return { ok: false, url, error: `server error scraping ${url}: ${status}` };
    }
    return scrapeWithTavily(url);
  }
}

async function scrapeWithTavily(url: string): Promise<ScrapeResult> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!tavilyKey) {
    return { ok: false, url, error: "no TAVILY_API_KEY configured for fallback extraction" };
  }
  try {
    const { data } = await axios.post("https://api.tavily.com/extract", {
      api_key: tavilyKey,
      urls: [url],
    });
    const content = data.results?.[0]?.raw_content;
    if (!content) {
      return { ok: false, url, error: "tavily extract returned no content" };
    }
    return { ok: true, url, content: content.slice(0, 8000), source: "tavily-fallback" };
  } catch (error: any) {
    return { ok: false, url, error: `tavily extract failed: ${error.message}` };
  }
}
