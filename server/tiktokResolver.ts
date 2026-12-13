import { assertSafePublicUrl, safeFetch } from './ssrfGuard.ts';

export const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface StreamQualityTier {
  id: string;
  label: string;
  resolution: string;
  bitrateKbps: number | null;
  fps: number | null;
  codec: string | null;
  flvUrl: string | null;
  hlsUrl: string | null;
  preferredUrl: string;
  format: 'flv' | 'hls';
}

export interface ResolvedLiveInfo {
  status: 'live' | 'offline' | 'direct';
  username: string;
  nickname: string;
  title: string;
  roomId: string | null;
  roomUrl: string;
  avatarUrl: string | null;
  viewerCount: number | null;
  qualities: StreamQualityTier[];
  highestQuality: StreamQualityTier | null;
  message?: string;
}

const QUALITY_RANK: Record<string, number> = {
  origin: 100,
  uhd: 90,
  uhd_60: 92,
  full_hd1: 85,
  hd: 80,
  hd_60: 82,
  hd1: 75,
  sd: 60,
  sd1: 55,
  sd2: 45,
  ld: 30,
};

const QUALITY_DISPLAY_LABELS: Record<string, string> = {
  origin: 'Source Original',
  uhd: 'UHD 1080p+',
  uhd_60: 'UHD 60fps',
  full_hd1: 'Full HD 1080p',
  hd: 'HD 720p',
  hd_60: 'HD 720p 60fps',
  hd1: 'HD 720p',
  sd: 'SD 540p',
  sd1: 'SD 480p',
  sd2: 'SD 360p',
  ld: 'Low Latency 360p',
};

function sanitizeUsername(raw: string): string {
  return raw.replace(/^@/, '').trim().replace(/[^a-zA-Z0-9._]/g, '');
}

function isDirectStreamUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const pathLower = parsed.pathname.toLowerCase();
    return pathLower.endsWith('.m3u8') || pathLower.endsWith('.flv') || pathLower.endsWith('.ts');
  } catch {
    return false;
  }
}

function extractUsernameFromUrl(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const atMatch = u.pathname.match(/\/@([a-zA-Z0-9._]+)/);
    if (atMatch?.[1]) {
      return sanitizeUsername(atMatch[1]);
    }
    const queryUser = u.searchParams.get('uniqueId') || u.searchParams.get('user');
    if (queryUser) {
      return sanitizeUsername(queryUser);
    }
    return null;
  } catch {
    return null;
  }
}

function extractRoomIdFromUrl(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const liveMatch = u.pathname.match(/\/live\/(\d+)/);
    if (liveMatch?.[1]) return liveMatch[1];
    const roomMatch = u.searchParams.get('room_id') || u.searchParams.get('roomId');
    if (roomMatch && /^\d+$/.test(roomMatch)) return roomMatch;
    return null;
  } catch {
    return null;
  }
}

