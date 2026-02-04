// api/proxy.js
import fetch from 'node-fetch';

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');
  
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const { url, search, mode } = req.query;
    
    // MODE 1: Search DuckDuckGo for random websites
    if (mode === 'search' && search) {
      const duckduckgoUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(search)}&format=json&no_html=1&skip_disambig=1`;
      
      const response = await fetch(duckduckgoUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Rand0mG3n3rations/1.0)'
        }
      });
      
      const data = await response.json();
      
      // Extract related topics and results
      let results = [];
      
      if (data.RelatedTopics && data.RelatedTopics.length > 0) {
        results = data.RelatedTopics
          .filter(topic => topic.FirstURL)
          .map(topic => ({
            url: topic.FirstURL,
            title: topic.Text || 'Unknown',
            description: topic.Text ? topic.Text.split(' - ')[1] : ''
          }));
      }
      
      // If no related topics, use abstract text
      if (results.length === 0 && data.Abstract) {
        results = [{
          url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(search)}`,
          title: data.Heading || search,
          description: data.Abstract
        }];
      }
      
      // Add some random websites if results are limited
      if (results.length < 5) {
        const randomSearches = ['technology', 'news', 'blog', 'tutorial', 'forum', 'wiki', 'tools'];
        const randomSearch = randomSearches[Math.floor(Math.random() * randomSearches.length)];
        const randomUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(randomSearch)}&format=json&no_html=1`;
        
        const randomResponse = await fetch(randomUrl);
        const randomData = await randomResponse.json();
        
        if (randomData.RelatedTopics) {
          randomData.RelatedTopics
            .filter(topic => topic.FirstURL && Math.random() > 0.7)
            .forEach(topic => {
              results.push({
                url: topic.FirstURL,
                title: topic.Text || 'Random Site',
                description: 'Randomly discovered website'
              });
            });
        }
      }
      
      // Shuffle results
      results = results.sort(() => Math.random() - 0.5);
      
      return res.json({
        success: true,
        query: search,
        results: results.slice(0, 10), // Limit to 10 results
        count: results.length
      });
    }
    
    // MODE 2: Proxy website content
    if (mode === 'proxy' && url) {
      // Validate URL
      let targetUrl;
      try {
        targetUrl = new URL(url);
        
        // Block dangerous protocols
        const blockedProtocols = ['file:', 'ftp:', 'javascript:', 'data:'];
        if (blockedProtocols.includes(targetUrl.protocol)) {
          throw new Error('Unsupported protocol');
        }
        
        // Only allow HTTP/HTTPS
        if (!['http:', 'https:'].includes(targetUrl.protocol)) {
          throw new Error('Only HTTP/HTTPS allowed');
        }
        
      } catch (err) {
        return res.status(400).json({ error: 'Invalid URL' });
      }
      
      // Fetch the website
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
          'Accept-Encoding': 'gzip, deflate, br',
          'Connection': 'keep-alive',
          'Upgrade-Insecure-Requests': '1',
          'Cache-Control': 'max-age=0'
        },
        redirect: 'follow',
        timeout: 10000
      });
      
      if (!response.ok) {
        return res.status(response.status).json({ 
          error: `Failed to fetch: ${response.status} ${response.statusText}` 
        });
      }
      
      // Get content type
      const contentType = response.headers.get('content-type') || 'text/html';
      
      // For HTML content, rewrite URLs to go through our proxy
      if (contentType.includes('text/html')) {
        let html = await response.text();
        
        // Basic URL rewriting to make links go through our proxy
        html = html.replace(
          /(href|src)=["']([^"']+)["']/gi,
          (match, attr, linkUrl) => {
            try {
              // Convert relative URLs to absolute
              const absoluteUrl = new URL(linkUrl, url).href;
              return `${attr}="/api/proxy?url=${encodeURIComponent(absoluteUrl)}&mode=proxy"`;
            } catch (e) {
              return match;
            }
          }
        );
        
        // Add a header to show it's proxied
        const proxyHeader = `<div style="position:fixed;top:0;left:0;right:0;background:#00ff9d;color:#000;padding:10px;z-index:9999;font-family:monospace;">
          🔄 Proxied via Rand0mG3n3rations | Original: <a href="${url}" style="color:#000;font-weight:bold;">${url}</a>
          <button onclick="window.location.href='/'"" style="float:right;background:#000;color:#00ff9d;border:none;padding:5px 10px;cursor:pointer;">New Search</button>
        </div>`;
        
        html = html.replace('<body', proxyHeader + '<body');
        
        res.setHeader('Content-Type', 'text/html');
        return res.send(html);
      } else {
        // For non-HTML content, pass through
        const buffer = await response.buffer();
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', buffer.length);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.send(buffer);
      }
    }
    
    return res.status(400).json({ error: 'Invalid parameters' });
    
  } catch (error) {
    console.error('Proxy error:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}
