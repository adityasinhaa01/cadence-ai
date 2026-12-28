export type VacancyRejectionReason =
  | 'missing_title_or_url'
  | 'aggregation_count_title'
  | 'search_listing_title'
  | 'search_listing_url'
  | 'career_home_url'
  | 'article_or_blog'
  | 'explicitly_closed';

export interface VacancyValidationInput {
  title: string;
  url: string;
  company?: string;
  description?: string;
  source?: string;
  sourceJobId?: string;
}

export interface VacancyValidationResult {
  valid: boolean;
  reason?: VacancyRejectionReason;
  isTrustedAtsOrDetailUrl: boolean;
}

const TRUSTED_DETAIL_URL_PATTERNS: RegExp[] = [
  /boards\.greenhouse\.io\/[^/]+\/jobs\/\d+/i,
  /job-boards\.greenhouse\.io\/[^/]+\/jobs\/\d+/i,
  /jobs\.lever\.co\/[^/]+\/[0-9a-f-]{12,}/i,
  /jobs\.ashbyhq\.com\/[^/]+\/[0-9a-f-]{12,}/i,
  /jobs\.smartrecruiters\.com\/[^/]+\/\d+/i,
  /apply\.workable\.com\/[^/]+\/j\/[a-z0-9]+/i,
  /linkedin\.com\/jobs\/view\/\d+/i,
  /remotive\.com\/remote-jobs\/[^/]+\/[^/]+-\d+/i,
  /remoteok\.com\/remote-jobs\/[^/]+-\d+/i,
  /arbeitnow\.com\/jobs\/companies\/[^/]+\/[^/]+/i,
  /himalayas\.app\/companies\/[^/]+\/jobs\/[^/]+/i,
  /jobicy\.com\/jobs\/\d+/i,
  /weworkremotely\.com\/remote-jobs\/[^/]+/i,
  /[?&](?:gh_jid|ashby_jid|jobId|currentJobId|jk)=[a-z0-9_-]+/i,
];

