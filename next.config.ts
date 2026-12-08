// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      // Eski WooCommerce Ürün & Kategori Yapısı -> Yeni Paketler
      {
        source: "/urun/:slug",
        destination: "/paketler/:slug",
        statusCode: 301,
      },
      {
        source: "/product/:slug",
        destination: "/paketler/:slug",
        statusCode: 301,
      },
      {
        source: "/urun-kategorisi/:path*",
        destination: "/paketler",
        statusCode: 301,
      },
      {
        source: "/product-category/:path*",
        destination: "/paketler",
        statusCode: 301,
      },
      {
        source: "/magaza",
        destination: "/paketler",
        statusCode: 301,
      },
      {
        source: "/shop",
        destination: "/paketler",
        statusCode: 301,
      },

      // Sepet, Ödeme ve Eski Teşekkür Sayfası -> /odeme
      {
        source: "/sepet",
        destination: "/odeme",
        statusCode: 301,
      },
      {
        source: "/cart",
        destination: "/odeme",
        statusCode: 301,
      },
      {
        source: "/checkout/:path*",
        destination: "/odeme",
        statusCode: 301,
      },
      {
        source: "/odeme/order-received/:path*",
        destination: "/odeme",
        statusCode: 301,
      },

      // Hesabım & Kurumsal
      {
        source: "/my-account/:path*",
        destination: "/hesabim",
        statusCode: 301,
      },
      {
        source: "/contact",
        destination: "/iletisim",
        statusCode: 301,
      },
      {
        source: "/kvkk",
        destination: "/kurumsal/kvkk",
        statusCode: 301,
      },
    ];
  },
};

export default nextConfig;