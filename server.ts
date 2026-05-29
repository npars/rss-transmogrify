import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { XMLParser, XMLBuilder } from 'fast-xml-parser';
import { 
  parseDurationToSeconds, 
  parsePubDateToTimestamp, 
  decodeConfig 
} from './src/utils';

async function startServer() {
  const app = express();
  const PORT = 3000;

  // JSON request parsing
  app.use(express.json());

  // 1. Health check API
  app.get('/api/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // 2. RSS Feed Parser API (Proxy) for UI Previews (CORS Bypass)
  app.get('/api/preview', async (req: Request, res: Response) => {
    const rssUrl = req.query.url as string;
    if (!rssUrl) {
      res.status(400).json({ error: 'Missing feed URL parameter "url"' });
      return;
    }

    try {
      console.log(`[API] Fetching original feed for preview: ${rssUrl}`);
      const response = await fetch(rssUrl, {
        headers: {
          'User-Agent': 'RSS-Transmogrify/1.0 (Yoto Preview Client)',
          'Accept': 'application/rss+xml, application/xml, text/xml, */*'
        }
      });

      if (!response.ok) {
        res.status(response.status).json({ 
          error: `Failed to fetch RSS from target server. HTTP Status: ${response.status}` 
        });
        return;
      }

      const rawXml = await response.text();

      // Configure parser to guarantee arrays for items and categories
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        cdataPropName: '__cdata',
        processEntities: true,
        isArray: (name) => name === 'item' || name === 'category'
      });

      const parsedData = parser.parse(rawXml);
      
      if (!parsedData.rss || !parsedData.rss.channel) {
        res.status(422).json({ error: 'Invalid feed content. Root <rss> or <channel> tags not found.' });
        return;
      }

      const channel = parsedData.rss.channel;
      const rawItems = channel.item || [];

      // Extract only required structured details for visual listing
      const items = rawItems.map((item: any) => {
        // Handle potential CDATA structure or plain text strings for fields
        const extractString = (field: any): string => {
          if (!field) return '';
          if (typeof field === 'string') return field;
          if (typeof field === 'object') {
            if (field.__cdata) return field.__cdata;
            if (field['#text']) return field['#text'];
          }
          return String(field);
        };

        const episodeTitle = extractString(item.title || item['itunes:title']);
        const description = extractString(item.description || item.summary);
        const pubDate = extractString(item.pubDate);
        const duration = extractString(item['itunes:duration'] || item.duration || '');
        
        let audioUrl = '';
        let audioSize = 0;
        let audioType = '';

        if (item.enclosure) {
          audioUrl = item.enclosure['@_url'] || '';
          audioSize = parseInt(item.enclosure['@_length'] || '0', 10);
          audioType = item.enclosure['@_type'] || '';
        }

        return {
          title: episodeTitle,
          description,
          pubDate,
          duration,
          audioUrl,
          audioSize,
          audioType
        };
      });

      const extractChannelString = (field: any): string => {
        if (!field) return '';
        if (typeof field === 'string') return field;
        if (typeof field === 'object') {
          if (field.__cdata) return field.__cdata;
          if (field['#text']) return field['#text'];
        }
        return String(field);
      };

      // Extract channel metadata
      let channelImage = '';
      if (channel.image) {
        channelImage = channel.image.url || '';
      }
      if (!channelImage && channel['itunes:image']) {
        channelImage = channel['itunes:image']['@_href'] || '';
      }

      res.json({
        title: extractChannelString(channel.title),
        description: extractChannelString(channel.description || channel['itunes:summary']),
        image: channelImage,
        items
      });

    } catch (err: any) {
      console.error('Error fetching preview feed:', err);
      res.status(500).json({ error: `Internal Server Error: ${err.message || err}` });
    }
  });

  // 3. RSS Transmogrified Proxy Feed Action
  const handleTransmogrifiedFeed = async (req: Request, res: Response) => {
    let encodedConfig = (req.query.c as string) || (req.query.config as string) || req.params.config;

    if (!encodedConfig) {
      res.status(400).send('Error: Missing configuration payload inside feed request.');
      return;
    }

    try {
      // Decode configuration from URL
      const config = decodeConfig(encodedConfig);
      if (!config) {
        res.status(400).send('Error: Failed to decompress configuration. Please verify configuration format.');
        return;
      }

      if (!config.url) {
        res.status(400).send('Error: Missing reference URL in transformation configuration.');
        return;
      }

      console.log(`[Proxy] Fetching and transmogrifying: ${config.url}`);
      const originalFeedResponse = await fetch(config.url, {
        headers: {
          'User-Agent': 'RSS-Transmogrify/1.0 (Yoto Player Proxy)',
          'Accept': 'application/rss+xml, application/xml, text/xml, */*'
        }
      });

      if (!originalFeedResponse.ok) {
        res.status(502).send(`Error: Failed to fetch original RSS feed. Target server responded with status: ${originalFeedResponse.status}`);
        return;
      }

      const origXml = await originalFeedResponse.text();

      // Parse current XML cleanly
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        cdataPropName: '__cdata',
        processEntities: true,
        // Force tags to always pack into lists
        isArray: (name) => name === 'item' || name === 'category'
      });

      const parsedData = parser.parse(origXml);

      if (!parsedData.rss || !parsedData.rss.channel) {
        res.status(422).send('Error: Fetched target is not a valid RSS feed layout.');
        return;
      }

      const channel = parsedData.rss.channel;
      let items = channel.item || [];

      // A. Include Filter
      if (config.includePattern && config.includePattern.trim() !== '') {
        const pattern = config.includePattern.toLowerCase().trim();
        items = items.filter((item: any) => {
          const title = (item.title || item['itunes:title'] || '').toString().toLowerCase();
          return title.includes(pattern);
        });
      }

      // B. Exclude Filter
      if (config.excludePattern && config.excludePattern.trim() !== '') {
        const pattern = config.excludePattern.toLowerCase().trim();
        items = items.filter((item: any) => {
          const title = (item.title || item['itunes:title'] || '').toString().toLowerCase();
          return !title.includes(pattern);
        });
      }

      // C. Duration limits filtering
      if (config.minDuration !== undefined || config.maxDuration !== undefined) {
        items = items.filter((item: any) => {
          const durStr = item['itunes:duration'] || item.duration;
          const durSec = parseDurationToSeconds(durStr);
          if (config.minDuration !== undefined && durSec < config.minDuration) {
            return false;
          }
          if (config.maxDuration !== undefined && durSec > config.maxDuration) {
            return false;
          }
          return true;
        });
      }

      // D. Apply PubDate Sorting
      items.sort((a: any, b: any) => {
        const tA = parsePubDateToTimestamp(a.pubDate);
        const tB = parsePubDateToTimestamp(b.pubDate);
        if (config.sort === 'asc') {
          return tA - tB; // oldest to newest
        } else {
          return tB - tA; // newest to oldest
        }
      });

      // E. Slice Take size and Offsets
      let finalItems = [...items];
      const count = config.count !== undefined ? config.count : 25;
      const offset = config.offset !== undefined ? config.offset : 0;

      if (config.takeType === 'first') {
        finalItems = finalItems.slice(offset, offset + count);
      } else if (config.takeType === 'last') {
        const endIndex = Math.max(0, finalItems.length - offset);
        const startIndex = Math.max(0, endIndex - count);
        finalItems = finalItems.slice(startIndex, endIndex);
      }

      // Re-map back into modified list
      channel.item = finalItems;

      // Brand channel description with our optimization note
      if (channel.description) {
        const origDesc = typeof channel.description === 'string'
          ? channel.description
          : (channel.description.__cdata || JSON.stringify(channel.description));
        
        const banner = `[Transmogrified: sort=${config.sort}, count=${count}, take=${config.takeType}] `;
        
        if (typeof channel.description === 'object' && channel.description.__cdata) {
          channel.description.__cdata = banner + origDesc;
        } else if (typeof channel.description === 'string') {
          channel.description = banner + origDesc;
        }
      }

      // Convert Javascript structures back into raw XML markup
      const builder = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        cdataPropName: '__cdata',
        format: true,
        suppressEmptyNode: true,
        suppressBooleanAttributes: false
      });

      const modifiedXml = builder.build(parsedData);

      res.set('Content-Type', 'application/xml; charset=utf-8');
      res.set('Access-Control-Allow-Origin', '*'); // global CORS to ensure arbitrary players can load
      res.send(modifiedXml);

    } catch (err: any) {
      console.error('Error during RSS mutation:', err);
      res.status(500).send(`Error mutating target RSS feed: ${err.message || err}`);
    }
  };

  // Serve proxy endpoints
  app.get('/api/feed', handleTransmogrifiedFeed);
  app.get('/api/feed/:config/feed.xml', handleTransmogrifiedFeed);

  // Serve static assets or mount Vite Developer Middleware
  if (process.env.NODE_ENV !== 'production') {
    console.log('[Vite] Initializing dev middleware...');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    console.log('[Production] Serving compiled static files...');
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] RSS Transmogrify server listening on port ${PORT}`);
  });
}

startServer();
