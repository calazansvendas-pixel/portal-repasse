// O Next escreve scripts e estilos na própria página ('unsafe-inline'); o modo de desenvolvimento ainda
// precisa de 'unsafe-eval' e de websocket. Na homologação, a barra da Vercel (vercel.live) é liberada.
const desenvolvimento = process.env.NODE_ENV !== "production";
const barraVercel = process.env.VERCEL_ENV === "preview" ? " https://vercel.live" : "";
const autenticacao = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ? ` https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}` : "";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${desenvolvimento ? " 'unsafe-eval'" : ""}${barraVercel}`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com${barraVercel}`,
  `font-src 'self' data: https://fonts.gstatic.com${barraVercel}`,
  `img-src 'self' data: blob:${barraVercel}`,
  // Login e banco do Firebase falam com *.googleapis.com.
  `connect-src 'self' https://*.googleapis.com${desenvolvimento ? " ws:" : ""}${barraVercel}${barraVercel ? " wss://*.pusher.com" : ""}`,
  `frame-src 'self'${autenticacao}${barraVercel}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Só há logotipos locais: sem otimizador de imagens, não há superfície para imagem de fora.
  images: { unoptimized: true },
  // Rota do sistema antigo: links e favoritos salvos caem no painel (sem sessão, ele leva ao login).
  async redirects() {
    return [{ source: "/dashboard/:path*", destination: "/painel-administrador", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ];
  },
};

export default nextConfig;
