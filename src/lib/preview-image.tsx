import { ImageResponse } from "next/og";
import { CROWN_SRC } from "./crown";

export const PREVIEW_SIZE = { width: 1200, height: 630 };

// The picture shown when a page's link is shared in a chat (Discord, WhatsApp and others).
export function previewImage(title: string, text: string) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          color: "#fff",
          background: "linear-gradient(135deg, #0b0b0d 45%, #4a1217 100%)",
          borderBottom: "16px solid #e0343d",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28, fontSize: 44 }}>
          <div style={{ display: "flex", padding: 20, borderRadius: 24, background: "#e0343d" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, not shown on a page */}
            <img width={64} height={64} alt="" src={CROWN_SRC} />
          </div>
          Kingdom 2323
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 88, lineHeight: 1.1, letterSpacing: -2 }}>{title}</div>
          <div style={{ fontSize: 38, lineHeight: 1.35, color: "#c4c4cc" }}>{text}</div>
        </div>
      </div>
    ),
    PREVIEW_SIZE,
  );
}
