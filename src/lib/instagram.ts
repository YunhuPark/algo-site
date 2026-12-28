const BASE = 'https://graph.instagram.com/v21.0';

export interface Post {
  id: string;
  caption: string;
  mediaUrl: string;
  permalink: string;
  timestamp: string;
  mediaType: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  likeCount: number;
  commentsCount: number;
}

export type PostsResult = {
  status: 'ok' | 'partial' | 'unavailable' | 'not_configured';
  posts: Post[];
};

// Use this API when displaying feed status; an empty feed is not an outage.
export async function getPostsResult(limit = 18): Promise<PostsResult> {
  const token = process.env.IG_ACCESS_TOKEN;
  const userId = process.env.IG_USER_ID;
  if (!token || !userId) return { status: 'not_configured', posts: [] };

  try {
    const res = await fetch(
      `${BASE}/${userId}/media?fields=id,caption,media_url,media_type,permalink,timestamp,like_count,comments_count&access_token=${token}&limit=${limit}`,
      { next: { revalidate: 3600 } },
    );
    if (!res.ok) return { status: 'unavailable', posts: [] };

    const { data } = await res.json();
    if (!Array.isArray(data)) return { status: 'unavailable', posts: [] };
    let partial = false;
    const posts: Post[] = [];

    for (const item of data) {
      if (!item || typeof item.id !== 'string' || typeof item.permalink !== 'string' ||
          typeof item.timestamp !== 'string' || !['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'].includes(item.media_type)) {
        partial = true;
        continue;
      }
      let mediaUrl: string = typeof item.media_url === 'string' ? item.media_url : '';

      // 캐러셀은 첫 번째 자식 이미지 사용
      if (item.media_type === 'CAROUSEL_ALBUM') {
        try {
          const childRes = await fetch(
            `${BASE}/${item.id}/children?fields=id,media_url,media_type&access_token=${token}`,
            { next: { revalidate: 3600 } },
          );
          if (!childRes.ok) {
            partial = true;
          } else {
            const { data: children } = await childRes.json();
            if (!Array.isArray(children)) {
              partial = true;
            } else {
              const firstImg = children.find(c => c?.media_type === 'IMAGE' && typeof c.media_url === 'string' && c.media_url);
              if (firstImg) mediaUrl = firstImg.media_url;
            }
          }
        } catch {
          partial = true;
        }
      }

      if (!mediaUrl) { partial = true; continue; }

      posts.push({
        id: item.id,
        caption: typeof item.caption === 'string' ? item.caption : '',
        mediaUrl,
        permalink: item.permalink,
        timestamp: item.timestamp,
        mediaType: item.media_type,
        likeCount: Number.isFinite(item.like_count) && item.like_count >= 0 ? item.like_count : 0,
        commentsCount: Number.isFinite(item.comments_count) && item.comments_count >= 0 ? item.comments_count : 0,
      });
    }

    return { status: partial ? 'partial' : 'ok', posts };
  } catch {
    return { status: 'unavailable', posts: [] };
  }
}

// Preserve the existing array-returning API for older callers.
export async function getPosts(limit = 18): Promise<Post[]> {
  return (await getPostsResult(limit)).posts;
}

export function getTitle(caption: string): string {
  const line = caption.split('\n')[0] ?? '';
  return line.length > 44 ? line.slice(0, 44) + '…' : line;
}

export function formatDate(ts: string): string {
  return new Date(ts).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
