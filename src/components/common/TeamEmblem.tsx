"use client";

import React from "react";
import { ProTeamProfile } from "@/types/esports";

interface TeamEmblemProps {
  team: Pick<ProTeamProfile, "name" | "acronym">;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES = {
  sm: "w-7 h-7",
  md: "w-10 h-10",
  lg: "w-12 h-12",
};

export function TeamEmblem({ team, size = "md", className = "" }: TeamEmblemProps) {
  const dim = SIZE_CLASSES[size];

  return (
    <span
      className={`${dim} inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-surface-2 p-1 ${className}`}
      title={team.name}
    >
      <span className="text-xs font-extrabold tracking-wide text-ink">{team.acronym}</span>
    </span>
  );
}
