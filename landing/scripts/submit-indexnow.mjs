import {
    BASE_URL,
    INDEXNOW_KEY,
    INDEXNOW_KEY_LOCATION,
    getDynamicSitemapRoutes,
} from "../src/lib/seoConfig.js";

const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

async function main() {
    const urlList = getDynamicSitemapRoutes().map((route) => route.url);
    const payload = {
        host: new URL(BASE_URL).host,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList,
    };

    console.log(`Submitting ${urlList.length} URLs to IndexNow for ${payload.host}...`);
    console.log(`Key location: ${INDEXNOW_KEY_LOCATION}`);

    const res = await fetch(INDEXNOW_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(payload),
    });

    const body = await res.text();
    console.log(`IndexNow response: HTTP ${res.status}${body ? ` - ${body}` : ""}`);

    if (!res.ok) {
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error("IndexNow submission failed:", err);
    process.exit(1);
});
