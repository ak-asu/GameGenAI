import axios, { type AxiosResponse } from 'axios';
import DynamoDBService from '../database/DynamoDBService';

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  displayUrl: string;
  datePublished?: string;
  relevanceScore?: number;
}

interface SearchResponse {
  query: string;
  totalResults: number;
  results: SearchResult[];
  searchTime: number;
  cached: boolean;
}

interface BingSearchResponse {
  webPages?: {
    value: SearchResult[];
    totalEstimatedMatches: number;
  };
}

interface GoogleSearchResponse {
  items?: Array<{
    title: string;
    link: string;
    snippet: string;
    displayLink: string;
    pagemap?: any;
  }>;
  searchInformation?: {
    totalResults: string;
    searchTime: number;
  };
}

class WebSearchService {
  private bingApiKey: string;
  private googleApiKey: string;
  private googleSearchEngineId: string;
  private dynamoService: DynamoDBService;
  private cacheEnabled: boolean;
  private cacheTTL: number; // in seconds

  constructor() {
    this.bingApiKey = process.env.BING_SEARCH_API_KEY || '';
    this.googleApiKey = process.env.GOOGLE_SEARCH_API_KEY || '';
    this.googleSearchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID || '';
    this.dynamoService = new DynamoDBService();
    this.cacheEnabled = process.env.SEARCH_CACHE_ENABLED !== 'false';
    this.cacheTTL = parseInt(process.env.SEARCH_CACHE_TTL || '3600'); // 1 hour default
  }

