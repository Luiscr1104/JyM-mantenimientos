// Solo el trabajo del día funciona sin conexión.
export function isOfflinePage(pathname: string) {
    return pathname === '/panel' || pathname === '/panel/ruta' ||
        /^\/panel\/visitas\/[0-9a-f-]{36}$/.test(pathname);
}

/** Las tres se sirven desde «Mi día», la única página que se guarda. */
export async function hasOfflinePage(
    pathname: string,
    search: string,
    date: string,
    read: (path: string) => Promise<Response | undefined>,
) {
    if (!isOfflinePage(pathname)) return false;
    // `accion` solo la interpreta la pantalla; la copia guardada sirve igual.
    const allowed = pathname === '/panel/ruta'
        ? (new URLSearchParams(search).get('date') ?? date) === date
        : !search || /^\?accion=(llegada|cerrar)$/.test(search);
    return allowed && Boolean(await read('/panel'));
}
