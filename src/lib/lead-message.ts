import type { LeadInput } from './validation';

/** Antepone zona y tipo de propiedad para que se lean en el panel sin migrar la tabla. */
export function leadMessage(input: Pick<LeadInput, 'zone' | 'propertyType' | 'lang'> & { message?: string }): string {
    const details = [
        input.zone && `Zona: ${input.zone}`,
        input.propertyType && `Propiedad: ${input.propertyType}`,
        input.lang === 'en' && 'Idioma: inglés',
    ].filter(Boolean);

    const message = input.message?.trim() ?? '';
    if (!details.length) return message || 'Solicitud de cotización desde el sitio web.';
    return message ? `${details.join('\n')}\n\n${message}` : details.join('\n');
}
