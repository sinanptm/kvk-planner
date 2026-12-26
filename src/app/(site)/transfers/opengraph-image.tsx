import { PREVIEW_SIZE, previewImage } from "@/lib/preview-image";

export const alt = "Kingdom 2323: save your items until transfers";
export const size = PREVIEW_SIZE;
export const contentType = "image/png";

export default function Image() {
  return previewImage("Save your items until transfers", "What to save, what you can use, and why.");
}
