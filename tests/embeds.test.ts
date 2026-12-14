import { describe, expect, it } from 'vitest';
import {
  classifyMediaKind,
  isPdfSource,
  isSingleHttpUrl,
  normalizeWebUrl,
  resolveEmbedUrl,
} from '../src/lib/embeds';
import { markdownToNotionHtml } from '../src/lib/markdown';
import { filterSlashCommands } from '../src/components/editor/SlashMenu';

describe('Media classification & URL normalization', () => {
  it('classifies images, videos, audio, PDFs, and generic files', () => {
    expect(classifyMediaKind('_assets/photo.webp')).toBe('image');
    expect(classifyMediaKind('_assets/demo.mp4')).toBe('video');
    expect(classifyMediaKind('_assets/voice.m4a')).toBe('audio');
    expect(classifyMediaKind('_assets/spec.PDF')).toBe('pdf');
    expect(classifyMediaKind('_assets/archive.zip')).toBe('file');
    expect(classifyMediaKind('blob:123', 'video/webm')).toBe('video');
    expect(classifyMediaKind('blob:456', 'audio/mpeg')).toBe('audio');
    expect(isPdfSource('https://example.com/files/report.pdf?download=1')).toBe(true);
    expect(isPdfSource('_assets/notes.docx')).toBe(false);
  });

  it('normalizes valid web URLs and rejects unsafe schemes', () => {
    expect(normalizeWebUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://youtu.be/dQw4w9WgXcQ'
    );
    expect(normalizeWebUrl('example.com/docs')).toBe('https://example.com/docs');
    expect(normalizeWebUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeWebUrl('file:///etc/passwd')).toBeNull();
    expect(isSingleHttpUrl('https://youtube.com/watch?v=abc12345')).toBe(
      'https://youtube.com/watch?v=abc12345'
    );
    expect(isSingleHttpUrl('check https://example.com now')).toBeNull();
  });
});

describe('Effortless Embed URL resolver', () => {
  it('resolves YouTube watch, short, shorts, timestamp, and playlist URLs', () => {
    const watch = resolveEmbedUrl(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s'
    );
    expect(watch?.provider).toBe('youtube');
    expect(watch?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90'
    );
    expect(watch?.aspectRatio).toBe('16/9');
    expect(watch?.recognized).toBe(true);

    const shortUrl = resolveEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=42');
    expect(shortUrl?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42'
    );

    const shorts = resolveEmbedUrl('https://www.youtube.com/shorts/abcDEF12345');
    expect(shorts?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/abcDEF12345'
    );

    const playlist = resolveEmbedUrl(
      'https://www.youtube.com/playlist?list=PL123456'
    );
    expect(playlist?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/videoseries?list=PL123456'
    );
  });

  it('resolves Vimeo, Loom, Spotify, SoundCloud, and Apple Music', () => {
    expect(resolveEmbedUrl('https://vimeo.com/76979871')?.embedUrl).toBe(
      'https://player.vimeo.com/video/76979871'
    );
    expect(
      resolveEmbedUrl('https://www.loom.com/share/abc123def456')?.embedUrl
    ).toBe('https://www.loom.com/embed/abc123def456');

    const spotifyTrack = resolveEmbedUrl(
      'https://open.spotify.com/intl-tr/track/4cOdK2wGLETKBW3PvgPWqT?si=xyz'
    );
    expect(spotifyTrack?.provider).toBe('spotify');
    expect(spotifyTrack?.embedUrl).toBe(
      'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT'
    );
    expect(spotifyTrack?.defaultHeight).toBe(152);

    const spotifyPlaylist = resolveEmbedUrl(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
    );
    expect(spotifyPlaylist?.defaultHeight).toBe(352);

    const sc = resolveEmbedUrl('https://soundcloud.com/artist-name/cool-track');
    expect(sc?.provider).toBe('soundcloud');
    expect(sc?.embedUrl).toContain('w.soundcloud.com/player/');

    const apple = resolveEmbedUrl(
      'https://music.apple.com/tr/album/example/12345?i=67890'
    );
    expect(apple?.provider).toBe('apple-music');
    expect(apple?.embedUrl).toContain('https://embed.music.apple.com/');
  });

  it('resolves Figma, FigJam, Miro, Excalidraw, Canva, CodePen, CodeSandbox, StackBlitz', () => {
    const figma = resolveEmbedUrl('https://www.figma.com/design/abc123/App-UI');
    expect(figma?.provider).toBe('figma');
    expect(figma?.label).toBe('Figma');
    expect(figma?.embedUrl).toContain('https://www.figma.com/embed?embed_host=kalemlique');

    const figjam = resolveEmbedUrl('https://www.figma.com/board/xyz789/Brainstorm');
    expect(figjam?.label).toBe('FigJam');

    const miro = resolveEmbedUrl('https://miro.com/app/board/uXjVK1234=/');
    expect(miro?.provider).toBe('miro');
    expect(miro?.embedUrl).toContain('https://miro.com/app/live-embed/uXjVK1234=/');

    expect(resolveEmbedUrl('https://excalidraw.com/#room=123,456')?.provider).toBe(
      'excalidraw'
    );

    const canva = resolveEmbedUrl('https://www.canva.com/design/DAF123/abcd/edit');
    expect(canva?.provider).toBe('canva');
    expect(canva?.embedUrl).toBe('https://www.canva.com/design/DAF123/abcd/view?embed');

    const codepen = resolveEmbedUrl('https://codepen.io/team/pen/abcDEF');
    expect(codepen?.embedUrl).toBe(
      'https://codepen.io/team/embed/abcDEF?default-tab=result'
    );

    const csb = resolveEmbedUrl('https://codesandbox.io/s/react-demo-123');
    expect(csb?.embedUrl).toContain('https://codesandbox.io/embed/react-demo-123');

    const sb = resolveEmbedUrl('https://stackblitz.com/edit/vitejs-vite-abc');
    expect(sb?.embedUrl).toContain('embed=1');
  });

  it('resolves Google Maps, Google Docs/Sheets/Slides/Forms, Tally, Typeform, Airtable', () => {
    const maps = resolveEmbedUrl(
      'https://www.google.com/maps/place/Galata+Tower/@41.0256,28.9741,17z'
    );
    expect(maps?.provider).toBe('google-maps');
    expect(maps?.embedUrl).toContain('output=embed');

    const gdoc = resolveEmbedUrl('https://docs.google.com/document/d/DOC_ID_123/edit');
    expect(gdoc?.label).toBe('Google Docs');
    expect(gdoc?.embedUrl).toBe('https://docs.google.com/document/d/DOC_ID_123/preview');

    const gsheet = resolveEmbedUrl(
      'https://docs.google.com/spreadsheets/d/SHEET_ID_1/edit#gid=0'
    );
    expect(gsheet?.label).toBe('Google Sheets');
    expect(gsheet?.embedUrl).toBe(
      'https://docs.google.com/spreadsheets/d/SHEET_ID_1/preview'
    );

    const gslides = resolveEmbedUrl(
      'https://docs.google.com/presentation/d/SLIDE_ID_1/edit'
    );
    expect(gslides?.label).toBe('Google Slides');
    expect(gslides?.aspectRatio).toBe('16/9');

    const tally = resolveEmbedUrl('https://tally.so/r/mYa123');
    expect(tally?.provider).toBe('tally');
    expect(tally?.embedUrl).toContain('https://tally.so/embed/mYa123');

    const airtable = resolveEmbedUrl('https://airtable.com/shr123456789');
    expect(airtable?.embedUrl).toBe('https://airtable.com/embed/shr123456789');
  });

  it('resolves direct media, PDFs, and generic web fallback', () => {
    expect(resolveEmbedUrl('https://cdn.example.com/guide.pdf')?.kind).toBe('pdf');
    expect(resolveEmbedUrl('https://cdn.example.com/clip.mp4')?.kind).toBe('video');
    expect(resolveEmbedUrl('https://cdn.example.com/track.mp3')?.kind).toBe('audio');
    expect(resolveEmbedUrl('https://cdn.example.com/pic.png')?.kind).toBe('image');

    const generic = resolveEmbedUrl('https://indify.co/widgets/live/clock/abc');
    expect(generic?.provider).toBe('web');
    expect(generic?.recognized).toBe(false);
    expect(generic?.kind).toBe('iframe');
  });
});

