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
      console.log(`Searching for: ${search}`);
      
      // FIX 1: Use timeout and better error handling
      const duckduckgoUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(search)}&format=json&no_html=1&t=rand0mg3n3rations`;
      
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      
      try {
        const response = await fetch(duckduckgoUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept-Encoding': 'gzip, deflate',
            'DNT': '1',
            'Connection': 'keep-alive'
          }
        });
        
        clearTimeout(timeout);
        
        if (!response.ok) {
          throw new Error(`DuckDuckGo API error: ${response.status}`);
        }
        
        // FIX 2: Get text first to debug
        const text = await response.text();
        console.log('DDG Response length:', text.length);
        
        // Parse JSON manually
        let data;
        try {
          data = JSON.parse(text);
        } catch (parseError) {
          console.error('JSON parse error:', parseError.message);
          console.log('Response text (first 500 chars):', text.substring(0, 500));
          // Create fallback data structure
          data = {
            AbstractText: `Search results for: ${search}`,
            AbstractURL: `https://duckduckgo.com/?q=${encodeURIComponent(search)}`,
            RelatedTopics: []
          };
        }
        
        // Extract results
        let results = [];
        
        // Method 1: RelatedTopics
        if (data.RelatedTopics && Array.isArray(data.RelatedTopics)) {
          results = data.RelatedTopics
            .filter(topic => topic && topic.FirstURL)
            .map(topic => ({
              url: topic.FirstURL,
              title: topic.Text ? topic.Text.split(' - ')[0] : 'Unknown',
              description: topic.Text ? topic.Text.split(' - ').slice(1).join(' - ') : 'No description'
            }));
        }
        
        // Method 2: Abstract/Results
        if (results.length === 0 && data.AbstractText) {
          results.push({
            url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(search)}`,
            title: data.Heading || search,
            description: data.AbstractText
          });
        }
        
        // Method 3: Results array
        if (data.Results && Array.isArray(data.Results)) {
          data.Results.forEach(result => {
            if (result.FirstURL) {
              results.push({
                url: result.FirstURL,
                title: result.Text || 'Result',
                description: 'Search result'
              });
            }
          });
        }
        
        // FIX 3: If still no results, use direct URL creation
        if (results.length === 0) {
          // Create direct URLs based on search term
          if (search.includes('.') && !search.includes(' ')) {
            const protocols = ['https://', 'http://'];
            protocols.forEach(protocol => {
              if (!search.startsWith('http')) {
                const potentialUrl = protocol + search;
                results.push({
                  url: potentialUrl,
                  title: search,
                  description: 'Direct website'
                });
              }
            });
          }
          
          // Add fallback search URLs
          results.push({
            url: `https://www.google.com/search?q=${encodeURIComponent(search)}`,
            title: `Google Search: ${search}`,
            description: 'Search results page'
          });
          
          results.push({
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(search.replace(/\s+/g, '_'))}`,
            title: `Wikipedia: ${search}`,
            description: 'Wikipedia article'
          });
        }
        
        // Add random tech websites for variety
        const techSites = [
          {url: 'https://github.com/trending', title: 'GitHub Trending', desc: 'Trending repositories'},
          {url: 'https://news.ycombinator.com', title: 'Hacker News', desc: 'Technology news'},
          {url: 'https://stackoverflow.com', title: 'Stack Overflow', desc: 'Programming Q&A'},
          {url: 'https://dev.to', title: 'DEV Community', desc: 'Developer articles'},
          {url: 'https://www.producthunt.com', title: 'Product Hunt', desc: 'New products'},
          {url: 'https://www.reddit.com/r/technology', title: 'r/technology', desc: 'Tech subreddit'},
          {url: 'https://arstechnica.com', title: 'Ars Technica', desc: 'Tech news'},
          {url: 'https://techcrunch.com', title: 'TechCrunch', desc: 'Startup news'},
          {url: 'https://www.wired.com', title: 'Wired', desc: 'Technology magazine'},
          {url: 'https://www.theverge.com', title: 'The Verge', desc: 'Tech reviews'}
        ];
        
        // Add 2-3 random tech sites
        const randomCount = Math.floor(Math.random() * 3) + 2;
        for (let i = 0; i < randomCount; i++) {
          const randomSite = techSites[Math.floor(Math.random() * techSites.length)];
          if (!results.some(r => r.url === randomSite.url)) {
            results.push({
              url: randomSite.url,
              title: randomSite.title,
              description: randomSite.desc
            });
          }
        }
        
        // Shuffle results
        results = results.sort(() => Math.random() - 0.5);
        
        return res.json({
          success: true,
          query: search,
          results: results.slice(0, 15),
          count: results.length,
          source: 'duckduckgo'
        });
        
      } catch (fetchError) {
        clearTimeout(timeout);
        console.error('Fetch error:', fetchError);
        
        // Fallback to direct URL creation
        const fallbackResults = createFallbackResults(search);
        return res.json({
          success: true,
          query: search,
          results: fallbackResults,
          count: fallbackResults.length,
          source: 'fallback'
        });
      }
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept-Encoding': 'gzip, deflate, br',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
            'Cache-Control': 'max-age=0',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
            'Sec-Fetch-User': '?1'
          },
          redirect: 'follow'
        });
        
        clearTimeout(timeout);
        
        if (!response.ok) {
          return res.status(response.status).json({ 
            error: `Failed to fetch: ${response.status} ${response.statusText}`,
            url: url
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
                // Skip javascript:, mailto:, tel:, etc.
                if (linkUrl.startsWith('javascript:') || 
                    linkUrl.startsWith('mailto:') || 
                    linkUrl.startsWith('tel:') ||
                    linkUrl.startsWith('#') ||
                    linkUrl.startsWith('data:')) {
                  return match;
                }
                
                // Convert relative URLs to absolute
                const absoluteUrl = new URL(linkUrl, url).href;
                return `${attr}="/api/proxy?url=${encodeURIComponent(absoluteUrl)}&mode=proxy"`;
              } catch (e) {
                return match;
              }
            }
          );
          
          // Add proxy header
          const proxyHeader = `
          <div style="
            position:fixed;
            top:0;
            left:0;
            right:0;
            background:linear-gradient(90deg, #00ff9d, #0066ff);
            color:#000;
            padding:12px 20px;
            z-index:9999;
            font-family:'Courier New', monospace;
            font-size:14px;
            font-weight:bold;
            box-shadow:0 2px 10px rgba(0,0,0,0.3);
            display:flex;
            justify-content:space-between;
            align-items:center;
          ">
            <div>
              🔄 <strong>Rand0mG3n3rations Proxy</strong> | 
              Original: <a href="${url}" style="color:#000;text-decoration:underline;" target="_blank">${url}</a>
            </div>
            <div>
              <button onclick="window.location.href='/'" style="
                background:#000;
                color:#00ff9d;
                border:none;
                padding:8px 16px;
                border-radius:4px;
                cursor:pointer;
                font-family:'Courier New', monospace;
                font-weight:bold;
                margin-right:10px;
              ">New Search</button>
              <button onclick="window.open('${url}')" style="
                background:#000;
                color:#0066ff;
                border:none;
                padding:8px 16px;
                border-radius:4px;
                cursor:pointer;
                font-family:'Courier New', monospace;
                font-weight:bold;
              ">Open Direct</button>
            </div>
          </div>
          <div style="height:60px;"></div>
          `;
          
          // Insert proxy header
          html = html.replace(/<body[^>]*>/i, (match) => {
            return match + proxyHeader;
          });
          
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('X-Proxy-Source', url);
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          return res.send(html);
          
        } else {
          // For non-HTML content, pass through
          const buffer = await response.buffer();
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Length', buffer.length);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.setHeader('X-Proxy-Source', url);
          return res.send(buffer);
        }
        
      } catch (fetchError) {
        clearTimeout(timeout);
        console.error('Proxy fetch error:', fetchError);
        
        // Return error page
        const errorHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Proxy Error - Rand0mG3n3rations</title>
          <style>
            body {
              font-family: 'Courier New', monospace;
              background: #0a0a1a;
              color: #00ff9d;
              padding: 50px;
              text-align: center;
            }
            .error-box {
              background: rgba(0, 0, 30, 0.9);
              border: 2px solid #00ff9d;
              padding: 30px;
              border-radius: 10px;
              max-width: 800px;
              margin: 0 auto;
              box-shadow: 0 0 30px rgba(0, 255, 157, 0.3);
            }
            h1 {
              color: #ff4757;
              margin-bottom: 20px;
            }
            .url {
              color: #0066ff;
              word-break: break-all;
              margin: 20px 0;
              padding: 10px;
              background: rgba(0, 0, 0, 0.5);
              border-radius: 5px;
            }
            button {
              background: #00ff9d;
              color: #000;
              border: none;
              padding: 12px 24px;
              border-radius: 5px;
              font-family: 'Courier New', monospace;
              font-weight: bold;
              cursor: pointer;
              margin: 10px;
              font-size: 16px;
            }
            button:hover {
              background: #00cc7a;
            }
          </style>
        </head>
        <body>
          <div class="error-box">
            <h1>⚠️ PROXY ERROR</h1>
            <p>Failed to fetch the requested website:</p>
            <div class="url">${url}</div>
            <p><strong>Error:</strong> ${fetchError.message}</p>
            <p>This could be due to:</p>
            <ul style="text-align: left; margin: 20px auto; display: inline-block;">
              <li>Website blocking proxy requests</li>
              <li>Connection timeout</li>
              <li>Invalid URL format</li>
              <li>Website requiring authentication</li>
            </ul>
            <div style="margin-top: 30px;">
              <button onclick="window.location.href='/'">Back to Search</button>
              <button onclick="window.open('${url}')">Open Directly</button>
            </div>
          </div>
        </body>
        </html>
        `;
        
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(errorHtml);
      }
    }
    
    return res.status(400).json({ error: 'Invalid parameters. Use ?search=TERM&mode=search or ?url=URL&mode=proxy' });
    
  } catch (error) {
    console.error('Handler error:', error);
    return res.status(500).json({ 
      success: false,
      error: 'Internal server error',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
}

// Helper function to create fallback results
function createFallbackResults(search) {
  const results = [];
  
  // Create URLs based on search term
  if (search.includes('.') && !search.includes(' ')) {
    const protocols = ['https://', 'http://'];
    protocols.forEach(protocol => {
      if (!search.startsWith('http')) {
        results.push({
          url: protocol + search,
          title: search,
          description: 'Direct website access'
        });
      }
    });
  }
  
  // Add search engine URLs
  results.push({
    url: `https://www.google.com/search?q=${encodeURIComponent(search)}`,
    title: `Google: ${search}`,
    description: 'Google search results'
  });
  
  results.push({
    url: `https://duckduckgo.com/?q=${encodeURIComponent(search)}`,
    title: `DuckDuckGo: ${search}`,
    description: 'DuckDuckGo search results'
  });
  
  results.push({
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(search.replace(/\s+/g, '_'))}`,
    title: `Wikipedia: ${search}`,
    description: 'Wikipedia article'
  });
  
  // Add random tech sites
  const techSites = [
    'https://github.com',
    'https://stackoverflow.com',
    'https://news.ycombinator.com',
    'https://dev.to',
    'https://www.reddit.com/r/technology',
    'https://www.producthunt.com',
    'https://techcrunch.com',
    'https://arstechnica.com',
    'https://www.wired.com',
    'https://www.theverge.com',
    'https://www.freecodecamp.org',
    'https://css-tricks.com',
    'https://smashingmagazine.com',
    'https://www.codeproject.com',
    'https://www.digitalocean.com/community',
    'https://hackernoon.com',
    'https://thenextweb.com',
    'https://www.zdnet.com',
    'https://www.engadget.com',
    'https://gizmodo.com'
  ];
  
  // Add 5 random tech sites
  const usedIndices = new Set();
  for (let i = 0; i < 5 && i < techSites.length; i++) {
    let index;
    do {
      index = Math.floor(Math.random() * techSites.length);
    } while (usedIndices.has(index) && usedIndices.size < techSites.length);
    
    usedIndices.add(index);
    const site = techSites[index];
    const domain = new URL(site).hostname;
    
    results.push({
      url: site,
      title: domain.replace('www.', ''),
      description: 'Technology website'
    });
  }
  
  return results.sort(() => Math.random() - 0.5);
}
