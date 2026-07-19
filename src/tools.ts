import axios from "axios";
import * as cherrio from "cheerio";

export async function webSearch(query: string): Promise<any[]> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    const res = await axios.post("https://api.tavily.com/search", {
      api_key: tavilyKey,
      query,
      max_results: 1,
    });
    return res.data.results || [];
  }

  console.log("Add TAVILY_API_KEY for searching");
  return [
    {
      title: query,
      url: "https://example.com",
      content: `Mock result for ${query}`,
    },
  ];
}

export async function scrapePage(url: string): Promise<string> {
  try {
    const { data } = await axios.get(url, {
      timeout: 10000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ResearchBot/1.0)" },
    });
    const $ = cherrio.load(data);
    $("script, style, nav, footer").remove();
    return $("body").text().replace(/\s+/g, " ").trim().slice(0, 8000);
  } catch (error: any) {
    const status = error.response?.status;
    console.error(`Scrape failed ${url}: ${status ?? error.message}`);
    if (status >= 500) {
      return `Failed to scrape ${url}`;
    }
    return scrapeWithTavily(url);
  }
}

async function scrapeWithTavily(url: string): Promise<string> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!tavilyKey) return `Failed to scrape ${url}`;
  try {
    const { data } = await axios.post("https://api.tavily.com/extract", {
      api_key: tavilyKey,
      urls: [url],
    });
    const content = data.results?.[0]?.raw_content;
    return content ? content.slice(0, 8000) : `Failed to scrape ${url}`;
  } catch (error) {
    return `Failed to scrape ${url}`;
  }
}
