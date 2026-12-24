import { getMetaGraphApiVersion } from "../../config/meta.js";
import {
  getAccessiblePageAccessToken,
  MetaInstantFormLookupError,
} from "./meta-instant-form-lookups.service.js";

export interface MetaPagePost {
  id: string;
  message: string;
  permalinkUrl: string | null;
  createdTime: string | null;
  pictureUrl: string | null;
}

interface MetaPagePostsResponse {
  data?: Array<{
    id?: string;
    message?: string;
    permalink_url?: string;
    created_time?: string;
    full_picture?: string;
  }>;
  paging?: {
    cursors?: { after?: string };
    next?: string;
  };
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

export class MetaPagePostLookupError extends Error {
  constructor(message: string, public statusCode = 502, public details?: unknown) {
    super(message);
    this.name = "MetaPagePostLookupError";
  }
}

export function normalizeMetaPagePost(
  post: NonNullable<MetaPagePostsResponse["data"]>[number],
  pageId: string,
): MetaPagePost | null {
  const id = typeof post.id === "string" ? post.id.trim() : "";
  // Meta's object_story_id is the PageID_PostID pair. Only return IDs
  // belonging to the selected Page; the create service validates it again.
  if (!new RegExp(`^${pageId}_\\d+$`).test(id)) return null;
  return {
    id,
    message: typeof post.message === "string" ? post.message.trim().slice(0, 500) : "",
    permalinkUrl: typeof post.permalink_url === "string" ? post.permalink_url : null,
    createdTime: typeof post.created_time === "string" ? post.created_time : null,
    pictureUrl: typeof post.full_picture === "string" ? post.full_picture : null,
  };
}

export async function listMetaPagePostsForPage(
  userId: string,
  rawPageId: string,
  input: { after?: string; limit?: number } = {},
) {
  const pageId = rawPageId.trim();
  if (!/^\d+$/.test(pageId)) {
    throw new MetaPagePostLookupError("A valid numeric Facebook Page ID is required.", 400);
  }
  const limit = input.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new MetaPagePostLookupError("Post lookup limit must be between 1 and 100.", 400);
  }
  const after = input.after?.trim();
  if (after && after.length > 2048) {
    throw new MetaPagePostLookupError("Facebook Page post pagination cursor is too long.", 400);
  }

  // Reuse the same secure Page-token resolver already used by the Instant
  // Form lookup. Tokens stay server-side and never enter the response.
  let pageAccessToken: string;
  try {
    pageAccessToken = await getAccessiblePageAccessToken(userId, pageId);
  } catch (error) {
    if (error instanceof MetaInstantFormLookupError) {
      throw new MetaPagePostLookupError(error.message, error.statusCode, error.details);
    }
    throw error;
  }
  const apiVersion = getMetaGraphApiVersion();
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${pageId}/posts`);
  url.searchParams.set("fields", "id,message,permalink_url,created_time,full_picture");
  url.searchParams.set("limit", String(limit));
  if (after) url.searchParams.set("after", after);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${pageAccessToken}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new MetaPagePostLookupError("Unable to connect to the Meta Graph API while loading Page posts.", 502);
  }

  const payload = await response.json().catch(() => null) as MetaPagePostsResponse | null;
  if (!response.ok || payload?.error) {
    const graphError = payload?.error;
    const statusCode = graphError?.code === 190 ? 401
      : [10, 200].includes(graphError?.code ?? -1) ? 403
      : graphError?.code === 100 ? 400
      : response.status >= 400 && response.status < 500 ? response.status : 502;
    throw new MetaPagePostLookupError(
      graphError?.message ??
        "Unable to load posts for this Facebook Page. Check pages_read_engagement and, where required, pages_read_user_content permissions.",
      statusCode,
      graphError ? {
        type: graphError.type ?? null,
        code: graphError.code ?? null,
        subcode: graphError.error_subcode ?? null,
        fbtraceId: graphError.fbtrace_id ?? null,
      } : undefined,
    );
  }

  const posts = (payload?.data ?? [])
    .map((post) => normalizeMetaPagePost(post, pageId))
    .filter((post): post is MetaPagePost => Boolean(post));
  const hasNextPage = Boolean(payload?.paging?.next && payload.paging?.cursors?.after);
  return {
    pageId,
    count: posts.length,
    posts,
    pagination: {
      limit,
      hasNextPage,
      nextCursor: hasNextPage ? payload?.paging?.cursors?.after ?? null : null,
    },
  };
}


/**
 * Retrieves one Page-owned post by its canonical PageID_PostID identifier.
 * This is used only when a promoted organic post cannot satisfy a website
 * conversion objective and AdSyntra must build a website-ready fallback
 * creative from the same post's copy and image.
 */
export async function getMetaPagePostForPage(
  userId: string,
  rawPageId: string,
  rawPostId: string,
): Promise<MetaPagePost> {
  const pageId = rawPageId.trim();
  const postId = rawPostId.trim();
  const match = /^(\d+)_(\d+)$/.exec(postId);

  if (!/^\d+$/.test(pageId) || !match || match[1] !== pageId) {
    throw new MetaPagePostLookupError(
      "The selected published post does not belong to the configured Facebook Page.",
      400,
    );
  }

  let pageAccessToken: string;
  try {
    pageAccessToken = await getAccessiblePageAccessToken(userId, pageId);
  } catch (error) {
    if (error instanceof MetaInstantFormLookupError) {
      throw new MetaPagePostLookupError(error.message, error.statusCode, error.details);
    }
    throw error;
  }

  const apiVersion = getMetaGraphApiVersion();
  const url = new URL(\`https://graph.facebook.com/\${apiVersion}/\${postId}\`);
  url.searchParams.set("fields", "id,message,permalink_url,created_time,full_picture");

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: "GET",
      headers: { Authorization: \`Bearer \${pageAccessToken}\`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new MetaPagePostLookupError(
      "Unable to connect to the Meta Graph API while retrieving the selected Page post.",
      502,
    );
  }

  const payload = await response.json().catch(() => null) as (
    NonNullable<MetaPagePostsResponse["data"]>[number] & { error?: MetaPagePostsResponse["error"] }
  ) | null;

  if (!response.ok || payload?.error) {
    const graphError = payload?.error;
    const statusCode = graphError?.code === 190 ? 401
      : [10, 200].includes(graphError?.code ?? -1) ? 403
      : graphError?.code === 100 ? 404
      : response.status >= 400 && response.status < 500 ? response.status : 502;
    throw new MetaPagePostLookupError(
      graphError?.message ?? "Unable to retrieve the selected published Facebook Page post.",
      statusCode,
      graphError ? {
        type: graphError.type ?? null,
        code: graphError.code ?? null,
        subcode: graphError.error_subcode ?? null,
        fbtraceId: graphError.fbtrace_id ?? null,
      } : undefined,
    );
  }

  const normalized = payload ? normalizeMetaPagePost(payload, pageId) : null;
  if (!normalized) {
    throw new MetaPagePostLookupError(
      "Meta did not return the selected post for the configured Facebook Page.",
      404,
    );
  }
  return normalized;
}
