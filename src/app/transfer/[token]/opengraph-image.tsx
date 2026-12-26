import { PREVIEW_SIZE, previewImage } from "@/lib/preview-image";

export const alt = "Transfer to Kingdom 2323";
export const size = PREVIEW_SIZE;
export const contentType = "image/png";

export default function Image() {
  return previewImage("Transfer to Kingdom 2323", "Add the players who want to join our kingdom.");
}
