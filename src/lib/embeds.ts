export type MediaKind = 'image' | 'video' | 'audio' | 'pdf' | 'file';

export type EmbedProviderId =
  | 'youtube'
  | 'vimeo'
  | 'loom'
  | 'spotify'
  | 'soundcloud'
  | 'apple-music'
  | 'figma'
  | 'miro'
  | 'excalidraw'
  | 'canva'
  | 'codepen'
  | 'codesandbox'
  | 'stackblitz'
  | 'google-maps'
  | 'google-docs'
  | 'typeform'
  | 'tally'
  | 'airtable'
  | 'twitch'
  | 'streamable'
  | 'giphy'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'image'
  | 'web';

export interface ResolvedEmbed {
  provider: EmbedProviderId;
  label: string;
  embedUrl: string;
  originalUrl: string;
  kind: 'iframe' | 'video' | 'audio' | 'pdf' | 'image';
  aspectRatio?: '16/9';
  defaultHeight: number;
  recognized: boolean;
}

const IMAGE_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'avif',
  'bmp',
  'ico',
]);

const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv']);

const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus']);

export function getExtensionFromPathOrUrl(pathOrUrl: string): string {
  const clean = pathOrUrl.trim().split('#')[0].split('?')[0];
  const lastSegment = clean.split('/').pop() || '';
  const dot = lastSegment.lastIndexOf('.');
  if (dot <= 0 || dot === lastSegment.length - 1) return '';
  return lastSegment.slice(dot + 1).toLowerCase();
}

export function classifyMediaKind(
  pathOrUrl: string,
  mimeType?: string
): MediaKind {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'pdf';

  const ext = getExtensionFromPathOrUrl(pathOrUrl);
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  return 'file';
}

export function isPdfSource(pathOrUrl: string, mimeType?: string): boolean {
  return classifyMediaKind(pathOrUrl, mimeType) === 'pdf';
}

export function normalizeWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|vbscript|file|data):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function parseYouTubeTimestampSeconds(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match) return null;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : null;
}

