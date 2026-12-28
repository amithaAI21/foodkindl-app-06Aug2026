// frontend/netlify/functions/media-upload.mjs

import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const STORE_NAME = "foodkindl-media";
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4 MB

const ALLOWED_FILES = {
  "image/jpeg": {
    kind: "image",
    extension: "jpg",
  },
  "image/png": {
    kind: "image",
    extension: "png",
  },
  "image/webp": {
    kind: "image",
    extension: "webp",
  },
  "video/mp4": {
    kind: "video",
    extension: "mp4",
  },
  "video/webm": {
    kind: "video",
    extension: "webm",
  },
  "video/quicktime": {
    kind: "video",
    extension: "mov",
  },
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

export default async function handler(request) {
  if (request.method !== "POST") {
    return jsonResponse(
      {
        success: false,
        error: "Method not allowed. Use POST.",
      },
      405
    );
  }

  try {
    const formData = await request.formData();

    // Accept either "file" or "media" as the multipart field name.
    const file = formData.get("file") || formData.get("media");

    if (!file || typeof file.arrayBuffer !== "function") {
      return jsonResponse(
        {
          success: false,
          error: "No valid file was received.",
        },
        400
      );
    }

    if (!file.size || file.size <= 0) {
      return jsonResponse(
        {
          success: false,
          error: "The uploaded file is empty.",
        },
        400
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return jsonResponse(
        {
          success: false,
          error: "File size cannot exceed 4 MB.",
        },
        413
      );
    }

    const fileConfig = ALLOWED_FILES[file.type];

    if (!fileConfig) {
      return jsonResponse(
        {
          success: false,
          error:
            "Unsupported file type. Upload JPG, PNG, WEBP, MP4, WEBM or MOV files.",
        },
        415
      );
    }

    const folder =
      fileConfig.kind === "video" ? "videos" : "images";

    const key = `${folder}/${randomUUID()}.${fileConfig.extension}`;

    const store = getStore({
      name: STORE_NAME,
      consistency: "strong",
    });

    const fileBlob = new Blob([await file.arrayBuffer()], {
      type: file.type,
    });

    await store.set(key, fileBlob, {
      metadata: {
        contentType: file.type,
        mediaType: fileConfig.kind,
        originalFilename: file.name || "",
        uploadedAt: new Date().toISOString(),
      },
    });

    const origin = new URL(request.url).origin;

    const mediaUrl = new URL(
      "/.netlify/functions/media",
      origin
    );

    mediaUrl.searchParams.set("key", key);

    return jsonResponse({
      success: true,
      key,
      url: mediaUrl.toString(),
      filename: file.name || `${randomUUID()}.${fileConfig.extension}`,
      contentType: file.type,
      mediaType: fileConfig.kind,
      size: file.size,
    });
  } catch (error) {
    console.error("FoodKindl media upload error:", error);

    return jsonResponse(
      {
        success: false,
        error: "Media upload failed. Check Netlify function logs.",
      },
      500
    );
  }
}