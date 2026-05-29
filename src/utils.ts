import LZString from 'lz-string';
import { TransmogrifyConfig } from './types';

/**
 * Parses raw duration styles (0:57, 02:28, HH:MM:SS, or seconds) into number of seconds.
 */
export function parseDurationToSeconds(durationStr: string | number | undefined | null): number {
  if (durationStr === undefined || durationStr === null) return 0;
  if (typeof durationStr === 'number') return durationStr;
  const str = String(durationStr).trim();
  if (!str) return 0;
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }
  const parts = str.split(':').map(p => parseInt(p, 10));
  if (parts.some(p => isNaN(p))) return 0;
  if (parts.length === 1) {
    return parts[0];
  } else if (parts.length === 2) {
    // MM:SS
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 3) {
    // HH:MM:SS
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

/**
 * Formats a raw number of seconds into an eye-safe readable duration string (e.g. "12m 54s" or "1h 12m").
 */
export function formatSecondsToString(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts = [];
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0) parts.push(`${mins}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
  return parts.join(' ');
}

/**
 * Helper to decode HTML/XML entities such as &#43; (+)
 */
export function decodeXmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Parses pubDate (RFC 2822 standard string) to a numeric Unix epoch timestamp for accurate sorting.
 */
export function parsePubDateToTimestamp(pubDateStr: string | undefined | null): number {
  if (!pubDateStr) return 0;
  const decoded = decodeXmlEntities(pubDateStr);
  const ms = Date.parse(decoded);
  return isNaN(ms) ? 0 : ms;
}

/**
 * Formats a timestamp/date string into a nice readable date (e.g., "Jun 6, 2023").
 */
export function formatPubDate(pubDateStr: string | undefined | null): string {
  if (!pubDateStr) return 'Unknown Date';
  try {
    const decoded = decodeXmlEntities(pubDateStr);
    const d = new Date(decoded);
    if (isNaN(d.getTime())) return decoded;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch (e) {
    try {
      return decodeXmlEntities(pubDateStr);
    } catch {
      return String(pubDateStr);
    }
  }
}

/**
 * Encodes the configuration object using lz-string and returns a base64-encoded string.
 */
export function encodeConfig(config: TransmogrifyConfig): string {
  const jsonStr = JSON.stringify(config);
  // Compress to standard base64 for maximum URL-compatibility
  return LZString.compressToBase64(jsonStr);
}

/**
 * Decodes compressed url payload back into solid typed configuration.
 */
export function decodeConfig(encodedStr: string): TransmogrifyConfig | null {
  if (!encodedStr) return null;
  try {
    // Clean spaces to '+' which could occur from player URL parsing
    const normalizedStr = encodedStr.replace(/ /g, '+');
    let decompressed = LZString.decompressFromBase64(normalizedStr);
    if (!decompressed) {
      decompressed = LZString.decompressFromEncodedURIComponent(normalizedStr);
    }
    if (!decompressed) {
      // Direct raw base64 of json fallback
      try {
        const decoded = atob(normalizedStr);
        return JSON.parse(decoded);
      } catch (e) {
        return null;
      }
    }
    return JSON.parse(decompressed);
  } catch (err) {
    console.error('Failed to decode config:', err);
    return null;
  }
}
