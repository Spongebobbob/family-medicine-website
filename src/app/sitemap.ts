import type { MetadataRoute } from "next";
import { getArticles } from "@/lib/content";
import { categories, indexEnabled, absolute } from "@/lib/site";
import { getLearningResources } from "@/lib/learning-catalog";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  if (!indexEnabled) return [];
  return [
    ...[
      "/",
      "/about/",
      "/articles/",
      "/categories/",
      "/tools/",
      "/learning/",
      "/references/",
      "/policy/",
    ].map((p) => ({ url: absolute(p) })),
    ...categories.map((c) => ({ url: absolute(`/categories/${c.slug}/`) })),
    ...getLearningResources().filter(resource => !resource.example).map(resource => ({
      url: absolute(`/learning/${resource.id}/`), lastModified: resource.updatedAt,
    })),
    ...getArticles()
      .filter((a) => a.status === "reviewed")
      .map((a) => ({
        url: absolute(`/articles/${a.slug}/`),
        lastModified: a.updated,
      })),
  ];
}
