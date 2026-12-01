import { NextResponse } from "next/server";
import {
    BASE_URL,
    INDEXNOW_KEY,
    INDEXNOW_KEY_LOCATION,
    getDynamicSitemapRoutes,
} from "../../../lib/seoConfig";

const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

function normalizeUrls(urls) {
    const allowedOrigin = new URL(BASE_URL).origin;
    const valid = [];
    for (const item of urls) {
        if (typeof item !== "string" || !item.trim()) continue;
        try {
            const parsed = new URL(item.trim(), BASE_URL);
            if (parsed.origin === allowedOrigin) {
                valid.push(parsed.toString());
            }
        } catch {
            // Skip malformed URLs
        }
    }
    return [...new Set(valid)];
}

export async function GET() {
    const routes = getDynamicSitemapRoutes();
    return NextResponse.json({
        configured: true,
        host: new URL(BASE_URL).host,
        keyLocation: INDEXNOW_KEY_LOCATION,
        totalSitemapUrls: routes.length,
    });
}

export async function POST(request) {
    const adminSecret = process.env.INDEXNOW_ADMIN_SECRET;
    if (adminSecret) {
        const authHeader = request.headers.get("authorization") || "";
        if (authHeader !== `Bearer ${adminSecret}`) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
    }

    let body = {};
    try {
        body = await request.json();
    } catch {
        // Empty body is valid: falls back to all sitemap URLs
    }

    const defaultUrls = getDynamicSitemapRoutes().map((route) => route.url);
    const urlList = Array.isArray(body?.urls) && body.urls.length > 0
        ? normalizeUrls(body.urls)
        : defaultUrls;

    if (urlList.length === 0) {
        return NextResponse.json({ error: "No valid cvgrid.in URLs provided" }, { status: 400 });
    }

    const payload = {
        host: new URL(BASE_URL).host,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList,
    };

    try {
        const res = await fetch(INDEXNOW_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json; charset=utf-8" },
            body: JSON.stringify(payload),
        });

        const text = await res.text();
        return NextResponse.json(
            {
                ok: res.ok,
                status: res.status,
                submittedCount: urlList.length,
                keyLocation: INDEXNOW_KEY_LOCATION,
                response: text || null,
            },
            { status: res.ok ? 200 : 502 }
        );
    } catch (error) {
        return NextResponse.json(
            { error: "Failed to submit URLs to IndexNow", details: error.message },
            { status: 500 }
        );
    }
}
