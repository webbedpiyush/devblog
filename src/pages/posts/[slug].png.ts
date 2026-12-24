import type { APIRoute } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";
import { generateOgImageForPost } from "@utils/generateOgImages";
import { slugifyStr } from "@utils/slugify";

// One social preview image per post, served at /posts/<slugified title>.png.
// PostDetails.astro points og:image here when a post has no ogImage of its own.
export async function getStaticPaths() {
  const posts = await getCollection("blog", ({ data }) => !data.draft && !data.ogImage);

  return posts.map((post) => ({
    params: { slug: slugifyStr(post.data.title) },
    props: { post },
  }));
}

export const GET: APIRoute = async ({ props }) => {
  const pngBuffer = await generateOgImageForPost(props.post as CollectionEntry<"blog">);
  return new Response(new Uint8Array(pngBuffer), {
    headers: { "Content-Type": "image/png" },
  });
};
