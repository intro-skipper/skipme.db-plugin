// ── Plugin configuration (mirrors PluginConfiguration.cs) ─────────────────────
export interface PluginConfig {
  EnableIntroSkipperIntegration?: boolean;
  DisabledSeriesIds: string[];
  DisabledSeasonIds: string[];
  DisabledMovieIds: string[];
  EnabledSpecialsSeasonIds: string[];
}

// ── Jellyfin item shapes ───────────────────────────────────────────────────────
export interface BaseItem {
  Id: string;
  Name?: string | null;
  IndexNumber?: number | null;
  ParentId?: string | null;
  ImageTags?: Record<string, string> | null;
}

export interface LibraryView {
  Id: string;
  Name?: string | null;
  CollectionType?: string | null;
}

export interface LibraryOptions {
  DisabledMediaSegmentProviders?: string[] | null;
}

export interface VirtualFolderInfo {
  ItemId?: string | null;
  Name?: string | null;
  LibraryOptions?: LibraryOptions | null;
}

export interface ItemQueryResult {
  Items?: BaseItem[] | null;
  TotalRecordCount?: number | null;
}

export interface ShareSubmitRequest {
  FilteredSeriesIds: string[];
  FilteredMovieIds: string[];
  DisabledSeriesIds: string[];
  DisabledSeasonIds: string[];
  DisabledMovieIds: string[];
  EnabledSpecialsSeasonIds: string[];
}

export interface SegmentCountResponse {
  Series: Record<string, number>;
  Movies: Record<string, number>;
}

export interface ShareSubmitResponse {
  Completed: boolean;
  JobId?: string | null;
  Status?: string | null;
  Ok: boolean;
  SharedSegments: number;
  SharedShowSeasons: number;
  SharedMovies: number;
  SkippedAlreadyShared: number;
  SkippedMissingMetadata: number;
  SkippedNoSegments: number;
  Error?: string | null;
}

// ── Jellyfin globals injected by the dashboard ─────────────────────────────────
// Only the stable methods present in all supported Jellyfin versions are declared
// here.  Internal helpers such as getCurrentUserId() and getItems() are not part
// of the public API surface in Jellyfin 10.9+ and must not be relied upon.
declare global {
  interface Window {
    ApiClient: {
      serverAddress(): string;
      accessToken(): string;
      getPluginConfiguration(id: string): Promise<PluginConfig>;
      updatePluginConfiguration(id: string, config: PluginConfig): Promise<unknown>;
    };
  }
}
