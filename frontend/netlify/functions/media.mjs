
import { getStore } from "@netlify/blobs";

const STORE_NAME = "foodkindl-media";

const CONTENT_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

function errorResponse(message, status = 400) {
  return new Response(JSON.stringify({
    success: false,
    error: message,
  }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function parseRange(rangeHeader, size) {
  if (!rangeHeader) return null;

  const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);

  if (!match) return false;

  let start;
  let end;

  if (match[1] === "") {
    const suffixLength = Number(match[2]);

    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return false;
    }

    start = Math.max(size - suffixLength, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Number(match[2]);
  }

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    start >= size
  ) {
    return false;
  }

  end = Math.min(end, size - 1);

  return { start, end };
}

export default async function handler(request) {
  if (!["GET", "HEAD"].includes(request.method)) {
    return errorResponse("Method not allowed.", 405);
  }

  try {
    const url = new URL(request.url);
    const key = url.searchParams.get("key");

    if (!key) {
      return errorResponse("Missing media key.", 400);
    }

    // Only allow files inside approved public folders.
    const validKey =
      /^(images|videos)\/[a-zA-Z0-9._-]+$/.test(key) &&
      !key.includes("..");

    if (!validKey) {
      return errorResponse("Invalid media key.", 400);
    }

    const store = getStore({
      name: STORE_NAME,
      consistency: "strong",
    });

    const result = await store.getWithMetadata(key, {
      type: "blob",
    });

    if (!result || !result.data) {
      return errorResponse("Media not found.", 404);
    }

    const blob = result.data;
    const metadata = result.metadata || {};
    const size = blob.size;

    const extension = key.split(".").pop().toLowerCase();

    const contentType =
      metadata.contentType ||
      CONTENT_TYPES[extension] ||
      "application/octet-stream";

    const baseHeaders = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cache-Control": "public, max-age=31536000, immutable",
    };

    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Length": String(size),
        },
      });
    }

    const rangeHeader = request.headers.get("Range");
    const range = parseRange(rangeHeader, size);

    if (range === false) {
      return new Response(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes */${size}`,
        },
      });
    }

    if (range) {
      const { start, end } = range;
      const partialBlob = blob.slice(start, end + 1);

      return new Response(partialBlob, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${size}`,
        },
      });
    }

    return new Response(blob, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(size),
      },
    });
  } catch (error) {
    console.error("Media retrieval error:", error);

    return errorResponse("Unable to retrieve media.", 500);
  }
}
