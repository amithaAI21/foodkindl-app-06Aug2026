
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const STORE_NAME = "foodkindl-media";
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4 MB

const ALLOWED_FILES = {
  "image/jpeg": { kind: "image", extension: "jpg" },
  "image/png": { kind: "image", extension: "png" },
  "image/webp": { kind: "image", extension: "webp" },
  "video/mp4": { kind: "video", extension: "mp4" },
  "video/webm": { kind: "video", extension: "webm" },
  "video/quicktime": { kind: "video", extension: "mov" },
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export default async function handler(request) {
  if (request.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Method not allowed." },
      405
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") || formData.get("media");

    if (!file || typeof file.arrayBuffer !== "function") {
      return jsonResponse(
        { success: false, error: "No file was provided." },
        400
      );
    }

    if (!file.size) {
      return jsonResponse(
        { success: false, error: "The uploaded file is empty." },
        400
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return jsonResponse(
        { success: false, error: "File size must not exceed 4 MB." },
        413
      );
    }

    const contentType = (file.type || "").toLowerCase();
    const fileConfig = ALLOWED_FILES[contentType];

    if (!fileConfig) {
      return jsonResponse(
        {
          success: false,
          error: "Unsupported file type. Upload JPG, PNG, WebP, MP4, WebM or MOV.",
        },
        415
      );
    }

    const folder = fileConfig.kind === "video" ? "videos" : "images";
    const key = `${folder}/${randomUUID()}.${fileConfig.extension}`;

    const store = getStore({
      name: STORE_NAME,
      consistency: "strong",
    });

    const buffer = await file.arrayBuffer();

    await store.set(key, new Blob([buffer], { type: contentType }), {
      metadata: {
        contentType,
        mediaType: fileConfig.kind,
        originalFilename: file.name || "upload",
        uploadedAt: new Date().toISOString(),
      },
    });

    const origin = new URL(request.url).origin;
    const mediaUrl = `${origin}/.netlify/functions/media?key=${encodeURIComponent(key)}`;

    return jsonResponse({
      success: true,
      key,
      url: mediaUrl,
      filename: file.name || "upload",
      contentType,
      mediaType: fileConfig.kind,
      size: file.size,
    });
  } catch (error) {
    console.error("Media upload error:", error);

    return jsonResponse(
      {
        success: false,
        error: "Unable to upload media. Please try again.",
      },
      500
    );
  }
}