const AGGREGATION_COUNT_TITLE_RE =
  /^\s*[\d,]{1,7}\+?\s+(?:work\s+from\s+home\s+|wfh\s+|remote\s+|hybrid\s+|paid\s+|latest\s+|active\s+|open\s+|new\s+|top\s+|best\s+|urgent\s+|fresher\s+|entry[\s-]level\s+|junior\s+|part[\s-]time\s+|full[\s-]time\s+){0,4}(?:[a-z+#./-]+\s+){0,5}(?:jobs|internships|vacancies|openings|opportunities|roles|positions)\b/i;

const SEARCH_LISTING_TITLE_RE =
  /^(?:search\s+jobs|find\s+jobs|browse\s+jobs|explore\s+jobs|view\s+all\s+jobs|all\s+open\s+(?:positions|roles|jobs)|jobs\s+(?:in|at|for)\b|internships\s+(?:in|at|for)\b|careers?\s+at\b|open\s+positions\s+at\b)/i;

const SEARCH_LISTING_TITLE_INLINE_RE =
  /\b(?:search\s+jobs\s*[–—|-]|jobs\s*\(\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+20\d{2}\s*\)|job\s+search\s+results|showing\s+\d+\s+(?:jobs|results))\b/i;

const ARTICLE_TITLE_RE =
  /^(?:how\s+to\s+|top\s+\d+\s+|best\s+\d+\s+|guide\s+to\s+|ultimate\s+guide|what\s+is\s+a\s+)/i;

const CLOSED_LISTING_RE =
  /\b(?:this\s+(?:job|position|role|vacancy)\s+is\s+(?:no\s+longer\s+available|closed|expired)|no\s+longer\s+accepting\s+applications|position\s+has\s+been\s+filled)\b/i;

const BLOG_OR_ARTICLE_PATH_RE = /\/(?:blog|blogs|articles?|news|guides?|resources|tutorials?)\//i;

const CAREER_HOME_PATH_RE =
  /^\/(?:careers?|jobs?|openings?|vacancies?|opportunities|work-with-us|join-us|en(?:-[a-z]{2})?\/careers?|en(?:-[a-z]{2})?\/jobs?)\/?$/i;

const SEARCH_OR_CATEGORY_PATH_RE =
  /(?:^\/search\b|\/jobs\/search\b|\/careers?\/search\b|\/jobs-in-[a-z0-9-]+|\/internships\/[a-z0-9-]+-internships?\/?$|\/internships\/work-from-home-[a-z0-9-]+\/?$|\/jobs\/(?:india|remote|bangalore|bengaluru|delhi|mumbai|hyderabad|pune|chennai|software-engineer|backend|frontend|fullstack|data-science)\/?$)/i;

const SEARCH_QUERY_PARAM_RE = /[?&](?:q|query|keyword|keywords|search|page|sort|category)=/i;
const DETAIL_QUERY_PARAM_RE = /[?&](?:gh_jid|ashby_jid|jobId|currentJobId|jk|id)=[a-z0-9_-]+/i;

export function isTrustedJobDetailUrl(url: string): boolean {
  return TRUSTED_DETAIL_URL_PATTERNS.some((re) => re.test(url));
}

/**
 * Validates whether a scraped candidate represents a genuine individual job
 * vacancy rather than a search result page, aggregation listing, category page,
 * career homepage, blog post, or explicitly closed listing.
 *
 * Optional fields (salary, postedAt) are NOT required.
 */
export function validateIndividualVacancy(input: VacancyValidationInput): VacancyValidationResult {
  const title = (input.title || '').trim();
  const url = (input.url || '').trim();
  const description = (input.description || '').trim();

  if (!title || title.length < 3 || !url) {
    return { valid: false, reason: 'missing_title_or_url', isTrustedAtsOrDetailUrl: false };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return { valid: false, reason: 'missing_title_or_url', isTrustedAtsOrDetailUrl: false };
    }
  } catch {
    return { valid: false, reason: 'missing_title_or_url', isTrustedAtsOrDetailUrl: false };
  }

  const trustedDetail = isTrustedJobDetailUrl(url) || Boolean(input.sourceJobId?.trim());
  const pathname = parsedUrl.pathname || '/';
  const search = parsedUrl.search || '';

  if (CLOSED_LISTING_RE.test(title) || CLOSED_LISTING_RE.test(description.slice(0, 800))) {
    return { valid: false, reason: 'explicitly_closed', isTrustedAtsOrDetailUrl: trustedDetail };
  }

  // Always reject obvious aggregation / search-result titles even on known domains.
  if (AGGREGATION_COUNT_TITLE_RE.test(title)) {
    return {
      valid: false,
      reason: 'aggregation_count_title',
      isTrustedAtsOrDetailUrl: trustedDetail,
    };
  }

  if (SEARCH_LISTING_TITLE_RE.test(title) || SEARCH_LISTING_TITLE_INLINE_RE.test(title)) {
    return {
      valid: false,
      reason: 'search_listing_title',
      isTrustedAtsOrDetailUrl: trustedDetail,
    };
  }

  // Blog / guide articles
  if (!trustedDetail && (BLOG_OR_ARTICLE_PATH_RE.test(pathname) || ARTICLE_TITLE_RE.test(title))) {
    return {
      valid: false,
      reason: 'article_or_blog',
      isTrustedAtsOrDetailUrl: false,
    };
  }

  // Skip strict URL-path rejection for verified single-vacancy ATS / provider detail URLs.
  if (!trustedDetail) {
    if (CAREER_HOME_PATH_RE.test(pathname) && !DETAIL_QUERY_PARAM_RE.test(search)) {
      return {
        valid: false,
        reason: 'career_home_url',
        isTrustedAtsOrDetailUrl: false,
      };
    }

    if (
      SEARCH_OR_CATEGORY_PATH_RE.test(pathname) ||
      (SEARCH_QUERY_PARAM_RE.test(search) && !DETAIL_QUERY_PARAM_RE.test(search))
    ) {
      return {
        valid: false,
        reason: 'search_listing_url',
        isTrustedAtsOrDetailUrl: false,
      };
    }
  }

  return { valid: true, isTrustedAtsOrDetailUrl: trustedDetail };
}
