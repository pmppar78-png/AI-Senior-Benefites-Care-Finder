import type { Config, Context } from "@netlify/edge-functions";

const CANONICAL_HOST = "seniorbenefitscarefinder.com";

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);

  // Deploy previews stay on the preview host so reviewers can open the build.
  // Production and every other host still redirect to the canonical domain.
  const isDeployPreview = /^deploy-preview-\d+--seniorbenefitscarefinder\.netlify\.app$/.test(url.hostname);
  if (url.hostname !== CANONICAL_HOST && !isDeployPreview) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    url.port = "";
    return new Response(null, {
      status: 301,
      headers: {
        Location: url.toString(),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Robots-Tag": "noindex",
      },
    });
  }

  return context.next();
};

export const config: Config = {
  path: "/*",
  onError: "bypass",
};