function safeHttpsAvatar(url: unknown): string | null {
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

function parseQualitiesFromStreamUrl(streamUrlObj: Record<string, unknown> | undefined): StreamQualityTier[] {
  if (!streamUrlObj) return [];
  const tiers: StreamQualityTier[] = [];
  const seenKeys = new Set<string>();

  // 1. Parse live_core_sdk_data.pull_data.stream_data (richest metadata + origin tier)
  try {
    const sdkData = streamUrlObj.live_core_sdk_data as Record<string, unknown> | undefined;
    const pullData = sdkData?.pull_data as Record<string, unknown> | undefined;
    const rawStreamData = pullData?.stream_data;
    if (typeof rawStreamData === 'string' && rawStreamData.trim().startsWith('{')) {
      const parsed = JSON.parse(rawStreamData) as {
        data?: Record<
          string,
          {
            main?: {
              flv?: string;
              hls?: string;
              sdk_params?: string;
            };
          }
        >;
      };

      if (parsed.data && typeof parsed.data === 'object') {
        for (const [key, entry] of Object.entries(parsed.data)) {
          const main = entry?.main;
          if (!main) continue;
          const flvUrl = typeof main.flv === 'string' && main.flv.startsWith('http') ? main.flv : null;
          const hlsUrl = typeof main.hls === 'string' && main.hls.startsWith('http') ? main.hls : null;
          const preferredUrl = flvUrl ?? hlsUrl;
          if (!preferredUrl) continue;

          let resolution = 'Source';
          let bitrateKbps: number | null = null;
          let fps: number | null = null;
          let codec: string | null = null;

          if (typeof main.sdk_params === 'string') {
            try {
              const sdkParams = JSON.parse(main.sdk_params) as Record<string, unknown>;
              if (typeof sdkParams.resolution === 'string' && sdkParams.resolution) {
                resolution = sdkParams.resolution;
              }
              if (typeof sdkParams.vbitrate === 'number' && sdkParams.vbitrate > 0) {
                bitrateKbps = Math.round(sdkParams.vbitrate);
              }
              if (typeof sdkParams.fps === 'number' && sdkParams.fps > 0) {
                fps = sdkParams.fps;
              }
              if (typeof sdkParams.VCodec === 'string' && sdkParams.VCodec) {
                codec = sdkParams.VCodec.toUpperCase();
              }
            } catch {
              // ignore malformed sdk_params
            }
          }

          const normKey = key.toLowerCase();
          seenKeys.add(normKey);
          tiers.push({
            id: normKey,
            label: QUALITY_DISPLAY_LABELS[normKey] ?? key.toUpperCase(),
            resolution,
            bitrateKbps,
            fps,
            codec,
            flvUrl,
            hlsUrl,
            preferredUrl,
            format: flvUrl ? 'flv' : 'hls',
          });
        }
      }
    }
  } catch {
    // fallback below
  }

  // 2. Fallback: flv_pull_url map
  const flvPullMap = streamUrlObj.flv_pull_url as Record<string, string> | undefined;
  if (flvPullMap && typeof flvPullMap === 'object') {
    for (const [key, url] of Object.entries(flvPullMap)) {
      if (typeof url !== 'string' || !url.startsWith('http')) continue;
      const normKey = key.toLowerCase();
      if (seenKeys.has(normKey)) continue;
      seenKeys.add(normKey);
      tiers.push({
        id: normKey,
        label: QUALITY_DISPLAY_LABELS[normKey] ?? key,
        resolution: normKey.includes('full') ? '1080p' : normKey.includes('hd') ? '720p' : 'SD',
        bitrateKbps: null,
        fps: null,
        codec: null,
        flvUrl: url,
        hlsUrl: null,
        preferredUrl: url,
        format: 'flv',
      });
    }
  }

  // 3. Fallback: direct hls_pull_url
  const hlsPullUrl = streamUrlObj.hls_pull_url;
  if (typeof hlsPullUrl === 'string' && hlsPullUrl.startsWith('http') && tiers.length === 0) {
    tiers.push({
      id: 'hls_default',
      label: 'HLS Broadcast Source',
      resolution: 'Auto Highest',
      bitrateKbps: null,
      fps: null,
      codec: null,
      flvUrl: null,
      hlsUrl: hlsPullUrl,
      preferredUrl: hlsPullUrl,
      format: 'hls',
    });
  }

  // Sort highest quality first
  tiers.sort((a, b) => {
    const rankA = QUALITY_RANK[a.id] ?? (a.bitrateKbps ? Math.min(95, a.bitrateKbps / 100) : 50);
    const rankB = QUALITY_RANK[b.id] ?? (b.bitrateKbps ? Math.min(95, b.bitrateKbps / 100) : 50);
    return rankB - rankA;
  });

  return tiers;
}

function extractEmbeddedJsonFromHtml(html: string): Record<string, unknown> | null {
  const patterns = [
    /<script[^>]*id="SIGI_STATE"[^>]*>([\s\S]*?)<\/script>/i,
    /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i,
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1]) as Record<string, unknown>;
      } catch {
        // continue
      }
    }
  }
  return null;
}

function findLiveRoomInSigiState(state: Record<string, unknown>): {
  roomInfo?: Record<string, unknown>;
  user?: Record<string, unknown>;
} {
  // SIGI_STATE layout: LiveRoom.liveRoomUserInfo
  const liveRoom = state.LiveRoom as Record<string, unknown> | undefined;
  if (liveRoom?.liveRoomUserInfo && typeof liveRoom.liveRoomUserInfo === 'object') {
    const info = liveRoom.liveRoomUserInfo as Record<string, unknown>;
    return {
      roomInfo: info.liveRoom as Record<string, unknown> | undefined,
      user: info.user as Record<string, unknown> | undefined,
    };
  }

  // __UNIVERSAL_DATA_FOR_REHYDRATION__ layout
  const defaultScope = state['__DEFAULT_SCOPE__'] as Record<string, unknown> | undefined;
  const webappLive = defaultScope?.['webapp.live-detail'] as Record<string, unknown> | undefined;
  if (webappLive?.liveRoomInfo && typeof webappLive.liveRoomInfo === 'object') {
    const lri = webappLive.liveRoomInfo as Record<string, unknown>;
    return {
      roomInfo: lri as Record<string, unknown>,
      user: lri.owner as Record<string, unknown> | undefined,
    };
  }

  return {};
}

