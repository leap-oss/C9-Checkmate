"use client";

import React, { useState } from "react";
import { CHAMPION_BY_ID, getChampionIconUrl } from "@/data/champions";
import { Ban, Lock } from "lucide-react";

interface ChampionAvatarProps {
  championId: string;
  size?: "xs" | "sm" | "md" | "lg";
  status?: "AVAILABLE" | "BANNED" | "FEARLESS_LOCKED" | "PICKED";
  className?: string;
}

const SIZE_MAP = {
  xs: "w-7 h-7 text-[10px]",
  sm: "w-10 h-10 text-xs",
  md: "w-12 h-12 text-sm",
  lg: "w-14 h-14 text-base",
};

export function ChampionAvatar({
  championId,
  size = "md",
  status = "AVAILABLE",
  className = "",
}: ChampionAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageUrl = getChampionIconUrl(championId);
  const meta = CHAMPION_BY_ID[championId];
  const label = meta?.name ?? championId;
  const initials = label
    .replace(/[^A-Za-z]/g, "")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className={`relative shrink-0 rounded-lg overflow-hidden border border-slate-700/80 bg-slate-900 select-none ${SIZE_MAP[size]} ${className}`}
      title={label}
    >
      {failedUrl !== imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={label}
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          className={`w-full h-full object-cover transition-transform duration-200 ${
            status === "BANNED" || status === "FEARLESS_LOCKED"
              ? "grayscale opacity-70"
              : ""
          }`}
        />
      ) : (
        <div
          className={`w-full h-full flex items-center justify-center font-bold tracking-tight bg-gradient-to-br from-sky-950 via-slate-900 to-slate-950 text-sky-300 ${
            status === "BANNED" || status === "FEARLESS_LOCKED"
              ? "opacity-40"
              : ""
          }`}
        >
          {initials}
        </div>
      )}

      {/* Small corner badge so the portrait stays recognisable. */}
      {status === "FEARLESS_LOCKED" && (
        <div className="absolute right-0 bottom-0 rounded-tl bg-amber-950/90 p-0.5">
          <Lock aria-label="Fearless locked" className="w-2.5 h-2.5 text-amber-400" />
        </div>
      )}

      {status === "BANNED" && (
        <div className="absolute right-0 bottom-0 rounded-tl bg-rose-950/90 p-0.5">
          <Ban aria-label="Banned" className="w-2.5 h-2.5 text-rose-400" />
        </div>
      )}
    </div>
  );
}
