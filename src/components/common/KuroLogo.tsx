import React from "react";

interface KuroLogoProps {
  size?: number;
  className?: string;
}

/**
 * KuroHub 鸣潮「唤取」星芒徽章：
 * 暗蓝星海毛玻璃方圆底 + 锐利纯白唤取四芒星 + 极细斜掠冰青星轨
 */
export default function KuroLogo({ size = 38, className = "" }: KuroLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`group ${className}`}
      aria-label="KuroHub"
    >
      <defs>
        <linearGradient
          id="kh-convene-bg"
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1B3C73" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#0E2246" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient
          id="kh-convene-brd"
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#BCE6FF" stopOpacity="0.58" />
          <stop offset="50%" stopColor="#5BBDF5" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient
          id="kh-convene-glow"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(32 32) rotate(90) scale(22)"
        >
          <stop offset="0%" stopColor="#7AD6FF" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#7AD6FF" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id="kh-convene-arc"
          x1="12"
          y1="44"
          x2="52"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#73D4FF" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.25" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="url(#kh-convene-bg)"
        stroke="url(#kh-convene-brd)"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="22" fill="url(#kh-convene-glow)" />

      {/* 极细唤取星轨 */}
      <ellipse
        cx="32"
        cy="32"
        rx="20.5"
        ry="8.2"
        transform="rotate(-28 32 32)"
        stroke="url(#kh-convene-arc)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="58 22"
        className="origin-center transition-transform duration-500 group-hover:rotate-12"
      />

      {/* 鸣潮「唤取」核心锐利四芒星 */}
      <path
        d="M32 13 C32.5 27.6 36.4 31.5 51 32 C36.4 32.5 32.5 36.4 32 51 C31.5 36.4 27.6 32.5 13 32 C27.6 31.5 31.5 27.6 32 13 Z"
        fill="#FFFFFF"
        className="origin-center transition-transform duration-500 group-hover:scale-105"
      />
      <circle cx="32" cy="32" r="2.2" fill="#8CD8FF" />

      {/* 右上伴星 */}
      <path
        d="M46.5 15 L47.4 17.6 L50 18.5 L47.4 19.4 L46.5 22 L45.6 19.4 L43 18.5 L45.6 17.6 Z"
        fill="#BCE8FF"
      />
    </svg>
  );
}