export async function resolveTikTokInput(rawInput: string): Promise<ResolvedLiveInfo> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please paste a TikTok LIVE link or @username.');
  }

  // Case 1: Direct .m3u8 / .flv / .ts stream source URL
  if (isDirectStreamUrl(trimmed)) {
    const validated = await assertSafePublicUrl(trimmed, { allowAnyPublicDomain: true });
    const isFlv = validated.pathname.toLowerCase().endsWith('.flv');
    const tier: StreamQualityTier = {
      id: 'direct_source',
      label: isFlv ? 'Direct FLV Source' : 'Direct HLS Source',
      resolution: 'Original Source',
      bitrateKbps: null,
      fps: null,
      codec: null,
      flvUrl: isFlv ? validated.toString() : null,
      hlsUrl: isFlv ? null : validated.toString(),
      preferredUrl: validated.toString(),
      format: isFlv ? 'flv' : 'hls',
    };
    return {
      status: 'direct',
      username: validated.hostname,
      nickname: 'Direct Broadcast Feed',
      title: validated.pathname.split('/').pop() || 'Live Stream Source',
      roomId: null,
      roomUrl: validated.toString(),
      avatarUrl: null,
      viewerCount: null,
      qualities: [tier],
      highestQuality: tier,
    };
  }

  // Case 2: @username or bare username
  let targetUrl = trimmed;
  let username: string | null = null;
  let roomId: string | null = null;

  if (!trimmed.includes('://') && !trimmed.includes('/')) {
    username = sanitizeUsername(trimmed);
    if (!username || username.length < 2) {
      throw new Error('Enter a valid TikTok LIVE link (e.g. https://www.tiktok.com/@username/live) or @username.');
    }
    targetUrl = `https://www.tiktok.com/@${encodeURIComponent(username)}/live`;
  } else {
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = `https://${targetUrl}`;
    }
    // Validate & resolve short links (vm.tiktok.com, vt.tiktok.com, etc.)
    const { response, finalUrl } = await safeFetch(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent': DESKTOP_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    targetUrl = finalUrl;
    username = extractUsernameFromUrl(finalUrl);
    roomId = extractRoomIdFromUrl(finalUrl);

    // If we already fetched the live HTML page in that hop, inspect it right away
    if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
      const html = await response.text();
      const parsed = extractEmbeddedJsonFromHtml(html);
      if (parsed) {
        const { roomInfo, user } = findLiveRoomInSigiState(parsed);
        const resolvedName =
          (typeof user?.uniqueId === 'string' && user.uniqueId) || username || 'creator';
        const resolvedNick =
          (typeof user?.nickname === 'string' && user.nickname) || resolvedName;
        const streamUrlObj = roomInfo?.streamUrl as Record<string, unknown> | undefined;
        const streamUrlAlt = roomInfo?.stream_url as Record<string, unknown> | undefined;
        const qualities = parseQualitiesFromStreamUrl(streamUrlObj ?? streamUrlAlt);
        const statusVal = Number(roomInfo?.status);

        if (qualities.length > 0 && statusVal !== 4) {
          return {
            status: 'live',
            username: resolvedName,
            nickname: resolvedNick,
            title:
              (typeof roomInfo?.title === 'string' && roomInfo.title) ||
              `${resolvedNick}'s LIVE Broadcast`,
            roomId:
              (typeof roomInfo?.roomId === 'string' && roomInfo.roomId) ||
              (typeof roomInfo?.id_str === 'string' && roomInfo.id_str) ||
              roomId,
            roomUrl: `https://www.tiktok.com/@${encodeURIComponent(resolvedName)}/live`,
            avatarUrl: safeHttpsAvatar(user?.avatarThumb ?? user?.avatarLarger),
            viewerCount:
              typeof roomInfo?.userCount === 'number'
                ? roomInfo.userCount
                : typeof (roomInfo?.liveRoomStats as Record<string, unknown> | undefined)?.enterCount === 'number'
                  ? Number((roomInfo?.liveRoomStats as Record<string, unknown>).enterCount)
                  : null,
            qualities,
            highestQuality: qualities[0],
          };
        }
      }
    }
  }

  // Case 3: Query TikTok public Webcast room endpoint if we have username
  if (username) {
    const roomApiUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&uniqueId=${encodeURIComponent(username)}&sourceType=54`;
    try {
      const { response: apiRes } = await safeFetch(roomApiUrl, {
        method: 'GET',
        headers: {
          'User-Agent': DESKTOP_USER_AGENT,
          'Accept': 'application/json, text/plain, */*',
          'Accept-Language': 'en-US,en;q=0.9',
          'Referer': `https://www.tiktok.com/@${encodeURIComponent(username)}/live`,
        },
      });

      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          statusCode?: number;
          data?: {
            user?: Record<string, unknown>;
            liveRoom?: Record<string, unknown>;
          };
        };

        const user = json?.data?.user;
        const liveRoom = json?.data?.liveRoom;
        const statusVal = Number(liveRoom?.status);
        const streamUrlObj =
          (liveRoom?.streamUrl as Record<string, unknown> | undefined) ??
          (liveRoom?.stream_url as Record<string, unknown> | undefined);

        const qualities = parseQualitiesFromStreamUrl(streamUrlObj);
        const resolvedName =
          (typeof user?.uniqueId === 'string' && user.uniqueId) || username;
        const resolvedNick =
          (typeof user?.nickname === 'string' && user.nickname) || resolvedName;

        if (qualities.length > 0 && statusVal === 2) {
          return {
            status: 'live',
            username: resolvedName,
            nickname: resolvedNick,
            title:
              (typeof liveRoom?.title === 'string' && liveRoom.title) ||
              `${resolvedNick}'s LIVE Broadcast`,
            roomId:
              (typeof liveRoom?.roomId === 'string' && liveRoom.roomId) ||
              (typeof user?.roomId === 'string' && user.roomId) ||
              roomId,
            roomUrl: `https://www.tiktok.com/@${encodeURIComponent(resolvedName)}/live`,
            avatarUrl: safeHttpsAvatar(user?.avatarThumb ?? user?.avatarLarger),
            viewerCount:
              typeof (liveRoom?.liveRoomStats as Record<string, unknown> | undefined)?.userCount === 'number'
                ? Number((liveRoom?.liveRoomStats as Record<string, unknown>).userCount)
                : null,
            qualities,
            highestQuality: qualities[0],
          };
        }

        if (user && (!liveRoom || statusVal === 4 || qualities.length === 0)) {
          return {
            status: 'offline',
            username: resolvedName,
            nickname: resolvedNick,
            title: 'Creator is currently offline',
            roomId: null,
            roomUrl: `https://www.tiktok.com/@${encodeURIComponent(resolvedName)}/live`,
            avatarUrl: safeHttpsAvatar(user?.avatarThumb ?? user?.avatarLarger),
            viewerCount: null,
            qualities: [],
            highestQuality: null,
            message: `@${resolvedName} is not currently live on TikTok. Try again when their broadcast starts, or paste a direct .flv / .m3u8 stream source URL.`,
          };
        }
      }
    } catch {
      // fall through to webcast info API if roomId exists
    }
  }

  // Case 4: Try Webcast room/info endpoint if roomId was extracted
  if (roomId) {
    try {
      const webcastUrl = `https://webcast.tiktok.com/webcast/room/info/?aid=1988&room_id=${encodeURIComponent(roomId)}`;
      const { response: wcRes } = await safeFetch(webcastUrl, {
        method: 'GET',
        headers: {
          'User-Agent': DESKTOP_USER_AGENT,
          'Accept': 'application/json',
          'Referer': 'https://www.tiktok.com/',
        },
      });
      if (wcRes.ok) {
        const wcJson = (await wcRes.json()) as {
          data?: Record<string, unknown>;
        };
        const room = wcJson?.data;
        const owner = room?.owner as Record<string, unknown> | undefined;
        const streamUrl = room?.stream_url as Record<string, unknown> | undefined;
        const qualities = parseQualitiesFromStreamUrl(streamUrl);
        if (qualities.length > 0 && Number(room?.status) === 2) {
          const resolvedName =
            (typeof owner?.display_id === 'string' && owner.display_id) ||
            username ||
            `room_${roomId}`;
          const resolvedNick =
            (typeof owner?.nickname === 'string' && owner.nickname) || resolvedName;
          const avatarThumb = owner?.avatar_thumb as { url_list?: string[] } | undefined;
          return {
            status: 'live',
            username: resolvedName,
            nickname: resolvedNick,
            title:
              (typeof room?.title === 'string' && room.title) ||
              `${resolvedNick}'s LIVE Broadcast`,
            roomId,
            roomUrl: `https://www.tiktok.com/@${encodeURIComponent(resolvedName)}/live`,
            avatarUrl: safeHttpsAvatar(avatarThumb?.url_list?.[0]),
            viewerCount: typeof room?.user_count === 'number' ? room.user_count : null,
            qualities,
            highestQuality: qualities[0],
          };
        }
      }
    } catch {
      // ignore
    }
  }

  throw new Error(
    username
      ? `Could not access a live broadcast for @${username}. The creator may be offline, private, or TikTok may be rate-limiting cloud server requests (self-hosting locally on GitHub resolves datacenter blocks). You can also paste a direct .m3u8 or .flv stream URL.`
      : 'Could not extract a TikTok username or live stream from that link. Copy the share link from a live TikTok broadcast or paste a direct .m3u8 / .flv URL.'
  );
}
