import { PREVIEW_SIZE, previewImage } from "@/lib/preview-image";

export const alt = "Kingdom 2323: KvK appointment sign-up";
export const size = PREVIEW_SIZE;
export const contentType = "image/png";

export default function Image() {
  return previewImage("KvK appointment sign-up", "Add your speedups and pick the times you can play.");
}
