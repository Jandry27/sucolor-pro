declare const process: {
    env: Record<string, string | undefined>;
};

type Request = {
    query: {
        codigo?: string | string[];
        token?: string | string[];
    };
};

type Response = {
    setHeader(name: string, value: string): void;
    status(code: number): Response;
    send(body: string): void;
};

type MediaPublico = {
    tipo?: string;
    signed_url?: string;
};

type RespuestaSeguimiento = {
    ok?: boolean;
    media?: MediaPublico[];
};

const PORTADA_GENERICA = 'https://sucolor.autos/orden-trabajo-preview.png';
const LOGO_CLOUDINARY_ID = 'sucolor:branding:whatsapp-order-preview-logo';

function primerParametro(valor: string | string[] | undefined): string {
    return Array.isArray(valor) ? valor[0] ?? '' : valor ?? '';
}

function escaparHtml(valor: string): string {
    return valor.replace(/[&<>"']/g, caracter => {
        const entidades: Record<string, string> = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        };
        return entidades[caracter];
    });
}

function textoCloudinary(valor: string): string {
    return encodeURIComponent(valor);
}

function crearPortadaCloudinary(fotoUrl: string, codigo: string): string | null {
    try {
        const foto = new URL(fotoUrl);
        if (foto.protocol !== 'https:' || foto.hostname !== 'res.cloudinary.com') return null;

        const ruta = foto.pathname.match(/^\/([A-Za-z0-9_-]+)\/image\/upload\/(.+)$/);
        if (!ruta) return null;

        const [, cuenta, recurso] = ruta;
        const capas = [
            'c_fill,w_1200,h_630,g_auto,q_auto,f_jpg,e_brightness:-28',
            `l_${LOGO_CLOUDINARY_ID}/c_crop,w_1400,h_550,x_80,y_200/c_fit,w_270,h_110/fl_layer_apply,g_north_west,x_50,y_40`,
            `l_text:Arial_48_bold:${textoCloudinary('Orden de trabajo')},co_white/fl_layer_apply,g_south_west,x_58,y_112`,
            `l_text:Arial_38_bold:${textoCloudinary(codigo)},co_rgb:ff6a22/fl_layer_apply,g_south_west,x_60,y_62`,
        ].join('/');

        return `https://res.cloudinary.com/${cuenta}/image/upload/${capas}/${recurso}`;
    } catch {
        return null;
    }
}

async function obtenerFotoPrincipal(codigo: string, token: string): Promise<string | null> {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    if (!supabaseUrl) return null;

    const consulta = new URL('/functions/v1/track-order', supabaseUrl);
    consulta.searchParams.set('codigo', codigo);
    consulta.searchParams.set('token', token);

    const respuesta = await fetch(consulta, { signal: AbortSignal.timeout(7000) });
    if (!respuesta.ok) return null;

    const seguimiento = (await respuesta.json()) as RespuestaSeguimiento;
    if (!seguimiento.ok || !Array.isArray(seguimiento.media)) return null;

    const primeraFoto = seguimiento.media.find(
        medio => medio.tipo === 'FOTO' && typeof medio.signed_url === 'string' && medio.signed_url
    );
    if (!primeraFoto?.signed_url) return null;

    const foto = new URL(primeraFoto.signed_url);
    return foto.protocol === 'https:' ? foto.toString() : null;
}

export default async function handler(req: Request, res: Response) {
    const codigo = primerParametro(req.query.codigo).trim().toUpperCase();
    const token = primerParametro(req.query.token).trim();
    const parametrosValidos = /^[A-Z0-9-]{3,20}$/.test(codigo) && /^[A-Za-z0-9_-]{20,255}$/.test(token);

    if (!parametrosValidos) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).send('Enlace de seguimiento no válido.');
        return;
    }

    let imagenVistaPrevia = PORTADA_GENERICA;
    let tipoImagen = 'image/png';
    try {
        const fotoPrincipal = await obtenerFotoPrincipal(codigo, token);
        const portadaPersonalizada = fotoPrincipal && crearPortadaCloudinary(fotoPrincipal, codigo);
        if (portadaPersonalizada) {
            imagenVistaPrevia = portadaPersonalizada;
            tipoImagen = 'image/jpeg';
        }
    } catch {
        // Si el servicio de seguimiento no responde, la tarjeta conserva la portada de SuColor.
    }

    const codigoSeguro = escaparHtml(codigo);
    const urlSeguimiento = `https://sucolor.autos/track/${encodeURIComponent(codigo)}`;
    const titulo = `Orden de trabajo ${codigoSeguro} | SuColor`;
    const descripcion = 'Consulta el avance y las novedades de tu reparación en SuColor, taller automotriz en Loja.';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    res.status(200).send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>${titulo}</title>
  <meta name="description" content="${descripcion}">
  <link rel="canonical" href="${urlSeguimiento}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="es_EC">
  <meta property="og:site_name" content="SuColor">
  <meta property="og:title" content="${titulo}">
  <meta property="og:description" content="${descripcion}">
  <meta property="og:url" content="${urlSeguimiento}">
  <meta property="og:image" content="${escaparHtml(imagenVistaPrevia)}">
  <meta property="og:image:secure_url" content="${escaparHtml(imagenVistaPrevia)}">
  <meta property="og:image:type" content="${tipoImagen}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${titulo} de SuColor con la fotografía del vehículo">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${titulo}">
  <meta name="twitter:description" content="${descripcion}">
  <meta name="twitter:image" content="${escaparHtml(imagenVistaPrevia)}">
</head>
<body>
  <p>Abriendo el seguimiento de tu orden <strong>${codigoSeguro}</strong> en <a href="${urlSeguimiento}">SuColor</a>…</p>
  <script>location.replace(${JSON.stringify(urlSeguimiento)} + location.search)</script>
</body>
</html>`);
}
