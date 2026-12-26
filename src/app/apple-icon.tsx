import { ImageResponse } from "next/og";
import { CROWN_SRC } from "@/lib/crown";

// Home-screen icon for iPhones: the same crown as the favicon, on a full square (iOS rounds the corners).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#e0343d" }}>
        <img width={112} height={112} alt="" src={CROWN_SRC} />
      </div>
    ),
    size,
  );
}