describe('Markdown parsing for Media, PDF, Bookmark, and Embed blocks', () => {
  it('parses video, audio, embed, inline bookmark, fenced bookmark, and PDF file blocks', () => {
    const md = [
      '[video: Product Demo](_assets/demo.mp4)',
      '',
      '[audio: Meeting Voice](_assets/voice.mp3)',
      '',
      '[embed: Intro Talk](https://www.youtube.com/watch?v=dQw4w9WgXcQ "h=420")',
      '',
      '[bookmark: Kalemlique](https://kalemlique.app)',
      '',
      '```kalem-bookmark',
      'url: https://example.com/post',
      'title: Great Post',
      'description: Summary line',
      'image: https://example.com/og.png',
      'favicon: https://example.com/favicon.ico',
      'site: example.com',
      '```',
      '',
      '[file: architecture.pdf](_assets/architecture.pdf "h=640")',
      '',
      '[pdf: manual.pdf](_assets/manual.pdf)',
      '',
      '[file: collapsed.pdf](_assets/collapsed.pdf "card")',
    ].join('\n');

    const html = markdownToNotionHtml(md);

    expect(html).toContain('data-type="media-block"');
    expect(html).toContain('data-media-type="video"');
    expect(html).toContain('data-media-type="audio"');
    expect(html).toContain('data-type="embed-block"');
    expect(html).toContain('data-height="420"');
    expect(html).toContain('data-type="bookmark-block"');
    expect(html).toContain('data-title="Great Post"');
    expect(html).toContain('data-description="Summary line"');
    expect(html).toContain('data-type="file-attachment"');
    expect(html).toContain('data-height="640"');
    expect(html).toContain('data-display="embed"');
    expect(html).toContain('data-display="card"');
  });
});

describe('Slash menu media/file/pdf/bookmark/embed discovery', () => {
  it('matches /media, /file, /pdf, /bookmark, /embed and provider keywords', () => {
    expect(filterSlashCommands('media').some((c) => c.id === 'media')).toBe(true);
    expect(filterSlashCommands('video').some((c) => c.id === 'media')).toBe(true);
    expect(filterSlashCommands('ses').some((c) => c.id === 'media')).toBe(true);
    expect(filterSlashCommands('gorsel').some((c) => c.id === 'media')).toBe(true);
    expect(filterSlashCommands('file').some((c) => c.id === 'file')).toBe(true);
    expect(filterSlashCommands('pdf').some((c) => c.id === 'pdf')).toBe(true);
    expect(filterSlashCommands('bookmark').some((c) => c.id === 'bookmark')).toBe(true);
    expect(filterSlashCommands('youtube').some((c) => c.id === 'embed')).toBe(true);
    expect(filterSlashCommands('spotify').some((c) => c.id === 'embed')).toBe(true);
    expect(filterSlashCommands('figma').some((c) => c.id === 'embed')).toBe(true);
  });
});
