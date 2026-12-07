import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/track-preview';
import vercelConfig from '../../vercel.json';

const codigoOrden = 'SC-2026-0027';
const tokenOrden = 'token_de_prueba_123456789012345';

function crearRespuesta() {
    const cabeceras = new Map<string, string>();
    let estado = 200;
    let cuerpo = '';

    return {
        cabeceras,
        get estado() {
            return estado;
        },
        get cuerpo() {
            return cuerpo;
        },
        setHeader(nombre: string, valor: string) {
            cabeceras.set(nombre, valor);
        },
        status(codigo: number) {
            estado = codigo;
            return this;
        },
        send(contenido: string) {
            cuerpo = contenido;
        },
    };
}

describe('vista previa de seguimiento para redes sociales', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it('reconoce User-Agent de WhatsApp y Facebook con su versión', () => {
        const ruta = vercelConfig.rewrites.find(regla => regla.source === '/track/:codigo');
        const valor = ruta?.has?.find(condicion => condicion.key === 'user-agent')?.value;
        const patron = typeof valor === 'object' && valor !== null ? valor.re : valor;
        expect(typeof patron).toBe('string');
        if (typeof patron !== 'string') throw new Error('Falta la regla de User-Agent para compartir órdenes.');

        const coincidencia = new RegExp(patron, 'i');
        expect(coincidencia.test('WhatsApp/2.24 Preview Bot')).toBe(true);
        expect(coincidencia.test('facebookexternalhit/1.1')).toBe(true);
    });

    it('genera metadatos con una portada de Cloudinary y la primera foto de la orden', async () => {
        vi.stubEnv('VITE_SUPABASE_URL', 'https://fatzhearekzzwaceiuaj.supabase.co');
        const fetchSeguimiento = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                ok: true,
                media: [
                    { tipo: 'VIDEO', signed_url: 'https://media.example/video.mp4' },
                    {
                        tipo: 'FOTO',
                        signed_url: 'https://res.cloudinary.com/ddamd6xyb/image/upload/v123/sucolor/ordenes/auto.jpg',
                    },
                    {
                        tipo: 'FOTO',
                        signed_url: 'https://res.cloudinary.com/ddamd6xyb/image/upload/v123/sucolor/ordenes/segunda.jpg',
                    },
                ],
            }),
        });
        vi.stubGlobal('fetch', fetchSeguimiento);
        const response = crearRespuesta();

        await handler({ query: { codigo: codigoOrden, token: tokenOrden } }, response);

        expect(fetchSeguimiento).toHaveBeenCalledOnce();
        expect(fetchSeguimiento.mock.calls[0][0].searchParams.get('codigo')).toBe(codigoOrden);
        expect(fetchSeguimiento.mock.calls[0][0].searchParams.get('token')).toBe(tokenOrden);
        expect(response.cuerpo).toContain('Orden de trabajo SC-2026-0027 | SuColor');
        expect(response.cuerpo).toContain('l_sucolor:branding:whatsapp-order-preview-logo');
        expect(response.cuerpo).toContain('sucolor/ordenes/auto.jpg');
        expect(response.cuerpo).not.toContain('segunda.jpg');
        expect(response.cuerpo).not.toContain(tokenOrden);
        expect(response.cabeceras.get('X-Robots-Tag')).toBe('noindex, nofollow');
    });

    it('rechaza parámetros inválidos antes de consultar Supabase', async () => {
        const fetchSeguimiento = vi.fn();
        vi.stubGlobal('fetch', fetchSeguimiento);
        const response = crearRespuesta();

        await handler({ query: { codigo: codigoOrden, token: 'corto' } }, response);

        expect(response.estado).toBe(400);
        expect(fetchSeguimiento).not.toHaveBeenCalled();
    });

    it('conserva la portada de SuColor si la orden todavía no tiene fotos', async () => {
        vi.stubEnv('VITE_SUPABASE_URL', 'https://fatzhearekzzwaceiuaj.supabase.co');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ ok: true, media: [] }),
        }));
        const response = crearRespuesta();

        await handler({ query: { codigo: codigoOrden, token: tokenOrden } }, response);

        expect(response.cuerpo).toContain('https://sucolor.autos/orden-trabajo-preview.png');
        expect(response.cuerpo).toContain('content="image/png"');
    });
});
