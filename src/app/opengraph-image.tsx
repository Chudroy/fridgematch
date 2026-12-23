import { ImageResponse } from "next/og";

export const alt = "FridgeMatch — Cook with what you have";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f3f1ec",
          padding: "56px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          color: "#24221f",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#fbfaf7",
            border: "2px solid #e5e1d8",
            borderRadius: "32px",
            padding: "60px 68px",
          }}
        >
          {/* Top brand lockup */}
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <svg
              width="52"
              height="52"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect x="6" y="3.5" width="20" height="25" rx="5" fill="#fbfaf7" />
              <path
                d="M6 13H26V23.5C26 26.2614 23.7614 28.5 21 28.5H11C8.23858 28.5 6 26.2614 6 23.5V13Z"
                fill="#e7efe8"
              />
              <rect
                x="6"
                y="3.5"
                width="20"
                height="25"
                rx="5"
                stroke="#24221f"
                strokeWidth="2"
              />
              <line
                x1="6.5"
                y1="13"
                x2="25.5"
                y2="13"
                stroke="#24221f"
                strokeWidth="2"
              />
              <line
                x1="10.5"
                y1="7.5"
                x2="10.5"
                y2="10"
                stroke="#24221f"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="10.5"
                y1="16.5"
                x2="10.5"
                y2="21.5"
                stroke="#47664b"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span
              style={{
                fontSize: "34px",
                fontWeight: 600,
                letterSpacing: "-0.025em",
              }}
            >
              FridgeMatch
            </span>
          </div>

          {/* Center headline */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div
              style={{
                fontSize: "62px",
                fontWeight: 600,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                maxWidth: "860px",
              }}
            >
              Cook with what’s already in your fridge.
            </div>
            <div
              style={{
                fontSize: "26px",
                color: "#78726a",
                lineHeight: 1.4,
                maxWidth: "780px",
              }}
            >
              Real recipes from across the web, ranked by the fewest missing
              ingredients.
            </div>
          </div>

          {/* Bottom ingredient pills + domain */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              {["spinach", "chickpeas", "tomatoes", "garlic"].map((item) => (
                <span
                  key={item}
                  style={{
                    background: "#e7efe8",
                    color: "#47664b",
                    padding: "10px 22px",
                    borderRadius: "999px",
                    fontSize: "21px",
                    fontWeight: 500,
                  }}
                >
                  {item}
                </span>
              ))}
              <span
                style={{
                  border: "2px dashed #c8c2b7",
                  color: "#78726a",
                  padding: "8px 20px",
                  borderRadius: "999px",
                  fontSize: "21px",
                }}
              >
                + lemon
              </span>
            </div>
            <span
              style={{
                fontSize: "20px",
                color: "#78726a",
              }}
            >
              fridgematch.ngaritagoitia.com
            </span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
