import { PREVIEW_SIZE, previewImage } from "@/lib/preview-image";

export const alt = "Kingdom 2323: KvK appointment schedule";
export const size = PREVIEW_SIZE;
export const contentType = "image/png";

export default function Image() {
  return previewImage("KvK appointment schedule", "Find your name and see when your turn is.");
}
