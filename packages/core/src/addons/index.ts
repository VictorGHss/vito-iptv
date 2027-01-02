export {
  BLOCKED_STREAM_REASONS,
  MAX_ADDON_URL_LENGTH,
  classifyStremioStream,
  isLoopbackOnlyHost,
  normalizeAndValidateManifestUrl,
  normalizeManifestUrlInput,
  validateAddonAssetUrl,
  validateAddonUrl,
  type AddonUrlValidationResult,
  type BlockedStreamReason,
  type ManifestUrlValidationResult,
} from './addonSecurityPolicy.js';

export {
  DEFAULT_ADDON_TIMEOUT_MS,
  StremioAddonAdapterError,
  buildCatalogUrl,
  buildMetaUrl,
  buildStreamUrl,
  createStremioAddonAdapter,
  hasResource,
  type StremioAddonAdapterOptions,
} from './stremioAddonAdapter.js';

export {
  INSTALLED_ADDONS_STORAGE_KEY,
  loadInstalledAddons,
  saveInstalledAddons,
} from './addonStorage.js';

export {
  addonMetaToMediaItem,
  addonStreamToPlaybackSource,
  createAddonCatalogProvider,
  installStremioAddon,
  normalizeAddonKind,
  refreshInstalledAddon,
  removeInstalledAddon,
  toggleInstalledAddon,
  type InstallAddonOptions,
  type RefreshAddonOptions,
} from './addonRegistry.js';

export {
  SAMPLE_ADDON_CATALOG_ITEMS,
  SAMPLE_ADDON_META_MAP,
  SAMPLE_ADDON_STREAMS_MAP,
  SAMPLE_PUBLIC_DOMAIN_ADDON,
  createFixtureStremioAdapter,
  createHybridStremioAdapter,
} from './sampleStremioFixture.js';

export {
  AUTHORIZED_MEDIA_SOURCES_SUMMARY,
  FENIXFLIX_PROTOCOL_EVALUATION,
  OFFICIAL_ADDON_PRESETS,
  THIRD_PARTY_PROTOCOL_REFERENCES,
  type AuthorizedMediaSourceInfo,
  type OfficialAddonPreset,
  type ProtocolReferenceAddonEvaluation,
} from './addonPresets.js';
