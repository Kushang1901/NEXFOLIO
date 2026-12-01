export const metadata = {
    title: "Contact CVGrid – Customer Support & Partnerships",
    description: "Get in touch with the CVGrid support team for help with our free AI resume builder, ATS checker, technical issues, feature ideas, or business partnerships.",
    alternates: {
        canonical: "https://cvgrid.in/contact",
    },
    openGraph: {
        title: "Contact CVGrid – Customer Support & Inquiries",
        description: "Get in touch with the CVGrid support team for help with our free AI resume builder, ATS checker, technical issues, feature ideas, or business partnerships.",
        url: "https://cvgrid.in/contact",
        type: "website",
    },
};

export default function ContactLayout({ children }) {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "ContactPage",
        "@id": "https://cvgrid.in/contact/#webpage",
        "url": "https://cvgrid.in/contact",
        "name": "Contact CVGrid",
        "description": "Contact CVGrid support and team.",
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
                    "name": "Contact",
                    "item": "https://cvgrid.in/contact",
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
