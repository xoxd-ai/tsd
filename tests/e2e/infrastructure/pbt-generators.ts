/**
 * Property-Based Testing Generators for E2E Tests
 * Uses fast-check to generate test data for comprehensive testing
 */

import * as fc from 'fast-check';
import { TranslationRequest } from './transport-test-utils';

// Language codes supported by typical translation services
export const LANGUAGE_CODES = [
  'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'ko',
  'ar', 'hi', 'tr', 'pl', 'nl', 'sv', 'da', 'no', 'fi', 'cs',
  'hu', 'ro', 'bg', 'hr', 'sr', 'sk', 'sl', 'et', 'lv', 'lt',
  'mt', 'ga', 'cy', 'is', 'mk', 'sq', 'ca', 'eu', 'gl', 'ast',
] as const;

export type LanguageCode = typeof LANGUAGE_CODES[number];

// Text content generators
export const textGenerators = {
  // Simple ASCII text
  simpleText: fc.string({ minLength: 1, maxLength: 100 }),
  
  // Unicode text with various scripts
  unicodeText: fc.unicodeString({ minLength: 1, maxLength: 100 }),
  
  // Sentences with punctuation
  sentence: fc.string({ minLength: 10, maxLength: 200 })
    .filter(s => s.trim().length > 0)
    .map(s => s.trim() + '.'),
  
  // Paragraphs
  paragraph: fc.array(
    fc.string({ minLength: 10, maxLength: 100 }),
    { minLength: 3, maxLength: 10 }
  ).map(sentences => sentences.join('. ') + '.'),
  
  // Technical text with special characters
  technicalText: fc.oneof(
    fc.constant('function translate(text: string): Promise<string>'),
    fc.constant('const result = await api.translate({ source: "en", target: "es" })'),
    fc.constant('SELECT * FROM translations WHERE lang = ?'),
    fc.constant('<div class="translation">Hello World</div>'),
    fc.constant('{"text": "Hello", "lang": "en"}'),
  ),
  
  // Edge case texts
  edgeCases: fc.oneof(
    fc.constant(''),
    fc.constant(' '),
    fc.constant('\n'),
    fc.constant('\t'),
    fc.constant('🚀🌟✨'),
    fc.constant('Hello\nWorld'),
    fc.constant('Tab\there'),
    fc.constant('Multiple   spaces'),
    fc.constant('Trailing space '),
    fc.constant(' Leading space'),
    fc.constant('Mixed 中文 English текст'),
  ),
  
  // Very long text
  longText: fc.string({ minLength: 1000, maxLength: 5000 }),
  
  // Text with formatting
  formattedText: fc.oneof(
    fc.constant('**Bold text**'),
    fc.constant('*Italic text*'),
    fc.constant('`Code block`'),
    fc.constant('[Link](https://example.com)'),
    fc.constant('# Heading\n\nParagraph'),
  ),
  
  // HTML content
  htmlContent: fc.oneof(
    fc.constant('<p>Simple paragraph</p>'),
    fc.constant('<h1>Title</h1><p>Content</p>'),
    fc.constant('<div><span>Nested</span> content</div>'),
    fc.constant('<a href="https://example.com">Link</a>'),
    fc.constant('<img src="image.jpg" alt="Description">'),
  ),
  
  // Malicious input attempts
  maliciousInput: fc.oneof(
    fc.constant('<script>alert("XSS")</script>'),
    fc.constant('"; DROP TABLE translations; --'),
    fc.constant('../../../etc/passwd'),
    fc.constant('${process.env.SECRET_KEY}'),
    fc.constant('{{7*7}}'), // Template injection
    fc.constant('%0A%0D'), // CRLF injection
  ),
};