export function resolveEmbedUrl(rawUrl: string): ResolvedEmbed | null {
  const normalized = normalizeWebUrl(rawUrl);
  if (!normalized) return null;

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const pathname = url.pathname;

  // 1. Direct Media & PDF URLs
  const extKind = classifyMediaKind(pathname);
  if (extKind === 'pdf') {
    return {
      provider: 'pdf',
      label: 'PDF',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'pdf',
      defaultHeight: 540,
      recognized: true,
    };
  }
  if (extKind === 'video') {
    return {
      provider: 'video',
      label: 'Video',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'video',
      aspectRatio: '16/9',
      defaultHeight: 380,
      recognized: true,
    };
  }
  if (extKind === 'audio') {
    return {
      provider: 'audio',
      label: 'Audio',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'audio',
      defaultHeight: 96,
      recognized: true,
    };
  }
  if (extKind === 'image') {
    return {
      provider: 'image',
      label: 'Image',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'image',
      defaultHeight: 360,
      recognized: true,
    };
  }

  // 2. YouTube (watch, youtu.be, shorts, live, embed, playlist)
  if (
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host === 'music.youtube.com'
  ) {
    let videoId = '';
    const listId = url.searchParams.get('list') || '';
    if (host === 'youtu.be') {
      videoId = pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (pathname === '/watch') {
      videoId = url.searchParams.get('v') || '';
    } else {
      const m = pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,})/);
      if (m) videoId = m[1];
    }

    const startSec = parseYouTubeTimestampSeconds(
      url.searchParams.get('t') || url.searchParams.get('start')
    );

    if (videoId) {
      const params = new URLSearchParams();
      if (startSec) params.set('start', String(startSec));
      if (listId) params.set('list', listId);
      const qs = params.toString();
      return {
        provider: 'youtube',
        label: 'YouTube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}${qs ? `?${qs}` : ''}`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
    if (listId && pathname.startsWith('/playlist')) {
      return {
        provider: 'youtube',
        label: 'YouTube Playlist',
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(listId)}`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
  }

  // 3. Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m =
      pathname.match(/^\/video\/(\d+)/) ||
      pathname.match(/^\/(?:channels\/[^/]+\/|groups\/[^/]+\/videos\/|album\/\d+\/video\/)?(\d+)/);
    if (m) {
      return {
        provider: 'vimeo',
        label: 'Vimeo',
        embedUrl: `https://player.vimeo.com/video/${m[1]}`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
  }

  // 4. Loom
  if (host === 'loom.com') {
    const m = pathname.match(/^\/(?:share|embed)\/([a-zA-Z0-9]+)/);
    if (m) {
      return {
        provider: 'loom',
        label: 'Loom',
        embedUrl: `https://www.loom.com/embed/${m[1]}`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
  }

  // 5. Spotify (track, album, playlist, episode, show, artist)
  if (host === 'open.spotify.com') {
    const cleanPath = pathname.replace(/^\/intl-[a-z-]+/i, '');
    const m = cleanPath.match(
      /^\/(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/
    );
    if (m) {
      const kind = m[1];
      const id = m[2];
      const compact = kind === 'track' || kind === 'episode';
      return {
        provider: 'spotify',
        label: 'Spotify',
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: compact ? 152 : 352,
        recognized: true,
      };
    }
  }

  // 6. SoundCloud
  if (host === 'soundcloud.com' || host === 'w.soundcloud.com') {
    if (host === 'w.soundcloud.com' && pathname.startsWith('/player')) {
      return {
        provider: 'soundcloud',
        label: 'SoundCloud',
        embedUrl: normalized,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 166,
        recognized: true,
      };
    }
    const segs = pathname.split('/').filter(Boolean);
    if (segs.length >= 2) {
      const isPlaylist = segs[1] === 'sets';
      return {
        provider: 'soundcloud',
        label: 'SoundCloud',
        embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(normalized)}&color=%23d97757&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: isPlaylist ? 320 : 166,
        recognized: true,
      };
    }
  }

  // 7. Apple Music
  if (host === 'music.apple.com' || host === 'embed.music.apple.com') {
    const embedUrl = normalized.replace(
      /^https?:\/\/music\.apple\.com/i,
      'https://embed.music.apple.com'
    );
    const isSong = url.searchParams.has('i');
    return {
      provider: 'apple-music',
      label: 'Apple Music',
      embedUrl,
      originalUrl: normalized,
      kind: 'iframe',
      defaultHeight: isSong ? 175 : 420,
      recognized: true,
    };
  }

  // 8. Figma & FigJam
  if (host === 'figma.com') {
    if (
      /^\/(file|design|proto|board|deck|slides)\//i.test(pathname) ||
      pathname === '/embed'
    ) {
      const embedUrl =
        pathname === '/embed'
          ? normalized
          : `https://www.figma.com/embed?embed_host=kalemlique&url=${encodeURIComponent(normalized)}`;
      return {
        provider: 'figma',
        label: pathname.startsWith('/board/') ? 'FigJam' : 'Figma',
        embedUrl,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 460,
        recognized: true,
      };
    }
  }

  // 9. Miro
  if (host === 'miro.com') {
    const m = pathname.match(/^\/app\/(?:board|live-embed)\/([^/]+)/);
    if (m) {
      return {
        provider: 'miro',
        label: 'Miro',
        embedUrl: `https://miro.com/app/live-embed/${m[1]}/?embedMode=view_only_without_ui`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 460,
        recognized: true,
      };
    }
  }

  // 10. Excalidraw
  if (host === 'excalidraw.com') {
    return {
      provider: 'excalidraw',
      label: 'Excalidraw',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'iframe',
      defaultHeight: 460,
      recognized: true,
    };
  }

  // 11. Canva
  if (host === 'canva.com') {
    const m = pathname.match(/^\/design\/([^/]+)(?:\/([^/]+))?/);
    if (m) {
      const basePath = m[2]
        ? `/design/${m[1]}/${m[2]}/view`
        : `/design/${m[1]}/view`;
      return {
        provider: 'canva',
        label: 'Canva',
        embedUrl: `https://www.canva.com${basePath}?embed`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 420,
        recognized: true,
      };
    }
  }

  // 12. CodePen
  if (host === 'codepen.io') {
    const m = pathname.match(/^\/([^/]+)\/(?:pen|full|details|embed)\/([A-Za-z0-9]+)/);
    if (m) {
      return {
        provider: 'codepen',
        label: 'CodePen',
        embedUrl: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 420,
        recognized: true,
      };
    }
  }

  // 13. CodeSandbox
  if (host === 'codesandbox.io') {
    const m = pathname.match(/^\/(?:s|embed|p\/sandbox)\/([A-Za-z0-9_-]+)/);
    if (m) {
      return {
        provider: 'codesandbox',
        label: 'CodeSandbox',
        embedUrl: `https://codesandbox.io/embed/${m[1]}?fontsize=13&hidenavigation=1`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 460,
        recognized: true,
      };
    }
  }

  // 14. StackBlitz
  if (host === 'stackblitz.com') {
    if (pathname.startsWith('/edit/') || pathname.startsWith('/github/')) {
      const embedTarget = new URL(normalized);
      embedTarget.searchParams.set('embed', '1');
      return {
        provider: 'stackblitz',
        label: 'StackBlitz',
        embedUrl: embedTarget.toString(),
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 460,
        recognized: true,
      };
    }
  }

  // 15. Google Maps
  if (
    (host === 'google.com' || host.startsWith('google.')) &&
    pathname.startsWith('/maps')
  ) {
    if (pathname.startsWith('/maps/embed')) {
      return {
        provider: 'google-maps',
        label: 'Google Maps',
        embedUrl: normalized,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 400,
        recognized: true,
      };
    }
    const qParam = url.searchParams.get('q') || url.searchParams.get('query');
    const placeMatch = pathname.match(/\/maps\/place\/([^/]+)/);
    const coordMatch = pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    let query = '';
    if (qParam) query = qParam;
    else if (placeMatch) query = decodeURIComponent(placeMatch[1]).replace(/\+/g, ' ');
    else if (coordMatch) query = `${coordMatch[1]},${coordMatch[2]}`;
    if (query) {
      return {
        provider: 'google-maps',
        label: 'Google Maps',
        embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 400,
        recognized: true,
      };
    }
  }
  if (host === 'maps.google.com') {
    const embedTarget = new URL(normalized);
    embedTarget.searchParams.set('output', 'embed');
    return {
      provider: 'google-maps',
      label: 'Google Maps',
      embedUrl: embedTarget.toString(),
      originalUrl: normalized,
      kind: 'iframe',
      defaultHeight: 400,
      recognized: true,
    };
  }

  // 16. Google Docs / Sheets / Slides / Forms
  if (host === 'docs.google.com') {
    const docMatch = pathname.match(
      /^\/(document|spreadsheets|presentation|forms)\/d\/(?:e\/)?([^/]+)/
    );
    if (docMatch) {
      const kind = docMatch[1];
      const isPublishedForm = pathname.includes('/forms/d/e/');
      const id = docMatch[2];
      let embedUrl = normalized;
      let label = 'Google Docs';
      if (kind === 'document') {
        label = 'Google Docs';
        embedUrl = `https://docs.google.com/document/d/${id}/preview`;
      } else if (kind === 'spreadsheets') {
        label = 'Google Sheets';
        embedUrl = `https://docs.google.com/spreadsheets/d/${id}/preview`;
      } else if (kind === 'presentation') {
        label = 'Google Slides';
        embedUrl = `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false`;
      } else if (kind === 'forms') {
        label = 'Google Forms';
        embedUrl = isPublishedForm
          ? `https://docs.google.com/forms/d/e/${id}/viewform?embedded=true`
          : `https://docs.google.com/forms/d/${id}/viewform?embedded=true`;
      }
      return {
        provider: 'google-docs',
        label,
        embedUrl,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: kind === 'presentation' ? '16/9' : undefined,
        defaultHeight: kind === 'presentation' ? 420 : 500,
        recognized: true,
      };
    }
  }

  // 17. Tally & Typeform
  if (host === 'tally.so') {
    const m = pathname.match(/^\/(?:r|embed)\/([A-Za-z0-9]+)/);
    if (m) {
      return {
        provider: 'tally',
        label: 'Tally',
        embedUrl: `https://tally.so/embed/${m[1]}?alignLeft=1&transparentBackground=1`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 460,
        recognized: true,
      };
    }
  }
  if (host.endsWith('typeform.com') && pathname.startsWith('/to/')) {
    return {
      provider: 'typeform',
      label: 'Typeform',
      embedUrl: normalized,
      originalUrl: normalized,
      kind: 'iframe',
      defaultHeight: 480,
      recognized: true,
    };
  }

  // 18. Airtable
  if (host === 'airtable.com') {
    if (pathname.startsWith('/embed/')) {
      return {
        provider: 'airtable',
        label: 'Airtable',
        embedUrl: normalized,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 480,
        recognized: true,
      };
    }
    const m = pathname.match(/^\/(shr[A-Za-z0-9]+|app[A-Za-z0-9]+\/shr[A-Za-z0-9]+)/);
    if (m) {
      return {
        provider: 'airtable',
        label: 'Airtable',
        embedUrl: `https://airtable.com/embed/${m[1]}`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 480,
        recognized: true,
      };
    }
  }

  // 19. Streamable
  if (host === 'streamable.com') {
    const m = pathname.match(/^\/(?:e\/)?([a-zA-Z0-9]{4,})$/);
    if (m) {
      return {
        provider: 'streamable',
        label: 'Streamable',
        embedUrl: `https://streamable.com/e/${m[1]}`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
  }

  // 20. GIPHY
  if (host === 'giphy.com' || host === 'media.giphy.com') {
    const m =
      pathname.match(/^\/embed\/([A-Za-z0-9]+)/) ||
      pathname.match(/^\/gifs\/(?:.*-)?([A-Za-z0-9]+)$/);
    if (m) {
      return {
        provider: 'giphy',
        label: 'GIPHY',
        embedUrl: `https://giphy.com/embed/${m[1]}`,
        originalUrl: normalized,
        kind: 'iframe',
        defaultHeight: 320,
        recognized: true,
      };
    }
  }

  // 21. Twitch (videos & clips)
  if (host === 'twitch.tv' || host === 'clips.twitch.tv') {
    const parentHost =
      typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : 'localhost';
    const videoMatch = pathname.match(/^\/videos\/(\d+)/);
    if (videoMatch) {
      return {
        provider: 'twitch',
        label: 'Twitch',
        embedUrl: `https://player.twitch.tv/?video=${videoMatch[1]}&parent=${encodeURIComponent(parentHost)}&autoplay=false`,
        originalUrl: normalized,
        kind: 'iframe',
        aspectRatio: '16/9',
        defaultHeight: 400,
        recognized: true,
      };
    }
    if (host === 'clips.twitch.tv') {
      const clipSlug = pathname.replace(/^\/+/, '').split('/')[0];
      if (clipSlug) {
        return {
          provider: 'twitch',
          label: 'Twitch',
          embedUrl: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(clipSlug)}&parent=${encodeURIComponent(parentHost)}`,
          originalUrl: normalized,
          kind: 'iframe',
          aspectRatio: '16/9',
          defaultHeight: 400,
          recognized: true,
        };
      }
    }
  }

  // Fallback: generic web iframe embed
  return {
    provider: 'web',
    label: host,
    embedUrl: normalized,
    originalUrl: normalized,
    kind: 'iframe',
    defaultHeight: 440,
    recognized: false,
  };
}

export function isSingleHttpUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return normalizeWebUrl(trimmed);
}
