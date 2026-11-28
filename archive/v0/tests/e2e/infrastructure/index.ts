/**
 * E2E Test Infrastructure - Main Export Module
 * Provides a unified interface for all test infrastructure components
 */

// Container Management
export {
  ContainerManager,
  ContainerConfig,
  RunningContainer,
  ContainerPresets,
  getGlobalContainerManager,
  cleanupGlobalContainers,
} from './container-manager';

// Transport Testing
export {
  TransportMode,
  TransportConfig,
  TranslationRequest,
  TranslationResponse,
  TransportTestResult,
  TransportTester,
  HttpTransportTester,
  GrpcTransportTester,
  WebSocketTransportTester,
  TransportTestHarness,
  generateTestRequests,
} from './transport-test-utils';

// Performance Metrics
export {
  BundleMetrics,
  RuntimeMetrics,
  LatencyMetrics,
  NetworkMetrics,
  PerformanceSnapshot,
  PerformanceCollector,
  PerformanceReporter,
  PerformanceThresholds,
  validatePerformance,
} from './performance-metrics';

// Property-Based Testing
export {
  LANGUAGE_CODES,
  LanguageCode,
  textGenerators,
  languageGenerators,
  requestGenerators,
  networkGenerators,
  loadGenerators,
  containerGenerators,
  pbtHelpers,
  shrinkHelpers,
  pbtAssertions,
} from './pbt-generators';

// Re-export fast-check for convenience
export * as fc from 'fast-check';