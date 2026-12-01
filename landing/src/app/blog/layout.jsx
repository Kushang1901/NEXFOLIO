export const metadata = {
    title: "Career Guides, ATS Tips & Resume Strategies | CVGrid Blog",
    description: "Explore expert career guides on creating ATS-friendly resumes, writing compelling CV summaries, avoiding formatting mistakes, and acing interviews with AI.",
    alternates: {
        canonical: "https://cvgrid.in/blog",
    },
    openGraph: {
        title: "CVGrid Career Advice & ATS Resume Guides",
        description: "Explore expert career guides on creating ATS-friendly resumes, writing compelling CV summaries, avoiding formatting mistakes, and acing interviews with AI.",
        url: "https://cvgrid.in/blog",
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "CVGrid Career Advice & ATS Resume Guides",
        description: "Explore expert career guides on creating ATS-friendly resumes, writing compelling CV summaries, avoiding formatting mistakes, and acing interviews with AI.",
    },
};

export default function BlogLayout({ children }) {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "@id": "https://cvgrid.in/blog/#webpage",
        "url": "https://cvgrid.in/blog",
        "name": "CVGrid Career Hub & Blog",
        "description": "Expert advice, formatting tutorials, and ATS strategies for career growth.",
        "breadcrumb": {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {
                    "@type": "ListItem",
                    "position": 1,
                    "name": "Home",
                    "item": "https://cvgrid.in",
                },
                {
                    "@type": "ListItem",
                    "position": 2,
                    "name": "Blog & Guides",
                    "item": "https://cvgrid.in/blog",
                },
            ],
        },
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            {children}
        </>
    );
}
