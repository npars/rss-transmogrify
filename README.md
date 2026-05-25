# RSS Transmogrify

An advanced RSS feed transformer optimized specifically for the children's **Yoto Player** and other narrative podcast/audiobook readers.

Normally, the Yoto Player defaults to reading podcast feeds from **newest to oldest** (which completely breaks chapter progressions and serialized audio narrative series!) and only lists the **latest 25 entries**. 

**RSS Transmogrify** is a cohesive, full-stack application that solves this issue perfectly:
1. **Interactive Configurator UI (React / Tailwind v4)**: A gorgeous dark-mode dashboard themed around lab apparatus. Includes a **Live Stream Simulator** that previews exact keeping, exclusion, duration, ordering, and slicing states so you see exactly what your kids will hear before copying the target URL.
2. **CORS Preview Bypass API**: Feeds from PBS (like *Molly of Denali*) or other third-party servers often block CORS browser requests. Built-in backend proxy endpoints allow the React simulator to pull and preview feed items in real time.
3. **Robust XML Transformation Engine & RSS Proxy (Express / TS)**: The backend fetches the original RSS, parses the XML, applies the customized transmogrification rules, and renders standard RSS-validated XML back to the Yoto Player client.

---

## Architecture Diagram

```
[ Your Yoto Web UI / Device ]
           │
           ▼ (Requests feed proxy URL)
   [ Express Backend ]
           │
           ├─► 1. Decodes config payload from URL parameter (LZ-String + Base64)
           │
           ├─► 2. Fetches the raw third-party RSS Feed (e.g. Molly of Denali, PBS, Spotify, etc.)
           │
           ├─► 3. Parses XML into strict structures (fast-xml-parser)
           │
           ├─► 4. Applies transformations:
           │       - PubDate Sorting (Oldest ──► Newest)
           │       - Filter exclusions/inclusions by Episode Title
           │       - Filter boundaries based on Audio Duration
           │       - Selection Slices (Take First N, Last N with custom Index Offset)
           │
           └─► 5. Renders clean, validated XML feed matching the original namespaces
```

---

## Configuration Parameter Interface

The compressed JSON payload parameter has the following structure:

```ts
export interface TransmogrifyConfig {
  url: string;              // Target third-party RSS feed XML URL
  sort: 'asc' | 'desc';     // asc = chronological oldest to newest; desc = newest first
  includePattern?: string;  // Include query phrase (case-insensitive)
  excludePattern?: string;  // Exclude query phrase (case-insensitive)
  minDuration?: number;     // Minimum audio length in seconds
  maxDuration?: number;     // Maximum audio length in seconds
  takeType: 'first' | 'last' | 'all'; // Select subset direction
  count: number;            // Subset size limit (default is 25)
  offset: number;           // Index offset (skipping count from the bound)
}
```

---

## Local Development & Setup

### Requirements
- Node.js (version 18 or above recommended)
- npm package manager

---

## Optional: Bundled Rust Cloudflare Worker Instructions

If you wish to host a standalone copy of this processing backend in a serverless **Cloudflare Worker** using **Rust**, the translation maps smoothly. Here is the outline to deploy it under wrangler:

1. **Initialize wrangler**:
   ```bash
   wrangler init worker-transmogrify
   ```

2. **Cargo.toml Dependencies**:
   Configure these crates in your cargo specifications to handle matching operations:
   ```toml
   [dependencies]
   worker = "0.0.18"
   serde = { version = "1.0", features = ["derive"] }
   serde_json = "1.0"
   lz-string = "0.1" # or lightweight decoding utils
   quick-xml = "0.31" # for high speed SAX parsing and reconstruction
   chrono = "0.4"
   ```

3. **Core Processing Loop**:
   Parse the incoming query URI inside your high level `worker` callback, decompress the LZ string, pull the target XML string using `req` fetch, run string matches for items with `<item>`, and output the reconstructed string with `Response::ok()`.