// Language pair generators
export const languageGenerators = {
  // Valid language code
  languageCode: fc.constantFrom(...LANGUAGE_CODES),
  
  // Language pair (ensuring source != target)
  languagePair: fc.tuple(
    fc.constantFrom(...LANGUAGE_CODES),
    fc.constantFrom(...LANGUAGE_CODES)
  ).filter(([source, target]) => source !== target)
  .map(([source, target]) => ({ source, target })),
  
  // Invalid language codes
  invalidLanguageCode: fc.oneof(
    fc.constant('xxx'),
    fc.constant('invalid'),
    fc.constant('123'),
    fc.constant(''),
    fc.constant(null as any),
    fc.constant(undefined as any),
  ),
  
  // Common language pairs
  commonLanguagePair: fc.constantFrom(
    { source: 'en', target: 'es' },
    { source: 'en', target: 'fr' },
    { source: 'en', target: 'de' },
    { source: 'es', target: 'en' },
    { source: 'fr', target: 'en' },
    { source: 'de', target: 'en' },
  ),
};

// Translation request generators
export const requestGenerators = {
  // Basic translation request
  basicRequest: fc.record({
    text: textGenerators.simpleText,
    source: languageGenerators.languageCode,
    target: languageGenerators.languageCode,
  }).filter(req => req.source !== req.target),
  
  // Full translation request with all options
  fullRequest: fc.record({
    text: fc.oneof(
      textGenerators.simpleText,
      textGenerators.unicodeText,
      textGenerators.sentence,
      textGenerators.paragraph,
    ),
    source: languageGenerators.languageCode,
    target: languageGenerators.languageCode,
    alternatives: fc.option(fc.integer({ min: 1, max: 10 })),
    metadata: fc.option(fc.dictionary(
      fc.string({ minLength: 1, maxLength: 20 }),
      fc.oneof(fc.string(), fc.integer(), fc.boolean()),
      { minKeys: 0, maxKeys: 5 }
    )),
  }).filter(req => req.source !== req.target),
  
  // Edge case requests
  edgeCaseRequest: fc.oneof(
    // Empty text
    fc.record({
      text: fc.constant(''),
      source: languageGenerators.languageCode,
      target: languageGenerators.languageCode,
    }),
    // Very long text
    fc.record({
      text: textGenerators.longText,
      source: languageGenerators.languageCode,
      target: languageGenerators.languageCode,
    }),
    // Special characters
    fc.record({
      text: textGenerators.edgeCases,
      source: languageGenerators.languageCode,
      target: languageGenerators.languageCode,
    }),
  ).filter(req => req.source !== req.target),
  
  // Invalid requests
  invalidRequest: fc.oneof(
    // Invalid language codes
    fc.record({
      text: textGenerators.simpleText,
      source: languageGenerators.invalidLanguageCode,
      target: languageGenerators.languageCode,
    }),
    // Same source and target
    fc.record({
      text: textGenerators.simpleText,
      source: languageGenerators.languageCode,
      target: fc.constant(null as any).chain(
        () => languageGenerators.languageCode
      ),
    }).map(req => ({ ...req, target: req.source })),
    // Missing required fields
    fc.oneof(
      fc.record({ source: languageGenerators.languageCode, target: languageGenerators.languageCode }),
      fc.record({ text: textGenerators.simpleText, target: languageGenerators.languageCode }),
      fc.record({ text: textGenerators.simpleText, source: languageGenerators.languageCode }),
    ) as any,
  ),
  
  // Batch of requests
  requestBatch: fc.array(
    fc.oneof(
      requestGenerators.basicRequest,
      requestGenerators.fullRequest,
    ),
    { minLength: 1, maxLength: 100 }
  ),
};

// Network condition generators
export const networkGenerators = {
  // Latency in milliseconds
  latency: fc.oneof(
    fc.constant(0), // No latency
    fc.integer({ min: 1, max: 50 }), // Low latency
    fc.integer({ min: 50, max: 200 }), // Normal latency
    fc.integer({ min: 200, max: 1000 }), // High latency
    fc.integer({ min: 1000, max: 5000 }), // Very high latency
  ),
  
  // Packet loss percentage
  packetLoss: fc.oneof(
    fc.constant(0), // No loss
    fc.float({ min: 0.1, max: 1 }), // Low loss
    fc.float({ min: 1, max: 5 }), // Medium loss
    fc.float({ min: 5, max: 20 }), // High loss
  ),
  
  // Bandwidth in Mbps
  bandwidth: fc.oneof(
    fc.constant(Infinity), // Unlimited
    fc.integer({ min: 100, max: 1000 }), // High bandwidth
    fc.integer({ min: 10, max: 100 }), // Medium bandwidth
    fc.integer({ min: 1, max: 10 }), // Low bandwidth
    fc.float({ min: 0.1, max: 1 }), // Very low bandwidth
  ),
  
  // Network conditions
  networkCondition: fc.record({
    latency: networkGenerators.latency,
    packetLoss: networkGenerators.packetLoss,
    bandwidth: networkGenerators.bandwidth,
    jitter: fc.integer({ min: 0, max: 50 }),
  }),
};

