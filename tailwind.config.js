/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Microsoft YaHei UI",
          "Segoe UI",
          "PingFang SC",
          "system-ui",
          "sans-serif",
        ],
        mono: ["Cascadia Mono", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
