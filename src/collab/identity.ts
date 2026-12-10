"use client";

import type { UserInfo } from "./types";

const STORAGE_KEY = "llt:identity";
const COLORS = [
  "#E8B4B8",
  "#A9C7D8",
  "#B8C4A9",
  "#D8C4A9",
  "#C4A9D8",
  "#A9D8C4",
];

function randomName() {
  const adjectives = [
    "Quiet",
    "Swift",
    "Bright",
    "Clever",
    "Calm",
    "Bold",
    "Gentle",
    "Sharp",
  ];
  const nouns = [
    "Falcon",
    "Willow",
    "Ember",
    "Harbor",
    "Summit",
    "Meadow",
    "Comet",
    "Cedar",
  ];
  return `${adjectives[Math.floor(Math.random() * adjectives.length)]} ${
    nouns[Math.floor(Math.random() * nouns.length)]
  }`;
}

export function getIdentity(): UserInfo {
  if (typeof window === "undefined") {
    return { id: "server", name: "Server", color: "#999", avatar: "" };
  }

  const cached = window.localStorage.getItem(STORAGE_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as UserInfo;
      if (parsed.id) return parsed;
    } catch {
      // fall through and regenerate
    }
  }

  const name = randomName();
  const identity: UserInfo = {
    id: `u_${Math.random().toString(36).slice(2, 10)}`,
    name,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    avatar: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
      name
    )}&backgroundColor=transparent`,
  };

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
