export interface TransmogrifyConfig {
  url: string;
  sort: 'asc' | 'desc';
  includePattern?: string;
  excludePattern?: string;
  minDuration?: number; // In seconds
  maxDuration?: number; // In seconds
  takeType: 'first' | 'last' | 'all';
  count: number;
  offset: number;
}
