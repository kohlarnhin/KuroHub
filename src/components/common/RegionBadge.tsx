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
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        isGlobal
          ? "border-[#E5CFA8] bg-[#FBF6EC] text-[#966824]"
          : "border-[#CBE5D6] bg-[#F3FAF6] text-[#246A49]"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isGlobal ? "bg-[#B07D32]" : "bg-[#2E7D5B]"
        }`}
      />
      {label}
    </span>
  );
}
