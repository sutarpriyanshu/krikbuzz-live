export interface NewsItem {
  url: string;
  title: string;
  /** The name of the paper or site. */
  source: string;
  /** When the article was first seen, which is minutes after it came out. */
  at: string;
}

export interface NewsOverview {
  updatedAt: string | null;
  items: NewsItem[];
}