  async searchWeb(query: string, maxResults: number = 10, provider: 'bing' | 'google' | 'auto' = 'auto'): Promise<SearchResponse> {
    const startTime = Date.now();
    
    // Check cache first
    if (this.cacheEnabled) {
      const cachedResult = await this.getCachedSearch(query, maxResults);
      if (cachedResult) {
        return {
          ...cachedResult,
          cached: true,
          searchTime: Date.now() - startTime
        };
      }
    }

    let searchResponse: SearchResponse;

    try {
      switch (provider) {
        case 'bing':
          searchResponse = await this.searchBing(query, maxResults);
          break;
        case 'google':
          searchResponse = await this.searchGoogle(query, maxResults);
          break;
        case 'auto':
        default:
          // Try Bing first, fallback to Google
          try {
            searchResponse = await this.searchBing(query, maxResults);
          } catch (error) {
            console.warn('Bing search failed, falling back to Google:', error);
            searchResponse = await this.searchGoogle(query, maxResults);
          }
          break;
      }

      searchResponse.searchTime = Date.now() - startTime;
      searchResponse.cached = false;

      // Cache the result
      if (this.cacheEnabled) {
        await this.cacheSearchResult(query, maxResults, searchResponse);
      }

      return searchResponse;
    } catch (error) {
      console.error('Web search failed:', error);
      throw new Error(`Web search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async searchBing(query: string, maxResults: number): Promise<SearchResponse> {
    if (!this.bingApiKey) {
      throw new Error('Bing API key not configured');
    }

    const url = 'https://api.bing.microsoft.com/v7.0/search';
    const headers = {
      'Ocp-Apim-Subscription-Key': this.bingApiKey,
      'Content-Type': 'application/json'
    };

    const params = {
      q: query,
      count: maxResults,
      offset: 0,
      mkt: 'en-US',
      safesearch: 'Moderate',
      textDecorations: false,
      textFormat: 'Raw'
    };

    try {
      const response: AxiosResponse<BingSearchResponse> = await axios.get(url, {
        headers,
        params,
        timeout: 10000
      });

      const webPages = response.data.webPages;
      if (!webPages || !webPages.value) {
        return {
          query,
          totalResults: 0,
          results: [],
          searchTime: 0,
          cached: false
        };
      }

      const results: SearchResult[] = webPages.value.map(item => ({
        title: item.title,
        url: item.url,
        snippet: item.snippet,
        displayUrl: item.displayUrl,
        datePublished: item.datePublished
      }));

      return {
        query,
        totalResults: webPages.totalEstimatedMatches,
        results,
        searchTime: 0,
        cached: false
      };
    } catch (error) {
      console.error('Bing search error:', error);
      throw error;
    }
  }

  private async searchGoogle(query: string, maxResults: number): Promise<SearchResponse> {
    if (!this.googleApiKey || !this.googleSearchEngineId) {
      throw new Error('Google Search API key or Search Engine ID not configured');
    }

    const url = 'https://www.googleapis.com/customsearch/v1';
    const params = {
      key: this.googleApiKey,
      cx: this.googleSearchEngineId,
      q: query,
      num: Math.min(maxResults, 10), // Google limits to 10 per request
      safe: 'medium'
    };

    try {
      const response: AxiosResponse<GoogleSearchResponse> = await axios.get(url, {
        params,
        timeout: 10000
      });

      const items = response.data.items || [];
      const searchInfo = response.data.searchInformation;

      const results: SearchResult[] = items.map(item => ({
        title: item.title,
        url: item.link,
        snippet: item.snippet,
        displayUrl: item.displayLink
      }));

      return {
        query,
        totalResults: parseInt(searchInfo?.totalResults || '0'),
        results,
        searchTime: searchInfo?.searchTime || 0,
        cached: false
      };
    } catch (error) {
      console.error('Google search error:', error);
      throw error;
    }
  }

  async searchGameDevelopment(query: string, maxResults: number = 5): Promise<SearchResponse> {
    const gameDevQuery = `${query} game development programming javascript html5 canvas`;
    return this.searchWeb(gameDevQuery, maxResults);
  }

  async searchTechnicalDocumentation(technology: string, topic: string, maxResults: number = 5): Promise<SearchResponse> {
    const techQuery = `${technology} ${topic} documentation tutorial guide`;
    return this.searchWeb(techQuery, maxResults);
  }

  async searchBugSolutions(errorMessage: string, technology: string = 'javascript', maxResults: number = 3): Promise<SearchResponse> {
    const bugQuery = `"${errorMessage}" ${technology} solution fix stackoverflow`;
    return this.searchWeb(bugQuery, maxResults);
  }

  async searchBestPractices(domain: string, maxResults: number = 5): Promise<SearchResponse> {
    const practicesQuery = `${domain} best practices guidelines standards`;
    return this.searchWeb(practicesQuery, maxResults);
  }

  // Cache management
  private async getCachedSearch(query: string, maxResults: number): Promise<SearchResponse | null> {
    try {
      const cacheKey = this.generateCacheKey(query, maxResults);
      const cached = await this.dynamoService.getCachedResult(cacheKey);
      
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data as SearchResponse;
      }
      
      return null;
    } catch (error) {
      console.error('Error getting cached search:', error);
      return null;
    }
  }

  private async cacheSearchResult(query: string, maxResults: number, result: SearchResponse): Promise<void> {
    try {
      const cacheKey = this.generateCacheKey(query, maxResults);
      const expiresAt = Date.now() + (this.cacheTTL * 1000);
      
      await this.dynamoService.cacheToolResult({
        cacheKey,
        toolType: 'web_search',
        data: result,
        createdAt: Date.now(),
        expiresAt
      });
    } catch (error) {
      console.error('Error caching search result:', error);
      // Don't throw - caching failure shouldn't break search
    }
  }

  private generateCacheKey(query: string, maxResults: number): string {
    const normalizedQuery = query.toLowerCase().trim();
    return `search:${Buffer.from(normalizedQuery).toString('base64')}:${maxResults}`;
  }

  // Knowledge extraction from search results
  async extractKnowledge(query: string, maxResults: number = 5): Promise<{
    summary: string;
    keyPoints: string[];
    sources: string[];
    relevantLinks: string[];
  }> {
    const searchResponse = await this.searchWeb(query, maxResults);
    
    if (searchResponse.results.length === 0) {
      return {
        summary: 'No relevant information found.',
        keyPoints: [],
        sources: [],
        relevantLinks: []
      };
    }

    // Extract key information from search results
    const keyPoints: string[] = [];
    const sources: string[] = [];
    const relevantLinks: string[] = [];

    searchResponse.results.forEach(result => {
      // Extract key points from snippets
      const sentences = result.snippet.split(/[.!?]+/).filter(s => s.trim().length > 10);
      keyPoints.push(...sentences.slice(0, 2).map(s => s.trim()));
      
      // Collect sources
      sources.push(result.title);
      relevantLinks.push(result.url);
    });

    // Create summary from top results
    const topSnippets = searchResponse.results.slice(0, 3).map(r => r.snippet);
    const summary = topSnippets.join(' ').substring(0, 500) + '...';

    return {
      summary,
      keyPoints: [...new Set(keyPoints)].slice(0, 10), // Remove duplicates, limit to 10
      sources: [...new Set(sources)].slice(0, 5),
      relevantLinks: [...new Set(relevantLinks)].slice(0, 5)
    };
  }

  // Health check
  async healthCheck(): Promise<boolean> {
    try {
      const testQuery = 'test';
      await this.searchWeb(testQuery, 1);
      return true;
    } catch (error) {
      console.error('Web search health check failed:', error);
      return false;
    }
  }

  // Configuration methods
  setBingApiKey(apiKey: string): void {
    this.bingApiKey = apiKey;
  }

  setGoogleApiKey(apiKey: string, searchEngineId: string): void {
    this.googleApiKey = apiKey;
    this.googleSearchEngineId = searchEngineId;
  }

  setCacheSettings(enabled: boolean, ttlSeconds: number = 3600): void {
    this.cacheEnabled = enabled;
    this.cacheTTL = ttlSeconds;
  }
}

export default WebSearchService;
export type { SearchResult, SearchResponse };