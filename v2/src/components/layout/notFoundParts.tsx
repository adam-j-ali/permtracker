"use client";

/**
 * What a 404 draws with scripts of its own, each fetched only when it's drawn. Next names every client part of the root
 * not-found in every page's data, so imported straight they were downloaded on every signed-in page, about 50 KB of the
 * public site. The server still draws them into the 404 itself, so it looks and reads the same.
 */
import dynamic from "next/dynamic";

export const SiteHeader = dynamic(() => import("@/components/layout/SiteHeader"));
export const Footer = dynamic(() => import("@/components/layout/Footer"));
export const UniversalCaseBox = dynamic(() => import("@/components/search/UniversalCaseBox").then((m) => m.UniversalCaseBox));
export const NotFoundSuggestions = dynamic(() => import("@/components/search/NotFoundSuggestions").then((m) => m.NotFoundSuggestions));