// Load testing generators
export const loadGenerators = {
  // Concurrent users
  concurrentUsers: fc.oneof(
    fc.integer({ min: 1, max: 10 }), // Low load
    fc.integer({ min: 10, max: 50 }), // Medium load
    fc.integer({ min: 50, max: 200 }), // High load
    fc.integer({ min: 200, max: 1000 }), // Very high load
  ),
  
  // Request rate (requests per second)
  requestRate: fc.oneof(
    fc.float({ min: 0.1, max: 1 }), // Low rate
    fc.integer({ min: 1, max: 10 }), // Medium rate
    fc.integer({ min: 10, max: 100 }), // High rate
    fc.integer({ min: 100, max: 1000 }), // Very high rate
  ),
  
  // Test duration in seconds
  testDuration: fc.oneof(
    fc.integer({ min: 10, max: 60 }), // Short test
    fc.integer({ min: 60, max: 300 }), // Medium test
    fc.integer({ min: 300, max: 3600 }), // Long test
  ),
  
  // Load pattern
  loadPattern: fc.oneof(
    fc.constant('constant'), // Steady load
    fc.constant('ramp'), // Gradually increasing
    fc.constant('spike'), // Sudden spike
    fc.constant('wave'), // Sine wave pattern
    fc.constant('random'), // Random variations
  ),
  
  // Load test scenario
  loadScenario: fc.record({
    concurrentUsers: loadGenerators.concurrentUsers,
    requestRate: loadGenerators.requestRate,
    duration: loadGenerators.testDuration,
    pattern: loadGenerators.loadPattern,
    requests: fc.array(requestGenerators.basicRequest, { minLength: 1, maxLength: 10 }),
  }),
};

// Container configuration generators
export const containerGenerators = {
  // CPU limits
  cpuLimit: fc.oneof(
    fc.constant(undefined), // No limit
    fc.float({ min: 0.1, max: 0.5 }), // Low CPU
    fc.float({ min: 0.5, max: 2 }), // Medium CPU
    fc.integer({ min: 2, max: 8 }), // High CPU
  ),
  
  // Memory limits in MB
  memoryLimit: fc.oneof(
    fc.constant(undefined), // No limit
    fc.integer({ min: 128, max: 512 }), // Low memory
    fc.integer({ min: 512, max: 2048 }), // Medium memory
    fc.integer({ min: 2048, max: 8192 }), // High memory
  ),
  
  // Container environment
  containerEnv: fc.dictionary(
    fc.string({ minLength: 1, maxLength: 30 }).map(s => s.toUpperCase().replace(/[^A-Z0-9_]/g, '_')),
    fc.string({ minLength: 0, maxLength: 100 }),
    { minKeys: 0, maxKeys: 10 }
  ),
  
  // Container configuration
  containerConfig: fc.record({
    image: fc.constantFrom(
      'libretranslate/libretranslate:latest',
      'libretranslate/libretranslate:v1.5.5',
      'libretranslate/libretranslate:v1.5.4',
    ),
    cpuLimit: containerGenerators.cpuLimit,
    memoryLimit: containerGenerators.memoryLimit,
    environment: containerGenerators.containerEnv,
    replicas: fc.integer({ min: 1, max: 5 }),
  }),
};

