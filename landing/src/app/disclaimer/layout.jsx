export const metadata = {
    title: "Disclaimer | CVGrid – Free AI Resume Builder",
    description: "Read the official CVGrid disclaimer covering AI-generated resume content, ATS scoring guidance, third-party links, and career information accuracy.",
    alternates: {
        canonical: "https://cvgrid.in/disclaimer",
    },
    openGraph: {
        title: "Disclaimer – CVGrid",
        description: "Read the official CVGrid disclaimer covering AI-generated resume content, ATS scoring guidance, third-party links, and career information accuracy.",
        url: "https://cvgrid.in/disclaimer",
        type: "website",
    },
};

export default function DisclaimerLayout({ children }) {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "@id": "https://cvgrid.in/disclaimer/#webpage",
        "url": "https://cvgrid.in/disclaimer",
        "name": "Disclaimer | CVGrid",
        "description": "CVGrid disclaimer regarding AI tools and content generation.",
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
                    "name": "Disclaimer",
                    "item": "https://cvgrid.in/disclaimer",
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
