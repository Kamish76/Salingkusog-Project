import { ImageResponse } from "next/og";

export const alt =
  "Viscan Wall — VSU Freedom Wall, Anon Notes & Campus Events for Viscans";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fcf9f5",
          backgroundImage:
            "radial-gradient(circle at 12% 18%, #eaf4ec 0%, transparent 45%), radial-gradient(circle at 88% 82%, #fdf1d6 0%, transparent 45%)",
          padding: "56px 64px",
          fontFamily: "sans-serif",
          color: "#1e1b19",
          position: "relative",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              backgroundColor: "#eaf4ec",
              border: "2px solid #c6e0cc",
              color: "#1f452d",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: "#1f452d",
                display: "flex",
              }}
            />
            <span>For Viscans · VSU Baybay</span>
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "22px",
              fontWeight: 600,
              color: "#7a635e",
            }}
          >
            viscanwall.studio402.de
          </div>
        </div>

        {/* Center hero + decorative sticky note & polaroid preview */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "48px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "20px",
              maxWidth: "660px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "78px",
                fontWeight: 800,
                letterSpacing: "-0.03em",
                lineHeight: 1.04,
                color: "#1e1b19",
              }}
            >
              Viscan Wall
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "30px",
                lineHeight: 1.38,
                color: "#5a413d",
              }}
            >
              The VSU student freedom wall — pin campus Polaroids, drop
              anonymous unsent notes, and relive Salingkusog 2026 &amp; Viscan
              events.
            </div>
          </div>

          {/* Decorative pastel note + polaroid stack */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              width: "340px",
              height: "300px",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                width: "210px",
                height: "210px",
                backgroundColor: "#fef3c7",
                border: "2px solid #f2dca0",
                borderRadius: "14px",
                padding: "20px",
                transform: "rotate(-6deg)",
                boxShadow: "0 14px 28px rgba(30, 27, 25, 0.08)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#8e4e14",
                }}
              >
                To: Fellow Viscans
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: "20px",
                  lineHeight: 1.35,
                  color: "#43302b",
                }}
              >
                See you at Lower Campus! 🌿
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: "14px",
                  color: "#8e706c",
                }}
              >
                — Anonymous Viscan
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                width: "180px",
                height: "215px",
                backgroundColor: "#ffffff",
                border: "2px solid #e8ded5",
                borderRadius: "12px",
                padding: "12px 12px 24px 12px",
                marginLeft: "-54px",
                marginTop: "56px",
                transform: "rotate(5deg)",
                boxShadow: "0 16px 32px rgba(30, 27, 25, 0.12)",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  height: "136px",
                  borderRadius: "6px",
                  background:
                    "linear-gradient(135deg, #1f452d 0%, #3b7a57 55%, #d99b26 100%)",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fcf9f5",
                  fontSize: "20px",
                  fontWeight: 700,
                }}
              >
                VSU 2026
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  fontSize: "16px",
                  color: "#5a413d",
                  fontWeight: 600,
                }}
              >
                Campus Memories
              </div>
            </div>
          </div>
        </div>

        {/* Bottom badges */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            fontSize: "20px",
            fontWeight: 600,
            color: "#5a413d",
          }}
        >
          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "10px",
              backgroundColor: "#ffffff",
              border: "1.5px solid #e8ded5",
            }}
          >
            📷 Campus Polaroids
          </div>
          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "10px",
              backgroundColor: "#ffffff",
              border: "1.5px solid #e8ded5",
            }}
          >
            📝 Unsent Sticky Notes
          </div>
          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "10px",
              backgroundColor: "#ffffff",
              border: "1.5px solid #e8ded5",
            }}
          >
            🏆 Salingkusog 2026
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
