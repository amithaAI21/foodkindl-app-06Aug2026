import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const publicRoutes = new Set([
  "/",
  "/about",
  "/food-walk",
  "/ai-kitchen",
  "/partners",
  "/investors",
  "/contact",
  "/careers",
  "/safety",
  "/privacy",
  "/terms",
  "/community-guidelines",
  "/community-experiences",
]);

export default function CanonicalUrl() {
  const { pathname } = useLocation();

  useEffect(() => {
    const path = pathname.replace(/\/+$/, "") || "/";

    document
      .querySelectorAll('link[rel="canonical"]')
      .forEach((element) => element.remove());

    if (!publicRoutes.has(path)) return;

    const canonical = document.createElement("link");

    canonical.rel = "canonical";
    canonical.href = `https://foodkindl.com${path}`;

    document.head.appendChild(canonical);

    return () => canonical.remove();
  }, [pathname]);

  return null;
}