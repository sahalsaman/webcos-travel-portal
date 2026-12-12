import crypto from "node:crypto";
import { getBusiness, getBusinessCredentials } from "@/lib/business";

export class CloudinaryUploadError extends Error {}

type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string; folder: string };

function safeCloudName(value: string) {
  return /^[a-z0-9_-]+$/i.test(value);
}

export async function cloudinaryConfig(): Promise<CloudinaryConfig | null> {
  const business = await getBusiness();
  const credential = (await getBusinessCredentials(business)).find((item) => item.platform === "CLOUDINARY");
  const cloudName = credential?.name?.trim() ?? "";
  const apiKey = credential?.apikey?.trim() ?? "";
  const apiSecret = credential?.secretKey?.trim() ?? "";
  const folder = (credential?.url?.trim() || "travel-packages").replace(/^\/+|\/+$/g, "");

  if (!cloudName && !apiKey && !apiSecret) return null;
  if (!safeCloudName(cloudName) || !apiKey || !apiSecret) {
    throw new CloudinaryUploadError("Complete the Cloudinary cloud name, API key, and API secret in Settings before uploading images.");
  }
  if (!/^[a-zA-Z0-9_\-/]+$/.test(folder)) {
    throw new CloudinaryUploadError("Cloudinary upload folder can only contain letters, numbers, dashes, underscores, and slashes.");
  }
  return { cloudName, apiKey, apiSecret, folder };
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function uploadExternalPackageImages(images: string[]) {
  const clean = [...new Set(images.map((value) => value.trim()).filter(Boolean))];
  if (!clean.length) return clean;
  if (clean.some((url) => !isHttpUrl(url))) throw new CloudinaryUploadError("Package images must be valid http or https URLs.");

  const config = await cloudinaryConfig();
  const ownHost = config ? `res.cloudinary.com/${config.cloudName}/` : "";
  const needingUpload = clean.filter((url) => !ownHost || !url.includes(ownHost));
  if (!needingUpload.length) return clean;
  if (!config) throw new CloudinaryUploadError("Configure Cloudinary in Settings before adding external image links.");

  const uploaded = await Promise.all(needingUpload.map(async (sourceUrl) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto.createHash("sha1").update(`folder=${config.folder}&timestamp=${timestamp}${config.apiSecret}`).digest("hex");
    const form = new FormData();
    form.set("file", sourceUrl);
    form.set("api_key", config.apiKey);
    form.set("timestamp", String(timestamp));
    form.set("folder", config.folder);
    form.set("signature", signature);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`, { method: "POST", body: form });
    const data = await response.json() as { secure_url?: string; error?: { message?: string } };
    if (!response.ok || !data.secure_url) throw new CloudinaryUploadError(data.error?.message || "Cloudinary could not upload one of the image links.");
    return data.secure_url;
  }));

  let uploadIndex = 0;
  return clean.map((url) => url.includes(ownHost) ? url : uploaded[uploadIndex++]);
}

/** Upload a file selected in the tenant portal into that tenant's Cloudinary folder. */
export async function uploadPackageImageFile(file: File) {
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  if (!allowed.has(file.type)) throw new CloudinaryUploadError("Upload a JPG, PNG, WebP, or AVIF image.");
  if (file.size <= 0 || file.size > 2 * 1024 * 1024) throw new CloudinaryUploadError("Each image must be smaller than 2 MB.");
  const config = await cloudinaryConfig();
  if (!config) throw new CloudinaryUploadError("Configure Cloudinary in Settings before uploading images.");

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHash("sha1").update(`folder=${config.folder}&timestamp=${timestamp}${config.apiSecret}`).digest("hex");
  const form = new FormData();
  form.set("file", file, file.name);
  form.set("api_key", config.apiKey);
  form.set("timestamp", String(timestamp));
  form.set("folder", config.folder);
  form.set("signature", signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`, { method: "POST", body: form });
  const data = await response.json() as { secure_url?: string; error?: { message?: string } };
  if (!response.ok || !data.secure_url) throw new CloudinaryUploadError(data.error?.message || "Cloudinary could not upload this image.");
  return data.secure_url;
}

/** Return the latest images in this tenant's configured Cloudinary folder. */
export async function listCloudinaryImages(limit = 12, nextCursor?: string) {
  const config = await cloudinaryConfig();
  if (!config) throw new CloudinaryUploadError("Configure Cloudinary in Settings before choosing images.");
  const authorization = `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}`;
  const query = new URLSearchParams({ max_results: String(Math.min(Math.max(limit, 1), 100)), direction: "desc", prefix: config.folder });
  if (nextCursor) query.set("next_cursor", nextCursor);
  // Cloudinary requires an explicit delivery type whenever resources are
  // filtered by a folder prefix. Omitting `/upload` returns a 400 response
  // even though unfiltered image listing succeeds.
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/resources/image/upload?${query}`, { headers: { Authorization: authorization }, cache: "no-store" });
  const data = await response.json() as { resources?: Array<{ secure_url?: string }>; next_cursor?: string; error?: { message?: string } };
  if (!response.ok) throw new CloudinaryUploadError(data.error?.message || "Cloudinary could not load your image library.");
  return {
    images: (data.resources ?? []).map((item) => item.secure_url).filter((url): url is string => Boolean(url)),
    nextCursor: data.next_cursor ?? null,
  };
}

/**
 * Visa / permit documents (passport, photo, ID) uploaded by travellers.
 * Stored in a separate "<folder>/booking-documents" folder with AUTHENTICATED
 * delivery: the files are not public, and the portal streams them to agency
 * staff through a signed URL. The returned fileId encodes what is needed to
 * sign that URL: "cld:<resourceType>:<version>:<publicId>:<format>".
 */
export async function uploadBookingDocument(file: File, extension: string) {
  const config = await cloudinaryConfig();
  if (!config) throw new CloudinaryUploadError("Document upload is not available right now. Please contact the agency.");
  const folder = `${config.folder}/booking-documents`;
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder, timestamp: String(timestamp), type: "authenticated" };
  const toSign = Object.entries(params).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join("&");
  const form = new FormData();
  form.set("file", file, file.name);
  form.set("api_key", config.apiKey);
  Object.entries(params).forEach(([key, value]) => form.set(key, value));
  form.set("signature", crypto.createHash("sha1").update(`${toSign}${config.apiSecret}`).digest("hex"));
  // PDFs go in as raw files (image delivery of PDFs is often disabled on Cloudinary accounts).
  const resourceType = extension === "pdf" ? "raw" : "image";
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`, { method: "POST", body: form });
  const data = await response.json() as { public_id?: string; version?: number; format?: string; error?: { message?: string } };
  if (!response.ok || !data.public_id || !data.version) throw new CloudinaryUploadError(data.error?.message || "Could not upload this document.");
  return `cld:${resourceType}:${data.version}:${data.public_id}:${resourceType === "raw" ? "" : data.format || extension}`;
}

/** Downloads an authenticated booking document (agency staff only — callers check access). */
export async function fetchBookingDocument(fileId: string) {
  const match = /^cld:(image|raw):(\d+):([\w\-/.]+):([a-z0-9]*)$/.exec(fileId);
  if (!match) return null;
  const config = await cloudinaryConfig();
  if (!config) throw new CloudinaryUploadError("Cloudinary is not configured.");
  const [, resourceType, version, publicId, format] = match;
  const path = `v${version}/${publicId}${format ? `.${format}` : ""}`;
  const signature = crypto.createHash("sha1").update(`${path}${config.apiSecret}`).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").slice(0, 8);
  let response = await fetch(`https://res.cloudinary.com/${config.cloudName}/${resourceType}/authenticated/s--${signature}--/${path}`, { cache: "no-store" });
  // Many Cloudinary accounts block delivery of PDF files ("Allow delivery of PDF
  // and ZIP files" is off by default), even through signed URLs. The
  // authenticated download API is not subject to that, so use it as a fallback.
  if (!response.ok) {
    const params: Record<string, string> = { public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)), type: "authenticated", ...(format ? { format } : {}) };
    const toSign = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&");
    const downloadSignature = crypto.createHash("sha1").update(`${toSign}${config.apiSecret}`).digest("hex");
    const query = new URLSearchParams({ ...params, api_key: config.apiKey, signature: downloadSignature });
    response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/download?${query}`, { cache: "no-store" });
  }
  if (!response.ok) throw new CloudinaryUploadError(`Cloudinary could not return this document (${response.status}).`);
  return { body: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") || "application/octet-stream" };
}
