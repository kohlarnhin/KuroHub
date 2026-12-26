import React from "react";

interface RegionBadgeProps {
  region: string;
  serverLabel: string;
}

export default function RegionBadge({ region, serverLabel }: RegionBadgeProps) {
  const isGlobal = region === "global";
  const label = isGlobal
    ? serverLabel && serverLabel !== "国际服"
      ? serverLabel.replace("国际服 · ", "国际·")
      : "国际服"
    : "国服";

  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold"
      style={
        isGlobal
          ? { background: "#F3EBFF", color: "#8E44D9" }
          : { background: "#E8F8EC", color: "#1F9D45" }
      }
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: isGlobal ? "#AF52DE" : "#34C759" }}
      />
      {label}
    </span>
  );
}
