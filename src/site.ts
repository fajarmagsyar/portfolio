import { BASE_PATH } from "@/asset";

// Where the site is published: GitHub Pages, under the base path the build was given.
// Link previews, the sitemap and search results need full addresses. NEXT_PUBLIC_SITE_URL
// changes the host (for a custom domain); no trailing slash.
const HOST = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fajarmagsyar.github.io";

/** The site's full address, with no trailing slash: https://fajarmagsyar.github.io/<repo> */
export const SITE_URL = `${HOST}${BASE_PATH}`;