// Custom property-based test helpers
export const pbtHelpers = {
  // Generate a valid translation test case
  validTranslationTest: () => fc.record({
    request: requestGenerators.fullRequest,
    networkCondition: networkGenerators.networkCondition,
    expectedProperties: fc.record({
      shouldSucceed: fc.constant(true),
      maxLatency: fc.integer({ min: 100, max: 5000 }),
      minConfidence: fc.float({ min: 0.5, max: 1 }),
    }),
  }),
  
  // Generate a stress test scenario
  stressTestScenario: () => fc.record({
    load: loadGenerators.loadScenario,
    containerConfig: containerGenerators.containerConfig,
    networkCondition: networkGenerators.networkCondition,
    acceptableLoss: fc.float({ min: 0, max: 0.05 }), // 0-5% loss acceptable
  }),
  
  // Generate a chaos test scenario
  chaosTestScenario: () => fc.record({
    baseRequests: fc.array(requestGenerators.basicRequest, { minLength: 5, maxLength: 20 }),
    chaosEvents: fc.array(
      fc.oneof(
        fc.record({ type: fc.constant('kill-container'), delay: fc.integer({ min: 5, max: 60 }) }),
        fc.record({ type: fc.constant('network-partition'), delay: fc.integer({ min: 5, max: 60 }) }),
        fc.record({ type: fc.constant('high-latency'), delay: fc.integer({ min: 5, max: 60 }) }),
        fc.record({ type: fc.constant('packet-loss'), delay: fc.integer({ min: 5, max: 60 }) }),
      ),
      { minLength: 1, maxLength: 5 }
    ),
    expectedRecoveryTime: fc.integer({ min: 1000, max: 30000 }), // ms
  }),
};

// Shrinking helpers for better error messages
export const shrinkHelpers = {
  // Shrink a translation request to minimal failing case
  shrinkRequest: (request: TranslationRequest): fc.Shrinkable<TranslationRequest> => {
    return fc.shrinkableFor(request, [
      // Try with shorter text
      ...(request.text.length > 1 ? [{
        ...request,
        text: request.text.substring(0, Math.floor(request.text.length / 2)),
      }] : []),
      // Try without metadata
      ...(request.metadata ? [{
        ...request,
        metadata: undefined,
      }] : []),
      // Try without alternatives
      ...(request.alternatives ? [{
        ...request,
        alternatives: undefined,
      }] : []),
    ]);
  },
};

// Assertion helpers for property-based tests
export const pbtAssertions = {
  // Assert translation response is valid
  assertValidResponse: (response: any) => {
    expect(response).toBeDefined();
    expect(response.translatedText).toBeDefined();
    expect(typeof response.translatedText).toBe('string');
    if (response.confidence !== undefined) {
      expect(response.confidence).toBeGreaterThanOrEqual(0);
      expect(response.confidence).toBeLessThanOrEqual(1);
    }
    if (response.alternatives !== undefined) {
      expect(Array.isArray(response.alternatives)).toBe(true);
      response.alternatives.forEach((alt: any) => {
        expect(typeof alt).toBe('string');
      });
    }
  },
  
  // Assert performance metrics are within bounds
  assertPerformance: (metrics: any, bounds: any) => {
    if (bounds.maxLatency) {
      expect(metrics.latency).toBeLessThanOrEqual(bounds.maxLatency);
    }
    if (bounds.minThroughput) {
      expect(metrics.throughput).toBeGreaterThanOrEqual(bounds.minThroughput);
    }
    if (bounds.maxErrorRate) {
      expect(metrics.errorRate).toBeLessThanOrEqual(bounds.maxErrorRate);
    }
  },
  
  // Assert idempotency (translating back should give similar result)
  assertIdempotency: async (
    translate: (req: TranslationRequest) => Promise<any>,
    text: string,
    lang1: string,
    lang2: string,
    threshold: number = 0.8
  ) => {
    // Translate forward
    const forward = await translate({ text, source: lang1, target: lang2 });
    // Translate back
    const backward = await translate({ 
      text: forward.translatedText, 
      source: lang2, 
      target: lang1 
    });
    
    // Calculate similarity (simple character-based for now)
    const similarity = calculateSimilarity(text, backward.translatedText);
    expect(similarity).toBeGreaterThanOrEqual(threshold);
  },
};

// Utility functions
function calculateSimilarity(str1: string, str2: string): number {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;
  
  if (longer.length === 0) return 1.0;
  
  const editDistance = levenshteinDistance(longer, shorter);
  return (longer.length - editDistance) / longer.length;
}

function levenshteinDistance(str1: string, str2: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
}