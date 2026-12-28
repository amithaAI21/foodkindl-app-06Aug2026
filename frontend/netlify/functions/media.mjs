// frontend/netlify/functions/media.mjs

import { getStore } from "@netlify/blobs";

const STORE_NAME = "foodkindl-media";

const ALLOWED_FOLDERS = [
  "images",
  "videos",
  "documents",
  "files",
];

const MIME_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function getMimeType(key, metadata = {}) {
  if (
    metadata.contentType &&
    typeof metadata.contentType === "string"
  ) {
    return metadata.contentType;
  }

  const extension = key.split(".").pop()?.toLowerCase();

  return MIME_TYPES[extension] || "application/octet-stream";
}

function isAllowedKey(key) {
  if (!key || typeof key !== "string") {
    return false;
  }

  if (key.length > 500) {
    return false;
  }

  if (key.includes("\\") || key.includes("\0")) {
    return false;
  }

  const parts = key.split("/");

  if (parts.length !== 2) {
    return false;
  }

  const [folder, filename] = parts;

  if (!ALLOWED_FOLDERS.includes(folder)) {
    return false;
  }

  if (
    !filename ||
    filename === "." ||
    filename === ".." ||
    filename.includes("..")
  ) {
    return false;
  }

  // Never serve private identity documents from this public endpoint.
  if (
    folder === "documents" &&
    /government[-_]?ids?/i.test(filename)
  ) {
    return false;
  }

  return true;
}

function parseRange(rangeHeader, fileSize) {
  if (!rangeHeader) {
    return null;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());

  if (!match) {
    return { invalid: true };
  }

  const startText = match[1];
  const endText = match[2];

  let start;
  let end;

  // Suffix range, for example: bytes=-500
  if (!startText) {
    const suffixLength = Number(endText);

    if (!Number.isInteger(suffixLength) || suffixLength <= 0) {
      return { invalid: true };
    }

    start = Math.max(fileSize - suffixLength, 0);
    end = fileSize - 1;
  } else {
    start = Number(startText);
    end = endText ? Number(endText) : fileSize - 1;

    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      start >= fileSize
    ) {
      return { invalid: true };
    }

    end = Math.min(end, fileSize - 1);
  }

  return {
    start,
    end,
    length: end - start + 1,
  };
}

export default async function handler(request) {
  if (!["GET", "HEAD"].includes(request.method)) {
    return jsonResponse(
      {
        success: false,
        error: "Method not allowed.",
      },
      405
    );
  }

  try {
    const requestUrl = new URL(request.url);
    const key = requestUrl.searchParams.get("key");

    if (!isAllowedKey(key)) {
      return jsonResponse(
        {
          success: false,
          error: "Invalid or unsupported media key.",
        },
        400
      );
    }

    const store = getStore({
      name: STORE_NAME,
      consistency: "strong",
    });

    const result = await store.getWithMetadata(key, {
      type: "blob",
    });

    if (!result || !result.data) {
      return jsonResponse(
        {
          success: false,
          error: "Media not found.",
        },
        404
      );
    }

    const blob = result.data;
    const metadata = result.metadata || {};
    const fileSize = blob.size;
    const contentType = getMimeType(key, metadata);

    const headers = new Headers({
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    });

    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers,
      });
    }

    const rangeHeader = request.headers.get("Range");
    const range = parseRange(rangeHeader, fileSize);

    if (range?.invalid) {
      headers.set("Content-Range", `bytes */${fileSize}`);

      return new Response(null, {
        status: 416,
        headers,
      });
    }

    if (range) {
      const partialBlob = blob.slice(
        range.start,
        range.end + 1,
        contentType
      );

      headers.set("Content-Length", String(range.length));
      headers.set(
        "Content-Range",
        `bytes ${range.start}-${range.end}/${fileSize}`
      );

      return new Response(partialBlob, {
        status: 206,
        headers,
      });
    }

    return new Response(blob, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error("FoodKindl media serving error:", error);

    return jsonResponse(
      {
        success: false,
        error: "Unable to retrieve media. Check Netlify function logs.",
      },
      500
    );
  }
}